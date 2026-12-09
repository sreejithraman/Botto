import { mkdirSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { delimiter } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import type { Engine, EnginePortHolder, EngineRoutes, EngineState, BottoEvent } from "@botto/core/contract";
import type { EnginePlatform } from "../../platform/index.ts";
import { EngineCommand } from "./command.ts";
import { EngineError } from "./errors.ts";
import { describeEngine, executableSearchPath, findExecutable, resolveEngineExecutable } from "./executable.ts";
import { isLeftoverEngine, portAnswers, portHolder, portInUseReason, stopLeftover } from "./leftover.ts";
import { ServerLog, stripColors } from "./log.ts";
import { PairingOutput } from "./pairing.ts";
import { makeProviderHomes, providerHomeEnv, providerHomes, type ProviderHomes } from "./providerHomes.ts";
import { pairingOrigin, routePairingURL } from "@botto/core/pairing";
import { discoverRoutes, engineOrigin, type NetworkInterfaces, tailscaleAddress } from "./routes.ts";
import type { EngineSettings } from "./settings.ts";

export type EngineEvent = Extract<BottoEvent, { type: "engine" | "engineLog" }>;

export interface EngineSupervisorOptions {
  readonly port: number;
  /** The engine's data folder, `~/.botto/t3-server` in production. */
  readonly baseDirectory: string;
  readonly platform: EnginePlatform;
  /** The folder holding the bundled `T3Engine/`. Used only where the platform runs the bundled engine. */
  readonly resources: string;
  readonly settings: EngineSettings;
  readonly env?: NodeJS.ProcessEnv;
  readonly home?: string;
  readonly networkInterfaces?: () => NetworkInterfaces;
  readonly timeouts?: {
    /** How long `t3 serve` has to print its pairing URL. */
    readonly startupMs?: number;
    readonly pairingMs?: number;
    readonly tailscaleMs?: number;
    /** How long a stopped command has between SIGTERM and SIGKILL. */
    readonly stopGraceMs?: number;
    /** How often log changes are sent at most. */
    readonly logEventMs?: number;
    /** How long a leftover engine has between SIGTERM and SIGKILL. */
    readonly leftoverGraceMs?: number;
  };
  /** This user's ID, to recognise an engine this user's earlier Botto left behind. */
  readonly uid?: number;
  /**
   * Runs before each start, once Botto's provider homes exist: brings a bot's
   * earlier sessions in. Returns lines for the server log. A failure is logged
   * and the engine starts anyway.
   */
  readonly prepareProviderHomes?: (homes: ProviderHomes) => Promise<readonly string[]>;
}

/**
 * Runs the local T3 engine: `t3 serve --lan` on the engine port with the
 * engine data folder, `t3 pair` for local pairing links, and route discovery.
 * Every command it starts leads its own process group, and stopping stops the
 * whole group, so an engine launched outside Botto keeps running.
 *
 * Start, stop and restart run one at a time, in the order they were asked for.
 * The supervisor tracks every command until its stop has finished, and
 * `close` waits for all of them, so quitting mid-stop leaves nothing behind.
 */
export class EngineSupervisor {
  readonly port: number;
  readonly baseDirectory: string;
  /** Botto's own Claude and Codex homes, in the engine data folder (ADR 0020). */
  readonly providerHomes: ProviderHomes;
  private readonly options: EngineSupervisorOptions;
  private readonly searchDirectories: readonly string[];
  private readonly childEnv: NodeJS.ProcessEnv;
  private readonly listeners = new Set<(event: EngineEvent) => void>();
  private readonly serverLog = new ServerLog();
  private state: EngineState = "stopped";
  private reason: string | undefined;
  private portHolder: EnginePortHolder | undefined;
  /** A line for the top of the next run's log. */
  private note: string | undefined;
  private routes: EngineRoutes = {};
  private server: EngineCommand | undefined;
  private pairing: EngineCommand | undefined;
  private tailscale: EngineCommand | undefined;
  /** Every command started and not yet fully stopped, the server's leftovers included. */
  private readonly commands = new Set<EngineCommand>();
  /** Servers whose leader exited and whose groups may still be running. */
  private readonly endedServers = new Set<EngineCommand>();
  private pendingOperations = 0;
  private closed = false;
  private startupLinks = new PairingOutput();
  private startupTimer: ReturnType<typeof setTimeout> | undefined;
  private logTimer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: EngineSupervisorOptions) {
    this.options = options;
    this.port = options.port;
    this.baseDirectory = options.baseDirectory;
    this.providerHomes = providerHomes(options.baseDirectory);
    const env = options.env ?? process.env;
    this.searchDirectories = executableSearchPath(env["PATH"], options.platform.searchDirectories);
    const childEnv: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(env)) {
      // Electron's own switches, ELECTRON_RUN_AS_NODE above all, must not reach T3's runtime.
      if (!key.startsWith("ELECTRON_")) childEnv[key] = value;
    }
    childEnv["PATH"] = this.searchDirectories.join(delimiter);
    childEnv["NO_COLOR"] = "1";
    // Every provider the engine starts uses Botto's homes, whatever the person's own shell set.
    // Codex keeps its state database in CODEX_HOME unless this points it at the person's own.
    delete childEnv["CODEX_SQLITE_HOME"];
    Object.assign(childEnv, providerHomeEnv(this.providerHomes));
    this.childEnv = childEnv;
  }

  get engine(): Engine {
    return {
      state: this.state,
      ...(this.reason !== undefined ? { reason: this.reason } : {}),
      ...(this.portHolder !== undefined ? { portHolder: this.portHolder } : {}),
      executableOverride: this.options.settings.executableOverride,
      routes: this.routes,
      port: this.port,
      dataFolder: this.baseDirectory,
    };
  }

  /** Which engine runs, then its recent output, without pairing credentials. */
  get log(): readonly string[] {
    return this.serverLog.lines;
  }

  get loopbackOrigin(): string {
    return engineOrigin("127.0.0.1", this.port);
  }

  /** Whether a process Botto started may still be running, or a start or stop is under way. */
  get ownsProcesses(): boolean {
    return this.commands.size > 0 || this.pendingOperations > 0;
  }

  subscribe(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Starts the engine unless it runs. With `stopLeftover`, first stops an engine
   * an earlier Botto run left on the port, checked again now, and nothing else (W2-F5).
   */
  start(options?: { readonly stopLeftover?: boolean }): Promise<void> {
    return this.serialize(async () => {
      if (this.server || this.closed) return;
      // A run that just died may still hold the port through its children.
      await Promise.all([...this.endedServers].map((command) => this.end(command)));
      if (options?.stopLeftover === true && !this.closed) await this.stopLeftoverEngine();
      await this.launch();
    });
  }

  stop(): Promise<void> {
    return this.serialize(() => this.terminate());
  }

  restart(): Promise<void> {
    return this.serialize(async () => {
      await this.terminate();
      await this.launch();
    });
  }

  /**
   * Stops for good, when the app ends: waits for every command Botto started,
   * and their process groups, to be gone, and starts nothing afterwards.
   */
  async close(): Promise<void> {
    this.closed = true;
    try {
      await this.serialize(() => this.terminate());
    } finally {
      await Promise.all([...this.commands].map((command) => this.end(command)));
    }
  }

  /** Saves the executable override. It applies from the next start, as in BottoMac. */
  setExecutableOverride(path: string): void {
    const override = path.trim();
    if (override) resolveEngineExecutable({ override, home: this.options.home ?? homedir(), searchDirectories: [] });
    this.options.settings.setExecutableOverride(override);
    this.emitEngine();
  }

  /** The pairing URL `t3 serve` printed at startup, once. Later links come from `mintPairingLink`. */
  takeStartupPairingLink(): string | undefined {
    const link = this.startupLinks.pairingURL;
    this.startupLinks = new PairingOutput();
    return link;
  }

  /** The HTTPS tunnel origin saved for phone pairing; empty when there is none. */
  get pairingTunnel(): string {
    return this.options.settings.pairingTunnel;
  }

  /** Saves the tunnel phones may pair over, as the phone will read it. Throws `invalidTunnel` for anything but an HTTPS origin. */
  setPairingTunnel(origin: string): void {
    const trimmed = origin.trim();
    const normalized = trimmed === "" ? "" : pairingOrigin(trimmed);
    if (normalized === undefined) throw new EngineError("invalidTunnel");
    this.options.settings.setPairingTunnel(normalized);
  }

  /**
   * Runs `t3 pair` for a new pairing URL. It names the engine's LAN address; `routePairingURL` moves it.
   * A `label` names the link in T3's connections list; `ttlMinutes` is how long it works, 5 by default.
   */
  async mintPairingLink(options: { readonly label?: string; readonly ttlMinutes?: number } = {}): Promise<string> {
    const server = this.server;
    if (this.closed || this.state !== "running" || !server) throw new EngineError("serverStopped");
    if (this.pairing) throw new EngineError("pairingInProgress");
    let command: EngineCommand;
    try {
      command = new EngineCommand({
        executable: server.executable,
        args: [
          "pair",
          "--base-dir",
          this.baseDirectory,
          ...(options.label !== undefined ? ["--label", options.label] : []),
          ...(options.ttlMinutes !== undefined ? ["--ttl", `${options.ttlMinutes}m`] : []),
        ],
        cwd: this.baseDirectory,
        env: this.childEnv,
        ...this.grace(),
      });
    } catch {
      throw new EngineError("pairingFailed");
    }
    this.track(command);
    this.pairing = command;
    const links = new PairingOutput();
    let status: number | undefined;
    try {
      status = await command.collect(this.options.timeouts?.pairingMs ?? 12_000, (line) => links.consume(stripColors(line)));
    } finally {
      this.pairing = undefined;
      await this.end(command);
    }
    if (this.server !== server || this.state !== "running") throw new EngineError("serverStopped");
    const link = links.pairingURL;
    if (status !== 0 || link === undefined || routePairingURL(link, this.loopbackOrigin) === undefined) {
      throw new EngineError("pairingFailed");
    }
    return link;
  }

  /** Looks for LAN and Tailscale addresses, asking the Tailscale CLI when no interface has one. */
  async refreshRoutes(): Promise<EngineRoutes> {
    const interfaces = (this.options.networkInterfaces ?? networkInterfaces)();
    this.setRoutes(discoverRoutes(interfaces, this.port, this.options.platform));
    if (this.closed || this.routes.tailscale !== undefined || this.tailscale) return this.routes;
    const executable = findExecutable("tailscale", this.searchDirectories);
    if (executable === undefined) return this.routes;
    let command: EngineCommand;
    try {
      command = new EngineCommand({ executable, args: ["ip", "-4"], env: this.childEnv, ...this.grace() });
    } catch {
      return this.routes;
    }
    this.track(command);
    this.tailscale = command;
    const lines: string[] = [];
    try {
      const status = await command.collect(this.options.timeouts?.tailscaleMs ?? 4_000, (line) => lines.push(line));
      const address = status === 0 ? tailscaleAddress(lines) : undefined;
      if (address !== undefined) this.setRoutes({ ...this.routes, tailscale: engineOrigin(address, this.port) });
    } finally {
      this.tailscale = undefined;
      await this.end(command);
    }
    return this.routes;
  }

  private serialize(operation: () => Promise<void>): Promise<void> {
    this.pendingOperations++;
    const next = this.queue.then(operation).finally(() => this.pendingOperations--);
    this.queue = next.catch(() => {});
    return next;
  }

  private track(command: EngineCommand): void {
    this.commands.add(command);
  }

  /** Stops a command's whole group, and forgets it once nothing of it runs. */
  private end(command: EngineCommand): Promise<void> {
    return command.stop().finally(() => this.commands.delete(command));
  }

  /** Which process holds the port, and whether it is a leftover Botto may stop. */
  private async inspectPort(): Promise<{ readonly holder: EnginePortHolder; readonly stop?: () => Promise<boolean> }> {
    const listener = await this.options.platform.findPortListener?.(this.port).catch(() => undefined);
    const expected = { port: this.port, baseDirectory: this.baseDirectory, uid: this.options.uid ?? process.getuid?.() };
    // Stopping one safely means reading it again before each signal; without that, it's only named.
    const describe = this.options.platform.describeProcess;
    const leftover = listener !== undefined && describe !== undefined && isLeftoverEngine(listener, expected);
    const holder = portHolder(listener, leftover);
    if (!listener || !leftover || !describe) return { holder };
    return { holder, stop: () => stopLeftover(listener, this.port, this.options.timeouts?.leftoverGraceMs ?? 5_000, describe) };
  }

  private async stopLeftoverEngine(): Promise<void> {
    const { stop } = await this.inspectPort();
    if (!stop || this.closed) return;
    const stopped = await stop();
    // The next run's log starts with it, so Show details says what happened.
    this.note = stopped
      ? `Stopped the engine an earlier Botto run left on port ${this.port}.`
      : `The engine an earlier Botto run left on port ${this.port} didn’t stop.`;
  }

  private async launch(): Promise<void> {
    if (this.server || this.closed) return;
    this.startupLinks = new PairingOutput();
    this.serverLog.reset();
    const note = this.note;
    this.note = undefined;
    if (note) this.serverLog.append(note);
    // An engine t3 can't bind fails late and vaguely; say who holds the port instead. A window
    // showing why it failed keeps showing it while this looks; any other is told it's starting.
    if (this.state !== "failed") this.setState("starting");
    if (await portAnswers(this.port)) {
      if (this.server || this.closed) return;
      const { holder } = await this.inspectPort();
      if (this.server || this.closed) return;
      const reason = portInUseReason(holder, this.port);
      this.serverLog.append(reason);
      this.emitLog();
      this.setState("failed", reason, holder);
      return;
    }
    if (this.server || this.closed) return;
    this.setState("starting");
    let command: EngineCommand;
    try {
      const executable = resolveEngineExecutable({
        override: this.options.settings.executableOverride,
        ...(this.options.platform.runsBundledEngine ? { resources: this.options.resources } : {}),
        searchDirectories: this.searchDirectories,
        home: this.options.home ?? homedir(),
      });
      this.serverLog.reset(describeEngine(executable));
      if (note) this.serverLog.append(note);
      this.emitLog();
      mkdirSync(this.baseDirectory, { recursive: true, mode: 0o700 });
      await this.prepareProviderHomes();
      if (this.server || this.closed) return;
      command = new EngineCommand({
        executable: executable.path,
        args: ["serve", "--port", String(this.port), "--lan", "--base-dir", this.baseDirectory],
        cwd: this.baseDirectory,
        env: this.childEnv,
        ...this.grace(),
      });
    } catch (error) {
      this.emitLog();
      this.setState("failed", error instanceof Error ? error.message : String(error));
      return;
    }
    this.track(command);
    this.server = command;
    const startupMs = this.options.timeouts?.startupMs ?? 30_000;
    this.startupTimer = setTimeout(() => {
      void this.serialize(async () => {
        if (this.server !== command || this.state !== "starting") return;
        const seconds = Math.max(1, Math.round(startupMs / 1_000));
        await this.terminate("failed", `T3 did not print a pairing URL within ${seconds} second${seconds === 1 ? "" : "s"}.`);
      });
    }, startupMs);
    // Lines are keyed to this run, so the last ones (often why it exited) still reach the log.
    let current = true;
    command.onLine((line) => {
      if (current) this.receive(stripColors(line), command);
    });
    void command.exited.then(async (status) => {
      this.endedServers.add(command);
      if (this.server === command) {
        clearTimeout(this.startupTimer);
        this.server = undefined;
        this.startupLinks = new PairingOutput();
        if (this.pairing) void this.end(this.pairing);
        this.setState("failed", `T3 exited with status ${status}.`);
      }
      // Output can still be in flight when the leader exits; let it reach the log, then
      // stop anything the leader left behind.
      await Promise.race([command.closed, delay(500)]);
      current = false;
      await this.end(command);
      this.endedServers.delete(command);
    });
  }

  /**
   * Makes the homes and brings earlier sessions in. Neither stops the engine
   * starting, so paired phones still reach it; a provider whose home is
   * missing fails on its own, and never falls back to the person's home.
   */
  private async prepareProviderHomes(): Promise<void> {
    try {
      await makeProviderHomes(this.providerHomes);
      for (const line of (await this.options.prepareProviderHomes?.(this.providerHomes)) ?? []) this.serverLog.append(line);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      this.serverLog.append(`Couldn’t prepare Botto’s provider homes${code ? ` (${code})` : ""}. Claude and Codex may not work until this is fixed.`);
    }
    this.emitLog();
  }

  /** Stops every command Botto started, the server's leftovers included. */
  private async terminate(state: EngineState = "stopped", reason?: string): Promise<void> {
    clearTimeout(this.startupTimer);
    this.server = undefined;
    this.startupLinks = new PairingOutput();
    // Stopping starts before anyone hears about it, so a failing listener can't skip it.
    const stopping = Promise.all([...this.commands].map((command) => this.end(command)));
    this.setState(state, reason);
    await stopping;
  }

  private receive(line: string, command: EngineCommand): void {
    // A run that has ended still shows its last lines, but its pairing lines no longer count.
    const links = this.server === command ? this.startupLinks : new PairingOutput();
    if (links.consume(line)) {
      if (this.server !== command) return;
      const link = this.startupLinks.pairingURL;
      if (this.state === "starting" && link !== undefined && routePairingURL(link, this.loopbackOrigin) !== undefined) {
        clearTimeout(this.startupTimer);
        this.setState("running");
        void this.refreshRoutes().catch(() => {});
      }
      return;
    }
    if (this.serverLog.append(line)) this.scheduleLog();
  }

  private grace(): { stopGraceMs?: number } {
    const ms = this.options.timeouts?.stopGraceMs;
    return ms === undefined ? {} : { stopGraceMs: ms };
  }

  private setState(state: EngineState, reason?: string, holder?: EnginePortHolder): void {
    if (this.state === state && this.reason === reason && this.portHolder === holder) return;
    this.state = state;
    this.reason = reason;
    this.portHolder = holder;
    this.emitEngine();
  }

  private setRoutes(routes: EngineRoutes): void {
    if (routes.lan === this.routes.lan && routes.tailscale === this.routes.tailscale) return;
    this.routes = routes;
    this.emitEngine();
  }

  private emitEngine(): void {
    this.emit({ type: "engine", engine: this.engine });
  }

  private scheduleLog(): void {
    this.logTimer ??= setTimeout(() => this.emitLog(), this.options.timeouts?.logEventMs ?? 100);
  }

  private emitLog(): void {
    clearTimeout(this.logTimer);
    this.logTimer = undefined;
    this.emit({ type: "engineLog", lines: this.log });
  }

  private emit(event: EngineEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("An engine listener failed:", error);
      }
    }
  }
}
