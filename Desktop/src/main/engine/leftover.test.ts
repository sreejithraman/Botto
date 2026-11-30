import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { waitForStartup } from "../../../tests/engine/waitForStartup.ts";
import { describeProcessWithPs, findPortListenerWithLsof } from "../../platform/portListener.ts";
import type { PortListener } from "../../platform/index.ts";
import { appName, isLeftoverEngine, portHolder, portInUseReason, stopLeftover } from "./leftover.ts";
import { memoryEngineSettings } from "./settings.ts";
import { EngineSupervisor } from "./supervisor.ts";

const expected = { port: 3774, baseDirectory: "/Users/sam/.botto/t3-server", uid: 501 };
const orphan: PortListener = {
  pid: 4821,
  ppid: 1,
  pgid: 4821,
  uid: 501,
  started: "Sun Nov 30 09:20:01 2026",
  executable: "/Applications/Botto.app/Contents/Resources/T3Engine/t3",
  args: "/Applications/Botto.app/Contents/Resources/T3Engine/t3 serve --port 3774 --lan --base-dir /Users/sam/.botto/t3-server",
};

describe("isLeftoverEngine", () => {
  it("is an orphaned t3 serve for this port and data folder, leading its own group", () => {
    expect(isLeftoverEngine(orphan, expected)).toBe(true);
  });

  it("is never a live engine, another user's, another folder's, or anything else", () => {
    // BottoMac's engine while BottoMac runs: its parent is BottoMac.
    expect(isLeftoverEngine({ ...orphan, ppid: 733 }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, uid: 502 }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, pgid: 1 }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, args: orphan.args.replace("t3-server", "t3-server-2") }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, args: orphan.args.replace("3774", "3775") }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, args: orphan.args.replace(" serve ", " pair ") }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, executable: "/usr/bin/python3", args: "python3 -m http.server 3774" }, expected)).toBe(false);
    expect(isLeftoverEngine(orphan, { ...expected, uid: undefined })).toBe(false);
    expect(isLeftoverEngine({ ...orphan, started: "" }, expected)).toBe(false);
  });

  it("matches the whole command line, not words inside it", () => {
    // Another folder whose name starts with Botto's, after a space.
    expect(isLeftoverEngine({ ...orphan, args: `${orphan.args} backup` }, expected)).toBe(false);
    // Something that isn't t3, carrying the same words.
    expect(isLeftoverEngine({ ...orphan, args: `/usr/bin/python3 tool.py ${orphan.args.slice(orphan.args.indexOf("serve"))}` }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, args: `${orphan.args} --base-dir /tmp/other` }, expected)).toBe(false);
    expect(isLeftoverEngine({ ...orphan, args: orphan.args.replace(" --lan", "") }, expected)).toBe(false);
    // t3 by a bare name, as PATH runs it.
    expect(isLeftoverEngine({ ...orphan, args: orphan.args.slice(orphan.args.lastIndexOf("t3 serve")) }, expected)).toBe(true);
  });

  it("never names a group that would reach every process, Botto's own, or a bad ID", () => {
    for (const id of [0, 1, -4821, Number.NaN, process.pid]) {
      expect(isLeftoverEngine({ ...orphan, pid: id, pgid: id }, expected), String(id)).toBe(false);
    }
  });
});

describe("stopLeftover", () => {
  it("signals nothing once the leader is no longer the same process", async () => {
    const unsafe = { ...orphan, pid: 1, pgid: 1 };
    let reads = 0;
    expect(await stopLeftover(unsafe, 1, 10, async () => (reads++, unsafe))).toBe(false);
    expect(reads, "an unsafe group isn't even looked up").toBe(0);
    // A different process under the same ID (another start time) is never signalled.
    const reused = { ...orphan, pid: 999_991, pgid: 999_991 };
    const port = await freePort();
    expect(await stopLeftover(reused, port, 10, async () => ({ ...reused, started: "Mon Dec  1 08:00:00 2026" }))).toBe(true);
  });
});

describe("what the window is told", () => {
  it("names the app holding the port, when it can", () => {
    expect(appName("/Applications/Docker.app/Contents/MacOS/com.docker.backend")).toBe("Docker");
    expect(appName("/opt/homebrew/bin/node")).toBe("node");
    expect(portHolder(orphan, true)).toEqual({ kind: "leftoverEngine" });
    expect(portHolder({ ...orphan, executable: "/Applications/Docker.app/Contents/MacOS/Docker" }, false)).toEqual({
      kind: "otherApp",
      app: "Docker",
    });
    expect(portHolder(undefined, false)).toEqual({ kind: "otherApp" });
  });

  it("says who holds the port in plain words", () => {
    expect(portInUseReason({ kind: "otherApp", app: "Docker" }, 3774)).toBe("Docker is using port 3774, which Botto’s engine needs.");
    expect(portInUseReason({ kind: "otherApp" }, 3774)).toBe("Another app is using port 3774, which Botto’s engine needs.");
    expect(portInUseReason({ kind: "leftoverEngine" }, 3774)).toMatch(/^An engine from an earlier Botto run is still using port 3774\./u);
  });
});

/** A program that listens on a port with t3 serve's arguments, standing in for an engine. */
const holderScript = `
const net = require("node:net");
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
net.createServer(() => {}).listen(port, "0.0.0.0");
setInterval(() => {}, 60_000);
`;

const fakeT3 = `#!/bin/sh
[ "$1" = serve ] || exit 1
echo "$@" > "$FAKE_DIR/serve-args"
echo "Pairing URL: http://192.168.1.5:$3/pair#token=startup"
exec /bin/sleep 60
`;

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

async function listening(port: number): Promise<PortListener> {
  for (let tries = 0; tries < 100; tries++) {
    const found = await findPortListenerWithLsof(port);
    if (found) return found;
    await delay(50);
  }
  throw new Error(`Nothing listened on ${port}.`);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return !execFileSync("/bin/ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).trim().startsWith("Z");
  } catch {
    return false;
  }
}

describe.runIf(process.platform === "darwin")("an engine left on the port (W2-F5)", () => {
  let root: string;
  let port: number;
  let baseDirectory: string;
  const children: ChildProcess[] = [];
  const pids: number[] = [];
  const supervisors: EngineSupervisor[] = [];

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "botto-leftover-"));
    // As under a home folder named for someone like José.
    baseDirectory = join(root, "José", ".botto", "t3-server");
    mkdirSync(join(root, "bin"), { recursive: true });
    mkdirSync(join(root, "engine"), { recursive: true });
    writeFileSync(join(root, "engine", "t3"), holderScript);
    writeFileSync(join(root, "bin", "t3"), fakeT3);
    chmodSync(join(root, "bin", "t3"), 0o755);
    port = await freePort();
  });

  afterEach(async () => {
    await Promise.all(supervisors.splice(0).map((supervisor) => supervisor.close()));
    for (const child of children.splice(0)) child.kill("SIGKILL");
    for (const pid of pids.splice(0)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Gone.
      }
    }
    rmSync(root, { recursive: true, force: true });
  });

  const serveArgs = () => ["serve", "--port", String(port), "--lan", "--base-dir", baseDirectory];

  /** As after a crash: in its own session, its parent gone, so launchd adopts it. */
  async function leaveEngineBehind(): Promise<PortListener> {
    execFileSync("/usr/bin/perl", [
      "-e",
      "use POSIX; my $pid = fork(); exit 0 if $pid; POSIX::setsid(); open STDIN, '<', '/dev/null'; open STDOUT, '>', '/dev/null'; open STDERR, '>', '/dev/null'; exec @ARGV",
      process.execPath,
      join(root, "engine", "t3"),
      ...serveArgs(),
    ]);
    const listener = await listening(port);
    pids.push(listener.pid);
    return listener;
  }

  function supervisor(options: { readonly rereads?: boolean } = {}): EngineSupervisor {
    const engine = new EngineSupervisor({
      port,
      baseDirectory,
      platform: {
        runsBundledEngine: false,
        searchDirectories: [],
        isLANInterface: () => true,
        findPortListener: findPortListenerWithLsof,
        ...(options.rereads === false ? {} : { describeProcess: describeProcessWithPs }),
      },
      resources: join(root, "resources"),
      settings: memoryEngineSettings(join(root, "bin", "t3")),
      env: { PATH: "/usr/bin:/bin", FAKE_DIR: root },
      home: join(root, "home"),
      networkInterfaces: () => ({}),
      timeouts: { startupMs: 3_000, stopGraceMs: 200, logEventMs: 10, leftoverGraceMs: 1_000 },
    });
    supervisors.push(engine);
    return engine;
  }

  it("says an earlier run's engine holds the port, then stops it and starts on request", async () => {
    const leftover = await leaveEngineBehind();
    expect(leftover).toMatchObject({ ppid: 1, pgid: leftover.pid });

    const engine = supervisor();
    await engine.start();
    expect(engine.engine).toMatchObject({ state: "failed", portHolder: { kind: "leftoverEngine" } });
    expect(engine.engine.reason).toMatch(new RegExp(`still using port ${port}\\.`, "u"));
    expect(existsSync(join(root, "serve-args")), "t3 serve never ran").toBe(false);
    expect(alive(leftover.pid)).toBe(true);

    await engine.start({ stopLeftover: true });
    expect(alive(leftover.pid)).toBe(false);
    expect(await waitForStartup(engine)).toMatchObject({ state: "running" });
    expect(readFileSync(join(root, "serve-args"), "utf8")).toContain(`serve --port ${port}`);
    expect(engine.log).toContain(`Stopped the engine an earlier Botto run left on port ${port}.`);
  });

  it("says it's starting from the first moment, and only then that the port is held", async () => {
    await leaveEngineBehind();
    const engine = supervisor();
    const states: string[] = [];
    engine.subscribe((event) => {
      if (event.type === "engine") states.push(event.engine.state);
    });
    await engine.start();
    expect(states).toEqual(["starting", "failed"]);
    // Trying again keeps the failure on screen while it looks.
    states.length = 0;
    await engine.start();
    expect(states.filter((state) => state !== "failed")).toEqual([]);
    expect(engine.engine.state).toBe("failed");
  });

  it("only names a leftover it can't read again before each signal", async () => {
    const leftover = await leaveEngineBehind();
    const engine = supervisor({ rereads: false });
    await engine.start({ stopLeftover: true });
    expect(engine.engine).toMatchObject({ state: "failed", portHolder: { kind: "otherApp" } });
    expect(alive(leftover.pid)).toBe(true);
  });

  it("reads processes the same way in any locale", async () => {
    const leftover = await leaveEngineBehind();
    const locale = process.env["LC_ALL"];
    process.env["LC_ALL"] = "en_GB.UTF-8";
    try {
      expect(await findPortListenerWithLsof(port)).toMatchObject({
        pid: leftover.pid,
        started: leftover.started,
        args: expect.stringContaining(`--base-dir ${baseDirectory}`),
      });
    } finally {
      if (locale === undefined) delete process.env["LC_ALL"];
      else process.env["LC_ALL"] = locale;
    }
  });

  it("never stops a process that isn't an orphaned engine, even with the same arguments", async () => {
    // A live engine: its parent (this test, as BottoMac would be) still runs it.
    const live = spawn(process.execPath, [join(root, "engine", "t3"), ...serveArgs()], { detached: true, stdio: "ignore" });
    children.push(live);
    await listening(port);

    const engine = supervisor();
    await engine.start({ stopLeftover: true });
    expect(engine.engine).toMatchObject({ state: "failed", portHolder: { kind: "otherApp", app: "node" } });
    expect(engine.engine.reason).toBe(`node is using port ${port}, which Botto’s engine needs.`);
    expect(alive(live.pid!)).toBe(true);
    expect(existsSync(join(root, "serve-args"))).toBe(false);
  });

  it("starts as before when nothing holds the port", async () => {
    const engine = supervisor();
    await engine.start();
    expect(await waitForStartup(engine)).toMatchObject({ state: "running" });
    expect(engine.engine.portHolder).toBeUndefined();
  });
});
