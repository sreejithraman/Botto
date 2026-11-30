// A throwaway T3 engine for live checks: the pinned `t3`, a free loopback port
// and a temporary data folder that is deleted afterwards. It never touches
// ~/.botto or ports 3774 and 3775.
//
// The engine runs under W2's EngineSupervisor, built as the app builds it,
// through a wrapper that starts `t3` with a temporary HOME and a PATH without
// provider CLIs, as scripts/check-t3-live.py does. So no model turn can run,
// even when the supervisor's own search path would find `claude` or `codex`.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { CredentialStore } from "../../src/core/engineService.ts";
import { Http, openSocket, pairingCode, RpcClient } from "../../src/core/wire.ts";
import { EngineCommand } from "../../src/main/engine/command.ts";
import { isLoggable, stripColors } from "../../src/main/engine/log.ts";
import { PairingOutput } from "../../src/main/engine/pairing.ts";
import { memoryEngineSettings } from "../../src/main/engine/settings.ts";
import { EngineSupervisor } from "../../src/main/engine/supervisor.ts";
import type { EnginePlatform } from "../../src/platform/index.ts";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** The engine's port, data folder and wrapper, before anything runs. */
export interface EngineSandbox {
  readonly port: number;
  readonly origin: string;
  readonly baseDir: string;
  /** The bot workspace a fresh pairing creates. */
  readonly workspaceRoot: string;
  /** Starts `t3` in the clean environment; the supervisor's executable override. */
  readonly wrapper: string;
  /** Mints a one-time pairing URL with `t3 pair`, for another client. */
  pair(): Promise<string>;
  /**
   * Points the engine's default model at a provider it can't start, through
   * T3's own settings RPC. Spaces can then exist and sends are accepted; their
   * runs fail, as a turn would without a working provider.
   */
  setDefaultModel(): Promise<void>;
  /** Deletes the data folder. */
  remove(): void;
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
export function enginePin(): { readonly ref: string; readonly commit: string } {
  return JSON.parse(readFileSync(join(repositoryRoot, "scripts/t3-engine-pin.json"), "utf8"));
}

export async function engineSandbox(logLabel?: string): Promise<EngineSandbox> {
  const t3 = stagedEngine();
  const baseDir = mkdtempSync(join(tmpdir(), "botto-desktop-t3-"));
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  // T3 reads PATH from a login shell. Keep provider CLIs out of it, as check-t3-live.py does.
  const path = "/usr/bin:/bin:/usr/sbin:/sbin";
  const engineLogs = process.env["BOTTO_TEST_ENGINE_LOGS"];
  const cliLogs = join(baseDir, "cli-logs");
  const tee = engineLogs
    ? ` > >(/usr/bin/tee "$log.stdout.log") 2> >(/usr/bin/tee "$log.stderr.log" >&2)`
    : "";
  if (engineLogs) mkdirSync(cliLogs);
  writeFileSync(join(baseDir, ".bash_profile"), `export PATH=${path}\n`);
  const wrapper = join(baseDir, "t3-clean");
  writeFileSync(
    wrapper,
    `#!/bin/bash\nlog=${quote(cliLogs)}/"$1-$$"\nexec /usr/bin/env -i HOME=${quote(baseDir)} TMPDIR=${quote(baseDir)} PATH=${path} SHELL=/bin/bash NO_COLOR=1 ${quote(t3)} "$@"${tee}\n`,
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
    const status = await command.collect(12_000, (line) => output.consume(stripColors(line)));
    if (status !== 0) throw new Error(`Disposable t3 pair ${status === undefined ? "timed out" : `exited with status ${status}`}.`);
    if (!output.pairingURL) throw new Error("t3 pair printed no pairing URL for the disposable engine.");
    return output.pairingURL;
  };
  return {
    port,
    origin,
    baseDir,
    workspaceRoot: join(baseDir, "workspace"),
    wrapper,
    pair,
    setDefaultModel: async () => {
      const http = new Http();
      const token = await http.exchange(origin, pairingCode(await pair()) ?? "", "Botto test setup");
      const rpc = new RpcClient(await openSocket(origin, await http.socketTicket(origin, token)));
      try {
        await rpc.call("server.updateSettings", {
          patch: { defaultModelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" } },
        } as never);
      } finally {
        rpc.close();
      }
    },
    remove: () => {
      try {
        if (engineLogs) saveLogs(baseDir, join(engineLogs, logLabel ?? "live", basename(baseDir)));
      } finally {
        rmSync(baseDir, { recursive: true, force: true });
      }
    },
  };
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
        isLoggable(line) && !/\b(?:bearer\s+|(?:accessToken|socketTicket|pairingCode)["'=:\s])/iu.test(line),
      );
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, lines.length > 0 ? `${lines.join("\n")}\n` : "");
    }
  }
}

/** No search path and no LAN route: the engine finds nothing but the wrapper. */
const testPlatform: EnginePlatform = { runsBundledEngine: false, searchDirectories: [], isLANInterface: () => false };

/** Starts the engine under the supervisor, on a new sandbox unless given one. */
export async function startDisposableEngine(given?: EngineSandbox): Promise<DisposableEngine> {
  const sandbox = given ?? (await engineSandbox());
  const supervisor = new EngineSupervisor({
    port: sandbox.port,
    baseDirectory: sandbox.baseDir,
    platform: testPlatform,
    resources: sandbox.baseDir,
    settings: memoryEngineSettings(sandbox.wrapper),
    env: { PATH: "/usr/bin:/bin" },
    home: sandbox.baseDir,
  });
  const stop = async () => {
    await supervisor.close();
    if (!given) sandbox.remove();
  };
  try {
    await supervisor.start();
    await running(supervisor);
  } catch (error) {
    await stop();
    throw error;
  }
  return { ...sandbox, supervisor, stop };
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
