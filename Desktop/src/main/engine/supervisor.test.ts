import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { NetworkInterfaceInfo } from "node:os";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { waitForStartup } from "../../../tests/engine/waitForStartup.ts";
import type { EngineState } from "@botto/core/contract";
import { engineOperations, supervisedAccess } from "./service.ts";
import { memoryEngineSettings } from "./settings.ts";
import { type EngineEvent, EngineSupervisor, type EngineSupervisorOptions } from "./supervisor.ts";

/** A stand-in `t3` whose behavior the test picks through the environment. */
const fakeT3 = `#!/bin/sh
case "$1" in
serve)
  echo "$@" > "$FAKE_DIR/serve-args"
  pwd -P > "$FAKE_DIR/serve-cwd"
  echo "$$" > "$FAKE_DIR/serve-pid"
  case "$FAKE_SERVE" in
    exit) echo "boom"; exit 7 ;;
    silent) exec /bin/sleep 60 ;;
    resistant|orphan)
      ( trap '' TERM; exec /bin/sleep 60 ) &
      echo "$!" > "$FAKE_DIR/child-pid" ;;
  esac
  if [ "$FAKE_SERVE" = orphan ]; then echo "Pairing URL: http://192.168.1.5:$3/pair#token=startup"; /bin/sleep 0.3; exit 0; fi
  [ "$FAKE_SERVE" = resistant ] && trap '' TERM
  printf '\\033[32mINFO\\033[0m Listening\\n'
  echo "Token: SECRET"
  echo "Pairing URL: http://192.168.1.5:$3/pair#token=startup"
  echo "App link: t3code://pair?pairingUrl=x"
  echo "  █▀▀▀▀▀█  "
  exec /bin/sleep 60 ;;
pair)
  echo "$@" > "$FAKE_DIR/pair-args"
  case "$FAKE_PAIR" in
    fail) exit 1 ;;
    slow) /bin/sleep 1 ;;
    held)
      until [ -e "$FAKE_DIR/pair-release" ]; do /bin/sleep 0.01; done ;;
  esac
  echo "Pairing URL: http://192.168.1.5:3774/pair#token=minted" ;;
esac
`;

let root: string;
let bin: string;
let supervisors: EngineSupervisor[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "botto-engine-supervisor-"));
  bin = join(root, "bin");
  mkdirSync(bin);
  executable(join(bin, "t3"), fakeT3);
  supervisors = [];
});

afterEach(async () => {
  await Promise.all(supervisors.map((supervisor) => supervisor.stop()));
  rmSync(root, { recursive: true, force: true });
});

function executable(path: string, body: string): string {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
  chmodSync(path, 0o755);
  return path;
}

function ipv4(address: string): NetworkInterfaceInfo {
  return { address, family: "IPv4", internal: false, netmask: "255.255.255.0", mac: "00:00:00:00:00:00", cidr: null };
}

function supervisor(
  fields: { env?: Record<string, string>; override?: string; bundled?: boolean } & Partial<EngineSupervisorOptions> = {},
): { engine: EngineSupervisor; events: EngineEvent[]; states: () => EngineState[] } {
  const { env, override, bundled, timeouts, ...rest } = fields;
  const events: EngineEvent[] = [];
  const engine = new EngineSupervisor({
    port: 4123,
    baseDirectory: join(root, "data", "t3-server"),
    platform: {
      runsBundledEngine: bundled ?? false,
      searchDirectories: [],
      isLANInterface: (name) => name.startsWith("en"),
      preferredLANInterface: "en0",
    },
    resources: join(root, "resources"),
    settings: memoryEngineSettings(override),
    env: { PATH: `${bin}:/usr/bin:/bin`, FAKE_DIR: root, ELECTRON_RUN_AS_NODE: "1", ...env },
    home: join(root, "home"),
    networkInterfaces: () => ({ en0: [ipv4("192.168.1.5")] }),
    timeouts: { stopGraceMs: 200, logEventMs: 10, ...timeouts },
    ...rest,
  });
  engine.subscribe((event) => events.push(event));
  supervisors.push(engine);
  const states = () =>
    events.flatMap((event) => (event.type === "engine" ? [event.engine.state] : [])).filter((s, i, all) => s !== all[i - 1]);
  return { engine, events, states };
}

async function until(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out");
    await delay(10);
  }
}

/** Whether a process still runs: a zombie waiting to be reaped has stopped running. */
function running(pid: number): boolean {
  try {
    return !execFileSync("/bin/ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).trim().startsWith("Z");
  } catch {
    return false;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("EngineSupervisor", () => {
  it("runs t3 serve on its port and data folder, and is running once it prints a pairing URL", async () => {
    const { engine, states } = supervisor();
    await engine.start();
    expect(engine.engine.state).toBe("starting");
    await until(() => engine.engine.state === "running");
    expect(states()).toEqual(["starting", "running"]);
    const base = join(root, "data", "t3-server");
    expect(readFileSync(join(root, "serve-args"), "utf8").trim()).toBe(`serve --port 4123 --lan --base-dir ${base}`);
    expect(statSync(base).mode & 0o777).toBe(0o700);
    expect(readFileSync(join(root, "serve-cwd"), "utf8").trim()).toMatch(/data\/t3-server$/);
    expect(engine.loopbackOrigin).toBe("http://127.0.0.1:4123");
    // Settings shows the same port and folder (BottoMac's Server port and Server data).
    expect(engine.engine).toMatchObject({ port: 4123, dataFolder: base });
  });

  it("keeps a server log without colors, credentials or QR art", async () => {
    const { engine, events } = supervisor();
    await engine.start();
    await until(() => engine.log.includes("INFO Listening"));
    expect(engine.log).toEqual([`T3 engine: PATH fallback at ${join(bin, "t3")}`, "INFO Listening"]);
    await until(() => events.some((event) => event.type === "engineLog" && event.lines.length === 2));
  });

  it("hands over the startup pairing link once", async () => {
    const { engine } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(engine.takeStartupPairingLink()).toBe("http://192.168.1.5:4123/pair#token=startup");
    expect(engine.takeStartupPairingLink()).toBeUndefined();
  });

  it("finds routes once running", async () => {
    const { engine } = supervisor({
      networkInterfaces: () => ({ en0: [ipv4("192.168.1.5")], utun3: [ipv4("100.101.1.2")] }),
    });
    await engine.start();
    await until(() => engine.engine.routes.tailscale !== undefined);
    expect(engine.engine.routes).toEqual({ lan: "http://192.168.1.5:4123", tailscale: "http://100.101.1.2:4123" });
  });

  it("asks the Tailscale CLI when no interface has a tailnet address", async () => {
    executable(join(bin, "tailscale"), `#!/bin/sh\n[ "$1 $2" = "ip -4" ] && echo 100.88.7.6\n`);
    const { engine } = supervisor();
    expect(await engine.refreshRoutes()).toEqual({ lan: "http://192.168.1.5:4123", tailscale: "http://100.88.7.6:4123" });
    executable(join(bin, "tailscale"), "#!/bin/sh\necho 'Tailscale is stopped.'\nexit 1\n");
    const { engine: offline } = supervisor();
    expect(await offline.refreshRoutes()).toEqual({ lan: "http://192.168.1.5:4123" });
  });

  it("stops the engine's process group, and restarts it", async () => {
    const { engine, states } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    const first = Number(readFileSync(join(root, "serve-pid"), "utf8"));
    await engine.restart();
    expect(alive(first)).toBe(false);
    await until(() => engine.engine.state === "running");
    const second = Number(readFileSync(join(root, "serve-pid"), "utf8"));
    expect(second).not.toBe(first);
    await engine.stop();
    expect(engine.engine.state).toBe("stopped");
    expect(engine.ownsProcesses).toBe(false);
    expect(alive(second)).toBe(false);
    expect(states()).toEqual(["starting", "running", "stopped", "starting", "running", "stopped"]);
  });

  it("reports a dead engine at once and still logs its last words", async () => {
    executable(join(bin, "t3"), `#!/bin/sh\necho "Pairing URL: http://127.0.0.1:1/pair#token=x"\n( /bin/sleep 0.2; echo "late: address in use" ) &\nexit 4\n`);
    const { engine, states } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "failed");
    expect(engine.engine.reason).toBe("T3 exited with status 4.");
    await until(() => engine.log.includes("late: address in use"));
    expect(states()).not.toContain("stopped");
    await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "serverStopped" });
  });

  it("waits for a dead run's leftovers before starting again", async () => {
    executable(
      join(bin, "t3"),
      `#!/bin/sh
if [ -e "$FAKE_DIR/child-pid" ]; then
  kill -0 "$(cat "$FAKE_DIR/child-pid")" 2>/dev/null && echo "old group alive" > "$FAKE_DIR/overlap"
  echo "Pairing URL: http://127.0.0.1:1/pair#token=x"
  exec /bin/sleep 60
fi
( trap '' TERM; exec /bin/sleep 60 ) &
echo "$!" > "$FAKE_DIR/child-pid"
exit 4
`,
    );
    const { engine } = supervisor({ timeouts: { stopGraceMs: 200 } });
    await engine.start();
    await until(() => engine.engine.state === "failed");
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(existsSync(join(root, "overlap"))).toBe(false);
    expect(running(Number(readFileSync(join(root, "child-pid"), "utf8")))).toBe(false);
  });

  it("still stops when a listener throws", async () => {
    const { engine } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    const pid = Number(readFileSync(join(root, "serve-pid"), "utf8"));
    engine.subscribe(() => {
      throw new Error("listener failed");
    });
    await engine.close();
    expect(running(pid)).toBe(false);
  });

  it("ignores a second start while running", async () => {
    const { engine } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    const pid = readFileSync(join(root, "serve-pid"), "utf8");
    await engine.start();
    expect(readFileSync(join(root, "serve-pid"), "utf8")).toBe(pid);
  });

  it("fails when the engine exits on its own", async () => {
    const { engine } = supervisor({ env: { FAKE_SERVE: "exit" } });
    await engine.start();
    await until(() => engine.engine.state === "failed");
    expect(engine.engine.reason).toBe("T3 exited with status 7.");
    await until(() => engine.log.includes("boom"));
    await until(() => !engine.ownsProcesses);
  });

  it("fails and stops an engine that never prints a pairing URL", async () => {
    const { engine } = supervisor({ env: { FAKE_SERVE: "silent" }, timeouts: { startupMs: 1_400, stopGraceMs: 200 } });
    await engine.start();
    await until(() => engine.engine.state === "failed");
    expect(engine.engine.reason).toBe("T3 did not print a pairing URL within 1 second.");
    await until(() => existsSync(join(root, "serve-pid")) && readFileSync(join(root, "serve-pid"), "utf8").trim() !== "");
    const pid = Number(readFileSync(join(root, "serve-pid"), "utf8"));
    await until(() => !running(pid));
    await until(() => !engine.ownsProcesses);
  });

  it("says where to set t3 when there is none", async () => {
    const { engine } = supervisor({ env: { PATH: "/usr/bin:/bin" } });
    await engine.start();
    expect(engine.engine).toMatchObject({ state: "failed", reason: expect.stringMatching(/Botto Settings/) });
  });

  it("uses the Settings override from the next start, and refuses a bad one", async () => {
    const custom = executable(join(root, "home", "tools", "t3"), fakeT3);
    const { engine, events } = supervisor({ override: "/not/here" });
    await engine.start();
    expect(engine.engine.reason).toBe("The t3 path in Botto Settings must point to an executable file.");
    await expect(engineOperations(engine).setEngineExecutable(root)).rejects.toMatchObject({ code: "invalid" });
    expect(engine.engine.executableOverride).toBe("/not/here");
    engine.setExecutableOverride("");
    expect(engine.engine.executableOverride).toBe("");
    engine.setExecutableOverride("  ~/tools/t3 ");
    expect(engine.engine.executableOverride).toBe("~/tools/t3");
    expect(events.at(-1)).toMatchObject({ type: "engine", engine: { executableOverride: "~/tools/t3" } });
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(engine.log[0]).toBe(`T3 engine: Settings override at ${custom}`);
  });

  it("prefers the bundled engine only where the platform runs it", async () => {
    const bundled = executable(join(root, "resources", "T3Engine", "t3"), fakeT3);
    const { engine } = supervisor({ bundled: true });
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(engine.log[0]).toBe(`T3 engine: bundled at ${bundled} (pin metadata unavailable)`);
    const { engine: intel } = supervisor({ bundled: false });
    await engine.stop();
    await intel.start();
    expect(intel.log[0]).toBe(`T3 engine: PATH fallback at ${join(bin, "t3")}`);
  });

  it("keeps Electron's switches out of the engine's environment", async () => {
    executable(join(bin, "t3"), `#!/bin/sh\nenv > "$FAKE_DIR/env"\necho "Pairing URL: http://127.0.0.1:1/pair#token=x"\nexec /bin/sleep 60\n`);
    const { engine } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    const env = readFileSync(join(root, "env"), "utf8");
    expect(env).not.toMatch(/ELECTRON_RUN_AS_NODE/);
    expect(env).toMatch(/^NO_COLOR=1$/m);
    expect(env).toMatch(new RegExp(`^PATH=${bin}:/usr/bin:/bin$`, "m"));
  });

  it("runs every provider in Botto's own homes, made before the engine starts, whatever the shell set (W139)", async () => {
    executable(join(bin, "t3"), [
      "#!/bin/sh",
      'env > "$FAKE_DIR/env"',
      '[ -d "$CLAUDE_CONFIG_DIR" ] && [ -d "$CODEX_HOME" ] && touch "$FAKE_DIR/homes-existed"',
      'echo "Pairing URL: http://127.0.0.1:1/pair#token=x"',
      "exec /bin/sleep 60",
      "",
    ].join("\n"));
    const order: string[] = [];
    const { engine } = supervisor({
      env: { CLAUDE_CONFIG_DIR: "/Users/a/.claude", CODEX_HOME: "/Users/a/.codex" },
      prepareProviderHomes: async (homes) => {
        order.push(existsSync(homes.claude) && existsSync(homes.codex) ? "homes made" : "homes missing");
        order.push(existsSync(join(root, "env")) ? "after serve" : "before serve");
        return ["Copied 2 Claude and 0 Codex session files into Botto’s provider homes."];
      },
    });
    await engine.start();
    await until(() => engine.engine.state === "running");
    const base = join(root, "data", "t3-server");
    const env = readFileSync(join(root, "env"), "utf8");
    expect(env).toMatch(new RegExp(`^CLAUDE_CONFIG_DIR=${base}/providers/claude$`, "m"));
    expect(env).toMatch(new RegExp(`^CODEX_HOME=${base}/providers/codex$`, "m"));
    expect(existsSync(join(root, "homes-existed"))).toBe(true);
    expect(statSync(join(base, "providers", "claude")).mode & 0o777).toBe(0o700);
    expect(order).toEqual(["homes made", "before serve"]);
    expect(engine.log).toContain("Copied 2 Claude and 0 Codex session files into Botto’s provider homes.");
  });

  it("starts the engine when bringing earlier sessions in fails, and says so", async () => {
    const { engine } = supervisor({ prepareProviderHomes: () => Promise.reject(Object.assign(new Error("no space"), { code: "ENOSPC" })) });
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(engine.log).toContain("Couldn’t prepare Botto’s provider homes (ENOSPC). Claude and Codex may not work until this is fixed.");
  });

  it("starts the engine, so paired phones still reach it, when a provider home can't be made", async () => {
    const base = join(root, "data", "t3-server");
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, "providers"), "a file where the homes go");
    const { engine } = supervisor();
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(engine.log.some((line) => line.startsWith("Couldn’t prepare Botto’s provider homes"))).toBe(true);
  });

  it("keeps Codex's state database in Botto's home, not one the shell pointed at", async () => {
    executable(join(bin, "t3"), `#!/bin/sh\nenv > "$FAKE_DIR/env"\necho "Pairing URL: http://127.0.0.1:1/pair#token=x"\nexec /bin/sleep 60\n`);
    const { engine } = supervisor({ env: { CODEX_SQLITE_HOME: "/Users/a/.codex" } });
    await engine.start();
    await until(() => engine.engine.state === "running");
    expect(readFileSync(join(root, "env"), "utf8")).not.toMatch(/CODEX_SQLITE_HOME/);
  });

  describe("pairing links", () => {
    it("mints one with t3 pair against the data folder", async () => {
      const { engine } = supervisor();
      await engine.start();
      await until(() => engine.engine.state === "running");
      expect(await engine.mintPairingLink()).toBe("http://192.168.1.5:3774/pair#token=minted");
      expect(readFileSync(join(root, "pair-args"), "utf8").trim()).toBe(`pair --base-dir ${join(root, "data", "t3-server")}`);
    });

    it("needs a running engine, and one link at a time", async () => {
      const { engine } = supervisor({ env: { FAKE_PAIR: "held" } });
      await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "serverStopped" });
      await engine.start();
      expect(await waitForStartup(engine)).toMatchObject({ state: "running" });
      const first = engine.mintPairingLink();
      try {
        await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "pairingInProgress" });
      } finally {
        writeFileSync(join(root, "pair-release"), "");
      }
      await expect(first).resolves.toMatch(/token=minted/);
    });

    it("fails when t3 pair fails, and when the engine stops meanwhile", async () => {
      const { engine } = supervisor({ env: { FAKE_PAIR: "fail" } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "pairingFailed" });
      const { engine: stopping } = supervisor({ env: { FAKE_PAIR: "slow" } });
      await engine.stop();
      await stopping.start();
      await until(() => stopping.engine.state === "running");
      const link = stopping.mintPairingLink();
      await stopping.stop();
      await expect(link).rejects.toMatchObject({ code: "serverStopped" });
    });

    it("mints a phone link over every route, labelled and timed for phones", async () => {
      const { engine } = supervisor({
        networkInterfaces: () => ({ en0: [ipv4("192.168.1.5")], utun3: [ipv4("100.101.1.2")] }),
      });
      const operations = engineOperations(engine);
      await expect(operations.pairPhone()).rejects.toMatchObject({ code: "unavailable" });
      await operations.setPairingTunnel(" https://Botto.Example.com/ ");
      expect(engine.pairingTunnel).toBe("https://botto.example.com");
      await expect(operations.setPairingTunnel("http://botto.example.com")).rejects.toMatchObject({ code: "invalid" });
      expect(engine.pairingTunnel).toBe("https://botto.example.com");
      await engine.start();
      await until(() => engine.engine.state === "running");
      const before = Date.now();
      const pairing = await operations.pairPhone();
      expect(readFileSync(join(root, "pair-args"), "utf8").trim()).toBe(
        `pair --base-dir ${join(root, "data", "t3-server")} --label Botto phone --ttl 5m`,
      );
      expect(pairing.tunnel).toBe("https://botto.example.com");
      expect(pairing.routes).toEqual([
        { kind: "lan", origin: "http://192.168.1.5:4123" },
        { kind: "tailscale", origin: "http://100.101.1.2:4123" },
        { kind: "tunnel", origin: "https://botto.example.com" },
      ]);
      expect(pairing.link).toMatchObject({
        url: "http://192.168.1.5:4123/pair#token=minted&route=http%3A%2F%2F100.101.1.2%3A4123&route=https%3A%2F%2Fbotto.example.com",
        code: "minted",
      });
      const expires = Date.parse(pairing.link!.expiresAt);
      expect(expires).toBeGreaterThanOrEqual(before + 5 * 60_000);
      expect(expires).toBeLessThanOrEqual(Date.now() + 5 * 60_000);
      await operations.setPairingTunnel("");
      expect(engine.pairingTunnel).toBe("");
    });

    it("runs overlapping phone pairings one after another, the newest link last", async () => {
      const { engine } = supervisor({ env: { FAKE_PAIR: "slow" } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      const operations = engineOperations(engine);
      const first = operations.pairPhone();
      const second = operations.pairPhone();
      const [a, b] = await Promise.all([first, second]);
      expect(a.link?.code).toBe("minted");
      expect(b.link?.code).toBe("minted");
      expect(Date.parse(b.link!.expiresAt)).toBeGreaterThan(Date.parse(a.link!.expiresAt));
    });

    it("makes the app's own pairing wait for a phone pairing instead of failing", async () => {
      const { engine } = supervisor({ env: { FAKE_PAIR: "slow" } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      const phone = engineOperations(engine).pairPhone();
      await until(() => existsSync(join(root, "pair-args")));
      await expect(supervisedAccess(engine).pair()).resolves.toMatch(/token=minted/u);
      await expect(phone).resolves.toMatchObject({ link: { code: "minted" } });
    });

    it("says the engine isn't running when it stops during a phone pairing", async () => {
      const { engine } = supervisor({ env: { FAKE_PAIR: "slow" } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      const pairing = engineOperations(engine).pairPhone();
      await until(() => existsSync(join(root, "pair-args")));
      await engine.stop();
      await expect(pairing).rejects.toMatchObject({ code: "unavailable", message: "Start Botto’s engine to pair a phone." });
    });

    it("mints nothing when no route reaches this computer", async () => {
      const { engine } = supervisor({ env: { PATH: bin }, networkInterfaces: () => ({}) });
      await engine.start();
      await until(() => engine.engine.state === "running");
      rmSync(join(root, "pair-args"), { force: true });
      const pairing = await engineOperations(engine).pairPhone();
      expect(pairing).toEqual({
        routes: [
          { kind: "lan", problem: "missing" },
          { kind: "tailscale", problem: "missing" },
          { kind: "tunnel", problem: "missing" },
        ],
        tunnel: "",
      });
      expect(existsSync(join(root, "pair-args"))).toBe(false);
    });

    it("times out a pairing that hangs", async () => {
      executable(join(bin, "t3"), fakeT3.replace("slow) /bin/sleep 1", "slow) exec /bin/sleep 60"));
      const { engine } = supervisor({ env: { FAKE_PAIR: "slow" }, timeouts: { pairingMs: 300, stopGraceMs: 100 } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "pairingFailed" });
    });
  });

  describe("when the app ends", () => {
    const childPid = () => Number(readFileSync(join(root, "child-pid"), "utf8"));

    it("waits for a stop that is still escalating", async () => {
      const { engine } = supervisor({ env: { FAKE_SERVE: "resistant" }, timeouts: { stopGraceMs: 400 } });
      await engine.start();
      await until(() => engine.engine.state === "running");
      const child = childPid();
      const stopping = engine.stop();
      expect(engine.ownsProcesses).toBe(true);
      await engine.close();
      expect(running(child)).toBe(false);
      expect(running(Number(readFileSync(join(root, "serve-pid"), "utf8")))).toBe(false);
      await stopping;
    });

    it("waits for the clean-up after an engine that exited on its own", async () => {
      const { engine } = supervisor({ env: { FAKE_SERVE: "orphan" }, timeouts: { stopGraceMs: 400 } });
      await engine.start();
      await until(() => engine.engine.state === "failed");
      const child = childPid();
      expect(engine.ownsProcesses).toBe(true);
      expect(running(child)).toBe(true);
      await engine.close();
      expect(running(child)).toBe(false);
      expect(engine.ownsProcesses).toBe(false);
    });

    it("starts nothing once closed", async () => {
      executable(join(bin, "tailscale"), `#!/bin/sh\ntouch "$FAKE_DIR/tailscale-ran"\necho 100.88.7.6\n`);
      const { engine } = supervisor({ networkInterfaces: () => ({}) });
      const queued = engine.start();
      await engine.close();
      await queued;
      await engine.start();
      await engine.refreshRoutes();
      expect(engine.engine.state).toBe("stopped");
      expect(engine.ownsProcesses).toBe(false);
      expect(() => readFileSync(join(root, "tailscale-ran"))).toThrow();
      await expect(engine.mintPairingLink()).rejects.toMatchObject({ code: "serverStopped" });
    });
  });

  it("reports a startup timeout as failed without passing through stopped", async () => {
    const { engine, states } = supervisor({ env: { FAKE_SERVE: "silent" }, timeouts: { startupMs: 300, stopGraceMs: 100 } });
    await engine.start();
    await until(() => engine.engine.state === "failed");
    expect(states()).toEqual(["starting", "failed"]);
  });
});
