import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EngineCommand } from "./command.ts";

let root: string;
const env = { PATH: "/usr/bin:/bin" };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "botto-engine-command-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function script(name: string, body: string): string {
  const path = join(root, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out");
    await delay(20);
  }
}

describe("EngineCommand", () => {
  it("leads its own process group and reads stdout and stderr by line", async () => {
    const command = new EngineCommand({ executable: script("talk", "echo one; echo two >&2; printf 'three'"), args: [], env });
    const lines: string[] = [];
    expect(await command.collect(5_000, (line) => lines.push(line))).toBe(0);
    expect(lines.sort()).toEqual(["one", "three", "two"]);
  });

  it("passes arguments, folder and environment through", async () => {
    const command = new EngineCommand({
      executable: script("args", 'echo "$1|$2|$(pwd -P)|$BOTTO_TEST"'),
      args: ["serve", "--port"],
      cwd: root,
      env: { ...env, BOTTO_TEST: "yes" },
    });
    const lines: string[] = [];
    await command.collect(5_000, (line) => lines.push(line));
    expect(lines[0]?.split("|").slice(0, 2)).toEqual(["serve", "--port"]);
    expect(lines[0]?.endsWith("|yes")).toBe(true);
  });

  it("reports the exit code, or the signal that ended it", async () => {
    expect(await new EngineCommand({ executable: script("fail", "exit 3"), args: [], env }).exited).toBe(3);
    const sleeper = new EngineCommand({ executable: script("sleep", "exec /bin/sleep 30"), args: [], env });
    await sleeper.stop();
    expect(await sleeper.exited).toBe(15);
  });

  it("stops its whole group, escalating past a child that ignores SIGTERM", async ({ onTestFinished }) => {
    const stopGraceMs = 300;
    const executable = script(
      "resistant",
      `trap 'exit 0' TERM
/bin/sh -c 'trap "" TERM; echo "$$" > "$1"; exec /bin/sleep 60' sh "${root}/child" &
wait`,
    );
    const command = new EngineCommand({ executable, args: [], env, stopGraceMs });
    onTestFinished(async () => {
      vi.useRealTimers();
      await command.stop();
    });
    await until(() => existsSync(join(root, "child")) && readFileSync(join(root, "child"), "utf8").trim() !== "");
    const child = Number(readFileSync(join(root, "child"), "utf8"));

    vi.useFakeTimers({ toFake: ["Date"] });
    const stopping = command.stop();
    expect(await command.exited).toBe(0);
    vi.advanceTimersByTime(stopGraceMs - 1);
    expect(await Promise.race([stopping.then(() => "stopped"), delay(40, "waiting")])).toBe("waiting");
    expect(alive(child)).toBe(true);
    vi.advanceTimersByTime(1);
    await stopping;
    vi.useRealTimers();
    await until(() => !alive(child));
  });

  it("stops what a leader left behind when it exits by itself", async () => {
    const executable = script("orphaner", `( trap '' TERM; exec /bin/sleep 60 ) &\necho "$!" > "${root}/child"`);
    const command = new EngineCommand({ executable, args: [], env, stopGraceMs: 200 });
    expect(await command.exited).toBe(0);
    const child = Number(readFileSync(join(root, "child"), "utf8"));
    expect(alive(child)).toBe(true);
    await command.stop();
    await until(() => !alive(child));
  });

  it("stops a command that runs past its collect timeout", async ({ onTestFinished }) => {
    const command = new EngineCommand({
      executable: process.execPath,
      args: ["-e", "setInterval(() => {}, 1_000)"],
      env,
    });
    onTestFinished(() => command.stop());
    expect(await command.collect(1, () => {})).toBeUndefined();
    expect(alive(command.pid)).toBe(false);
  });

  it("leaves processes outside its group alone", async () => {
    const outsider = new EngineCommand({ executable: script("outsider", "exec /bin/sleep 30"), args: [], env });
    const command = new EngineCommand({ executable: script("inside", "exec /bin/sleep 30"), args: [], env });
    await command.stop();
    expect(alive(outsider.pid)).toBe(true);
    await outsider.stop();
  });

  it("throws when the executable can't run", () => {
    expect(() => new EngineCommand({ executable: join(root, "missing"), args: [], env })).toThrow(/Couldn’t start missing/);
  });
});
