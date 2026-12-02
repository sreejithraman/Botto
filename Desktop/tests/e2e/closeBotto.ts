import type { ElectronApplication } from "@playwright/test";
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, relative } from "node:path";

import { quitTraceWriter } from "../../src/main/quitTrace.ts";

export function traceLaunch(app: ElectronApplication, path: string): void {
  const child = app.process();
  const record = quitTraceWriter(path, child.pid);
  record("playwright.launched");
  child.once("exit", (code, signal) => {
    record("process.exit", { code, signal });
    if (process.platform === "darwin" && child.pid && (signal === "SIGKILL" || watchdogReachedDeadline(path, child.pid))) {
      observeHelpersAfterExit(child.pid, record);
    }
  });
  app.once("close", () => record("playwright.close-event"));
  launches.set(app, { record, child, path });
}

function watchdogReachedDeadline(path: string, pid: number): boolean {
  try {
    return readFileSync(path, "utf8").includes(`"pid":${pid},"phase":"electron.quit-watchdog-deadline"`);
  } catch {
    return false;
  }
}

const launches = new WeakMap<ElectronApplication, {
  path: string;
  record: ReturnType<typeof quitTraceWriter>;
  child: ReturnType<ElectronApplication["process"]>;
}>();

/** Ask Playwright to quit normally. Sample only a slow close, outside the app's event loop. */
export async function closeBotto(app: ElectronApplication): Promise<void> {
  const { record, child, path } = launches.get(app)!;
  record("playwright.close-start", { exitCode: child.exitCode, signal: child.signalCode });
  const inventory = setTimeout(() => {
    record("playwright.waiting", { exitCode: child.exitCode, signal: child.signalCode });
    if (child.exitCode !== null || child.signalCode !== null || !child.pid || process.platform === "win32") return;
    try {
      const children = childProcesses(child.pid);
      record("process.children", { children, enginePresent: children.some((item) => item.type === "t3 serve") });
    } catch {
      record("process.children-unavailable");
    }
  }, 3_000);
  const slowClose = setTimeout(() => {
    record("playwright.slow-close", { exitCode: child.exitCode, signal: child.signalCode });
    console.info(`[electron close] Still waiting after 8 s for PID ${child.pid}. See ${relative(process.cwd(), path)}`);
    if (process.platform === "darwin" && child.pid && child.exitCode === null && child.signalCode === null) {
      sampleMainThread(child.pid, record);
    }
  }, 8_000);
  try {
    await app.close();
    record("playwright.close-return");
  } finally {
    clearTimeout(inventory);
    clearTimeout(slowClose);
  }
}

/** Capture just the main thread's stacks while a slow Electron process is still alive. */
function sampleMainThread(pid: number, record: ReturnType<typeof quitTraceWriter>): void {
  execFile("/usr/bin/sample", [String(pid), "1", "20", "-file", "/dev/stdout"], {
    timeout: 8_000, maxBuffer: 8 * 1024 * 1024,
  }, (error, stdout) => {
    // Other threads, binary images and the process environment have no place in the report.
    const graph = stdout.split("Call graph:\n")[1];
    const main = graph?.match(/^    \d+ Thread_[^\n]*\n(?:[ +!:|]{6,}[^\n]+\n)*/m)?.[0];
    if (main) record("process.main-thread", { stack: main.trimEnd().slice(0, 24_000) });
    else record("process.sample-unavailable", { code: error?.code });
  });
}

/** Playwright launches Electron in its own group, which still identifies reparented helpers. */
function observeHelpersAfterExit(pid: number, record: ReturnType<typeof quitTraceWriter>): void {
  const started = performance.now();
  const sample = () => {
    try {
      const output = execFileSync("ps", ["-axo", "pid=,ppid=,pgid=,stat=,comm="], { encoding: "utf8", timeout: 1_000 });
      const helpers = output.trimEnd().split("\n").flatMap((line) => {
        const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
        if (!match || Number(match[3]) !== pid) return [];
        const name = basename(match[5]!);
        if (!/^(Botto|Electron) Helper(?: \(.+\))?$/.test(name)) return [];
        return [{ pid: Number(match[1]), parent: Number(match[2]), state: match[4], name }];
      });
      const elapsedMs = Math.round(performance.now() - started);
      record("process.helpers-after-exit", { elapsedMs, helpers });
      if (helpers.length > 0 && elapsedMs < 2_000) setTimeout(sample, 200).unref();
    } catch {
      record("process.helpers-after-exit-unavailable");
    }
  };
  sample();
}

/** Discover descendants first, then read arguments only for those processes. */
function childProcesses(pid: number) {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid=,comm="], { encoding: "utf8", timeout: 1_000 })
    .split("\n").flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
      return match ? [{ pid: Number(match[1]), parent: Number(match[2]), name: basename(match[3]!) }] : [];
    });
  const descendants = (parent: number): typeof rows =>
    rows.filter((row) => row.parent === parent).flatMap((row) => [row, ...descendants(row.pid)]);
  const children = descendants(pid);
  const commands = new Map<number, string>();
  if (children.length) {
    const pids = children.map((row) => row.pid).join(",");
    try {
      const output = execFileSync("ps", ["-ww", "-p", pids, "-o", "pid=,args="], { encoding: "utf8", timeout: 1_000 });
      for (const line of output.split("\n")) {
        const match = /^\s*(\d+)\s+(.+)$/.exec(line);
        if (match) commands.set(Number(match[1]), match[2]!);
      }
    } catch {
      // All children may have exited between the two samples.
    }
  }
  return children.map((row) => ({ ...row, ...processCommand(row.name, commands.get(row.pid)) }));
}

/** Keep the executable, switches and process role. Mask paths, labels and other values. */
function processCommand(name: string, args: string | undefined) {
  if (!args) return { type: name, command: null };
  const engine = name === "t3" && /\bserve --port \d+ --lan --base-dir /.test(args);
  const switches = Array.from(args.matchAll(/ --([a-z][a-z0-9-]*)(?:=([^ ]+))?/g), ([, key, value]) => {
    if (value === undefined) return `--${key}`;
    const keep = ["type", "utility-sub-type", "service-sandbox-type"].includes(key!) && /^[\w.-]+$/.test(value);
    return `--${key}=${keep ? value : "<redacted>"}`;
  });
  const type = engine ? "t3 serve" : switches.find((arg) => arg.startsWith("--type="))?.slice(7) ?? name;
  const command = engine ? "t3 serve --port <port> --lan --base-dir <dir>" : [name, ...switches].join(" ");
  return { type, command };
}
