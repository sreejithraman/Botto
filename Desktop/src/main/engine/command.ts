import { type ChildProcess, spawn } from "node:child_process";
import { constants } from "node:os";
import { basename } from "node:path";
import type { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

export interface EngineCommandOptions {
  readonly executable: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  readonly env: NodeJS.ProcessEnv;
  /** How long `stop` waits after SIGTERM before SIGKILL. */
  readonly stopGraceMs?: number;
}

/**
 * One process the supervisor runs, leading its own process group, so that
 * stopping it stops everything it started and nothing else. The executable is
 * spawned directly: Botto's package turns off Electron's RunAsNode fuse, so a
 * Node script can't be forked from the app.
 */
export class EngineCommand {
  readonly executable: string;
  readonly pid: number;
  /** The leader's exit status: its exit code, or the number of the signal that ended it. */
  readonly exited: Promise<number>;
  private readonly child: ChildProcess;
  /** Resolves once the command's output has ended. */
  readonly closed: Promise<void>;
  private readonly lineListeners = new Set<(line: string) => void>();
  private readonly stopGraceMs: number;
  private status: number | undefined;
  private stopping: Promise<void> | undefined;

  constructor(options: EngineCommandOptions) {
    this.executable = options.executable;
    this.stopGraceMs = options.stopGraceMs ?? 1_000;
    const child = spawn(options.executable, options.args, {
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      env: options.env,
      // A new session and process group, led by the child.
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    // A failed spawn has no pid; its error event is reported by the throw below.
    child.on("error", () => {});
    if (child.pid === undefined) throw new Error(`Couldn’t start ${basename(options.executable)}.`);
    this.child = child;
    this.pid = child.pid;
    this.exited = new Promise((resolve) => {
      child.once("exit", (code, signal) => {
        this.status = code ?? (signal ? constants.signals[signal] : -1);
        resolve(this.status);
      });
    });
    this.closed = new Promise((resolve) => child.once("close", () => resolve()));
    for (const stream of [child.stdout, child.stderr]) {
      if (stream) readLines(stream, (line) => this.lineListeners.forEach((listener) => listener(line)));
    }
  }

  /** Each line the command prints on stdout or stderr. */
  onLine(listener: (line: string) => void): () => void {
    this.lineListeners.add(listener);
    return () => this.lineListeners.delete(listener);
  }

  /**
   * Sends SIGTERM to the whole group, waits up to the grace period for it to
   * go, then SIGKILLs what is left. Resolves once the leader has exited.
   */
  stop(): Promise<void> {
    this.stopping ??= this.escalate();
    return this.stopping;
  }

  /**
   * Hands every line to `consume` until the command exits and its output
   * ends. Resolves with the exit status, or undefined if it ran past
   * `timeoutMs` and was stopped. Either way nothing of its group survives.
   */
  async collect(timeoutMs: number, consume: (line: string) => void): Promise<number | undefined> {
    const stopListening = this.onLine(consume);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      void this.stop();
    }, timeoutMs);
    try {
      await this.closed;
      const status = await this.exited;
      return timedOut ? undefined : status;
    } finally {
      clearTimeout(timer);
      stopListening();
      await this.stop();
    }
  }

  private async escalate(): Promise<void> {
    if (this.groupAlive()) this.signalGroup("SIGTERM");
    const deadline = Date.now() + this.stopGraceMs;
    while (Date.now() < deadline && this.groupAlive()) await delay(20);
    if (this.groupAlive()) this.signalGroup("SIGKILL");
    // Bounded, so a system without process groups can't hold the quit forever.
    await Promise.race([this.exited, delay(Math.max(1_000, this.stopGraceMs))]);
    this.child.stdout?.destroy();
    this.child.stderr?.destroy();
  }

  /**
   * Whether anything in the group may still run. Until Node reaps the leader,
   * its pid is held and so is the group's ID; after that, the group exists
   * only while a member lives, so its ID can't have been reused.
   */
  private groupAlive(): boolean {
    if (this.status === undefined) return true;
    try {
      process.kill(-this.pid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  }

  private signalGroup(signal: NodeJS.Signals): void {
    try {
      process.kill(-this.pid, signal);
    } catch {
      // Already gone.
    }
  }
}

function readLines(stream: Readable, emit: (line: string) => void): void {
  let pending = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk: string) => {
    pending += chunk;
    let newline: number;
    while ((newline = pending.indexOf("\n")) !== -1) {
      emit(pending.slice(0, newline).replace(/\r$/, ""));
      pending = pending.slice(newline + 1);
    }
  });
  stream.on("end", () => {
    if (pending !== "") emit(pending);
    pending = "";
  });
  stream.on("error", () => {});
}
