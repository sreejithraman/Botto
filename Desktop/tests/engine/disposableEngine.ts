// A throwaway T3 engine for live checks: the pinned `t3`, a free loopback port
// and a temporary data folder that is deleted afterwards. It never touches
// ~/.botto or ports 3774 and 3775.
//
// The engine runs under W2's EngineSupervisor, built as the app builds it,
// through a wrapper that starts `t3` with a temporary HOME and a PATH without
// provider CLIs, as scripts/check-t3-live.py does. W39 can configure one Codex
// executable and the approved Codex home explicitly.
import { execFileSync } from "node:child_process";
import { accessSync, chmodSync, constants, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { CredentialStore } from "../../src/core/engineService.ts";
import { fetchWithTimeout, openSocket } from "../../src/core/network.ts";
import { Http, pairingCode, RpcClient } from "@botto/core/t3";
import { EngineCommand } from "../../src/main/engine/command.ts";
import { isLoggable, ServerLog, stripColors } from "../../src/main/engine/log.ts";
import { PairingOutput } from "../../src/main/engine/pairing.ts";
import { memoryEngineSettings } from "../../src/main/engine/settings.ts";
import { EngineSupervisor } from "../../src/main/engine/supervisor.ts";
import type { EnginePlatform } from "../../src/platform/index.ts";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const parityModel = "gpt-6-luna";

/** The engine's port, data folder and wrapper, before anything runs. */
export interface EngineSandbox {
  readonly port: number;
  readonly origin: string;
  readonly baseDir: string;
  /** The bot workspace a fresh pairing creates. */
  readonly workspaceRoot: string;
  /** Starts `t3` in the clean environment; the supervisor's executable override. */
  readonly wrapper: string;
  /** Picks a different free port after a startup collision. */
  reallocatePort(): Promise<void>;
  /** Mints a one-time pairing URL with `t3 pair`, for another client. */
  pair(): Promise<string>;
  /** Sets the default model through T3 settings, even when the provider is hidden. */
  setDefaultModel(): Promise<void>;
  /** Starts the only installed workflow without waiting for its schedule. */
  startOnlyWorkflow(): Promise<void>;
  /** Deletes the data folder, saving diagnostics if enabled and requested. */
  remove(keepLogs?: boolean): void;
}

export interface DisposableEngine extends EngineSandbox {
  readonly supervisor: EngineSupervisor;
  /** Stops the engine and deletes its data. */
  stop(): Promise<void>;
}

/** A pairing kept in memory, as a second client or a check holds it. */
export class MemoryCredentials implements CredentialStore {
  value: string | undefined;
  async load() {
    return this.value;
  }
  async save(value: string) {
    this.value = value;
  }
  async clear() {
    this.value = undefined;
  }
}

/** Stages the pinned engine (`scripts/bundle-t3-engine.sh`) and returns its `t3`. */
function stagedEngine(): string {
  const override = process.env["BOTTO_TEST_T3"];
  if (override) return override;
  const output = execFileSync(join(repositoryRoot, "scripts/bundle-t3-engine.sh"), { encoding: "utf8" }).trim();
  const stage = output.replace(/^T3 engine staged at /, "");
  return join(stage, "t3");
}

async function freePort(): Promise<number> {
  for (;;) {
    const port = await new Promise<number>((resolvePort, reject) => {
      const server = createServer();
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const port = typeof address === "object" && address ? address.port : 0;
        server.close(() => resolvePort(port));
      });
    });
    // Never Botto's own ports.
    if (port !== 3774 && port !== 3775) return port;
  }
}

/** The engine pin the disposable engine comes from. */
export function enginePin(): { readonly ref: string; readonly commit: string; readonly version: string } {
  return JSON.parse(readFileSync(join(repositoryRoot, "scripts/t3-engine-pin.json"), "utf8"));
}

export interface ParityCodex {
  readonly binary: string;
  readonly home: string;
  readonly allowWorkspaceEdits?: boolean;
  readonly workflows?: boolean;
}

/** Keep Codex's auth and history in place while hiding its user configuration from this process. */
function isolatedCodex(root: string, codex: ParityCodex): string {
  const mounts = ["--bind", "/", "/"];
  const empty = join(root, "codex-empty");
  writeFileSync(empty, "", { mode: 0o600 });
  for (const name of ["config.toml", "AGENTS.md", "AGENTS.override.md"]) {
    const file = join(codex.home, name);
    if (existsSync(file)) mounts.push("--ro-bind", empty, file);
  }
  for (const name of ["skills", "plugins", "rules", "memories"]) {
    const folder = join(codex.home, name);
    if (existsSync(folder)) mounts.push("--tmpfs", folder);
  }
  const executable = join(root, "codex-clean");
  writeFileSync(executable, `#!/bin/bash\nexec /usr/bin/bwrap ${mounts.map(quote).join(" ")} -- ${quote(codex.binary)} "$@"\n`, { mode: 0o700 });
  return executable;
}

export async function engineSandbox(logLabel?: string, codex?: ParityCodex): Promise<EngineSandbox> {
  if (codex !== undefined) {
    if (process.platform !== "linux" || !existsSync("/usr/bin/bwrap")) {
      throw new Error("W39 real Codex parity requires Linux with Bubblewrap installed at /usr/bin/bwrap.");
    }
    if (!isAbsolute(codex.binary) || !isAbsolute(codex.home)) {
      throw new Error("Set BOTTO_PARITY_CODEX and BOTTO_PARITY_CODEX_HOME to absolute paths.");
    }
    if (!statSync(codex.binary).isFile() || !statSync(codex.home).isDirectory()) {
      throw new Error("BOTTO_PARITY_CODEX must name an executable file, and BOTTO_PARITY_CODEX_HOME must name a directory.");
    }
    accessSync(codex.binary, constants.X_OK);
    accessSync(codex.home, constants.X_OK);
  }
  const t3 = stagedEngine();
  if (codex !== undefined && process.env["BOTTO_TEST_T3"]) {
    const version = execFileSync(t3, ["--version"], {
      env: { PATH: "/usr/bin:/bin", NO_COLOR: "1" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10_000,
    });
    const pinned = `t3 v${enginePin().version}`;
    if (stripColors(version).trim() !== pinned) throw new Error(`W39 requires the pinned ${pinned}.`);
  }
  let port = await freePort();
  const root = mkdtempSync(join(tmpdir(), "botto-desktop-t3-"));
  const codexExecutable = codex === undefined ? undefined : isolatedCodex(root, codex);
  const baseDir = codex === undefined ? root : join(root, "data");
  const home = codex === undefined ? root : join(root, "home");
  // T3 reads PATH from a login shell. Keep provider CLIs out of it, as check-t3-live.py does.
  const path = "/usr/bin:/bin:/usr/sbin:/sbin";
  const engineLogs = codex === undefined ? process.env["BOTTO_TEST_ENGINE_LOGS"] : undefined;
  const cliLogs = join(baseDir, "cli-logs");
  // Drain the engine's shutdown output even when its whole group receives SIGTERM.
  const capture = engineLogs
    ? `capture() { trap '' TERM INT; exec /usr/bin/tee "$1"; }\nlog=${quote(cliLogs)}/"$1-$$"\n`
    : "";
  const streams = engineLogs ? ` > >(capture "$log.stdout.log") 2> >(capture "$log.stderr.log" >&2)` : "";
  if (engineLogs) mkdirSync(cliLogs);
  if (codex !== undefined) {
    mkdirSync(baseDir);
    mkdirSync(home);
  }
  writeFileSync(join(home, ".bash_profile"), `export PATH=${path}\n`);
  const wrapper = join(root, "t3-clean");
  const cleanEnv = `HOME=${quote(home)} TMPDIR=${quote(root)} PATH=${path} SHELL=/bin/bash NO_COLOR=1`;
  // The approved Codex home belongs to the provider process. Serve only on loopback.
  const serveWithCodex = codex === undefined ? "" : `
if [[ "$1" == serve ]]; then
  args=()
  for arg in "$@"; do
    if [[ "$arg" == --lan ]]; then args+=(--host 127.0.0.1); else args+=("$arg"); fi
  done
  exec /usr/bin/env -i ${cleanEnv} CODEX_HOME=${quote(codex.home)} ${quote(t3)} "\${args[@]}"
fi
`;
  writeFileSync(
    wrapper,
    `#!/bin/bash\n${serveWithCodex}${capture}exec /usr/bin/env -i ${cleanEnv} ${quote(t3)} "$@"${streams}\n`,
  );
  chmodSync(wrapper, 0o755);
  const pair = async () => {
    const command = new EngineCommand({
      executable: wrapper,
      args: ["pair", "--base-dir", baseDir],
      cwd: baseDir,
      env: {},
    });
    const output = new PairingOutput();
    const log = new ServerLog();
    const status = await command.collect(12_000, (line) => {
      const clean = stripColors(line);
      if (!output.consume(clean) && !hasWireCredential(clean)) log.append(clean);
    });
    if (status === 0 && output.pairingURL) return output.pairingURL;
    const reason = status === undefined ? "timed out" : status === 0 ? "printed no pairing URL" : `exited with status ${status}`;
    throw new Error([`Disposable t3 pair ${reason}.`, ...log.lines].join("\n"));
  };
  const withRpc = async <T>(use: (rpc: RpcClient) => Promise<T>): Promise<T> => {
    const { origin } = sandbox;
    const http = new Http(fetchWithTimeout);
    const token = await http.exchange(origin, pairingCode(await pair()) ?? "", "Botto test setup");
    const rpc = new RpcClient(await openSocket(origin, await http.socketTicket(origin, token)));
    try {
      return await use(rpc);
    } finally {
      rpc.close();
    }
  };
  const sandbox: EngineSandbox = {
    get port() { return port; },
    get origin() { return `http://127.0.0.1:${port}`; },
    baseDir,
    workspaceRoot: join(baseDir, "workspace"),
    wrapper,
    reallocatePort: async () => { port = await freePort(); },
    pair,
    setDefaultModel: () => withRpc(async (rpc) => {
      await rpc.call("server.updateSettings", {
        patch: codex === undefined
          ? { defaultModelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" } }
          : {
              defaultModelSelection: { instanceId: "codex", model: parityModel },
              defaultRuntimeMode: codex.allowWorkspaceEdits ? "auto-accept-edits" : "approval-required",
              ...(codex.workflows ? { workflowsEnabled: true } : {}),
              providerInstances: {
                codex: {
                  driver: "codex",
                  enabled: true,
                  config: {
                    setupMode: "existing",
                    binaryPath: codexExecutable,
                    homePath: codex.home,
                    launchArgs: "-c model_reasoning_effort=low -c shell_environment_policy.inherit=none --enable default_mode_request_user_input --disable shell_snapshot --disable hooks --disable plugins --disable apps --disable memories",
                  },
                },
              },
            },
      } as never);
      if (codex !== undefined) {
        const { providers } = await rpc.call("server.refreshProviders", {});
        const installed = providers.filter((provider) => provider.installed);
        if (installed.length !== 1 || installed[0]?.instanceId !== "codex" || installed[0].auth.status !== "authenticated") {
          const status = providers.find((provider) => provider.instanceId === "codex")?.auth.status ?? "unavailable";
          throw new Error(`Credentialed parity requires exactly one authenticated provider. Found ${installed.length} installed, with Codex authentication ${status}.`);
        }
      }
    }),
    startOnlyWorkflow: async () => {
      const { files } = await withRpc((rpc) => rpc.call("workflows.getDefinition", {}));
      const workflows = files.flatMap((file) => file.workflows);
      if (workflows.length !== 1) throw new Error(`Expected one installed workflow, found ${workflows.length}.`);
      const name = workflows[0]!.replace(/@\d+$/u, "");
      execFileSync(wrapper, ["workflow", "start", "--base-dir", baseDir, "--json", "--key", "w39-routine",
        "--input", JSON.stringify({ scheduledAt: new Date().toISOString() }), name],
      { env: {}, stdio: ["ignore", "pipe", "pipe"], timeout: 15_000 });
    },
    remove: (keepLogs = true) => {
      try {
        if (engineLogs && keepLogs) saveLogs(baseDir, join(engineLogs, logLabel ?? "live", basename(baseDir)));
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  };
  return sandbox;
}

/** Save only disposable engine logs, before dropping the sandbox and its credentials. */
function saveLogs(baseDir: string, destination: string): void {
  for (const directory of ["cli-logs", "userdata/logs"]) {
    const source = join(baseDir, directory);
    if (!existsSync(source)) continue;
    for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = join(entry.parentPath, entry.name);
      const output = join(destination, relative(baseDir, file));
      const lines = readFileSync(file, "utf8").split("\n").map(stripColors).filter((line) =>
        isLoggable(line) && !hasWireCredential(line),
      );
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, lines.length > 0 ? `${lines.join("\n")}\n` : "");
    }
  }
}

/** Credentials can also appear in T3's OAuth and WebSocket fields. */
function hasWireCredential(line: string): boolean {
  const decoded = line.replace(/%([\da-f]{2})/gi, (_escape, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return /\bbearer\s+|\b(?:access_?token|subject_?token|refresh_?token|wsTicket|socketTicket|pairingCode|ticket)(?:\\?["'])?\s*[=:]/iu.test(decoded);
}

/** No search path and no LAN route: the engine finds nothing but the wrapper. */
const testPlatform: EnginePlatform = { runsBundledEngine: false, searchDirectories: [], isLANInterface: () => false };

/** Starts the engine under the supervisor, on a new sandbox unless given one. */
export async function startDisposableEngine(given?: EngineSandbox): Promise<DisposableEngine> {
  const sandbox = given ?? (await engineSandbox());
  try {
    for (let attempt = 1; ; attempt++) {
      const supervisor = new EngineSupervisor({
        port: sandbox.port,
        baseDirectory: sandbox.baseDir,
        platform: testPlatform,
        resources: sandbox.baseDir,
        settings: memoryEngineSettings(sandbox.wrapper),
        env: { PATH: "/usr/bin:/bin" },
        home: sandbox.baseDir,
      });
      try {
        await supervisor.start();
        await running(supervisor);
        return {
          ...sandbox,
          supervisor,
          stop: async () => {
            await supervisor.close();
            if (!given) sandbox.remove();
          },
        };
      } catch (error) {
        const occupied = supervisor.engine.portHolder !== undefined;
        await supervisor.close();
        // The port can also be taken between the supervisor's probe and T3's bind.
        const bindFailed = supervisor.log.some((line) => line.includes("listen EADDRINUSE"));
        if (attempt === 3 || !(occupied || bindFailed)) throw error;
        await sandbox.reallocatePort();
      }
    }
  } catch (error) {
    if (!given) sandbox.remove();
    throw error;
  }
}

async function running(supervisor: EngineSupervisor, timeoutMs = 40_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (supervisor.engine.state !== "running") {
    const { state, reason } = supervisor.engine;
    if (state === "failed") throw new Error(`The engine failed to start: ${reason ?? "no reason"}\n${supervisor.log.join("\n")}`);
    if (Date.now() > deadline) throw new Error(`The engine didn't start within ${timeoutMs / 1000} seconds.\n${supervisor.log.join("\n")}`);
    await new Promise((done) => setTimeout(done, 100));
  }
}

function quote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}
