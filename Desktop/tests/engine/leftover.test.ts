// W2-F5 on the real pinned engine: a `t3 serve` an earlier Botto left running
// after a crash holds the port. The supervisor says so instead of failing
// vaguely, and on request stops that engine, and only it, then starts its own.
// Run with `npm run check:live`; a disposable engine on a free port, never 3774.
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { memoryEngineSettings } from "../../src/main/engine/settings.ts";
import { EngineSupervisor } from "../../src/main/engine/supervisor.ts";
import { describeProcessWithPs, findPortListenerWithLsof } from "../../src/platform/portListener.ts";
import { type EngineSandbox, engineSandbox } from "./disposableEngine.ts";

const live = process.env["BOTTO_LIVE_T3"] === "1" && process.platform === "darwin";

describe.runIf(live)("an engine an earlier Botto left on the port", { timeout: 120_000 }, () => {
  let sandbox: EngineSandbox;
  let leftover: number | undefined;
  let supervisor: EngineSupervisor | undefined;

  beforeAll(async () => {
    sandbox = await engineSandbox();
  });

  afterAll(async () => {
    await supervisor?.close();
    if (leftover !== undefined) {
      try {
        process.kill(-leftover, "SIGKILL");
      } catch {
        // Gone.
      }
    }
    sandbox.remove();
  });

  test("is found, stopped on request, and replaced by Botto's own engine", async () => {
    // As after a crash: the engine in its own session, its parent gone.
    execFileSync("/usr/bin/perl", [
      "-e",
      "use POSIX; my $pid = fork(); exit 0 if $pid; POSIX::setsid(); open STDIN, '<', '/dev/null'; open STDOUT, '>', '/dev/null'; open STDERR, '>', '/dev/null'; exec @ARGV",
      sandbox.wrapper,
      "serve",
      "--port",
      String(sandbox.port),
      "--lan",
      "--base-dir",
      sandbox.baseDir,
    ]);
    for (let tries = 0; tries < 300 && leftover === undefined; tries++) {
      leftover = (await findPortListenerWithLsof(sandbox.port))?.pid;
      if (leftover === undefined) await delay(100);
    }
    expect(leftover, "the leftover engine listens").toBeDefined();

    supervisor = new EngineSupervisor({
      port: sandbox.port,
      baseDirectory: sandbox.baseDir,
      platform: {
        runsBundledEngine: false,
        searchDirectories: [],
        isLANInterface: () => false,
        findPortListener: findPortListenerWithLsof,
        describeProcess: describeProcessWithPs,
      },
      resources: sandbox.baseDir,
      settings: memoryEngineSettings(sandbox.wrapper),
      env: { PATH: "/usr/bin:/bin" },
      home: sandbox.baseDir,
    });
    await supervisor.start();
    expect(supervisor.engine).toMatchObject({ state: "failed", portHolder: { kind: "leftoverEngine" } });

    await supervisor.start({ stopLeftover: true });
    expect(() => process.kill(leftover!, 0), "the leftover engine is gone").toThrow();
    const deadline = Date.now() + 40_000;
    while (supervisor.engine.state !== "running" && Date.now() < deadline) {
      expect(supervisor.engine.state).not.toBe("failed");
      await delay(100);
    }
    expect(supervisor.engine.state).toBe("running");
    const own = await findPortListenerWithLsof(sandbox.port);
    expect(own?.pid).not.toBe(leftover);
    expect(own?.ppid).toBe(process.pid);
  });
});
