import { connect } from "node:net";
import { basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import type { EnginePortHolder } from "../../contract/model.ts";
import type { PortListener } from "../../platform/index.ts";

/**
 * W2-F5: after Botto crashes or is SIGKILLed, the engine it started keeps
 * running in its own session and holds the port, so the next start fails.
 * Botto may stop such a leftover, and only such a leftover: exactly the
 * `t3 serve` command the supervisor runs for this port and data folder, run by
 * this user, leading its own process group (as the supervisor starts it), and
 * orphaned (its parent is launchd). A live BottoMac engine has BottoMac as its
 * parent, so it never qualifies.
 */
export function isLeftoverEngine(
  listener: PortListener,
  expected: { readonly port: number; readonly baseDirectory: string; readonly uid: number | undefined },
): boolean {
  const command = `t3 serve --port ${expected.port} --lan --base-dir ${expected.baseDirectory}`;
  return (
    leadsOwnGroup(listener) &&
    expected.uid !== undefined &&
    listener.uid === expected.uid &&
    listener.ppid === 1 &&
    listener.started !== "" &&
    // The whole command line: `t3` by any path, then exactly the supervisor's arguments.
    (listener.args === command || listener.args.endsWith(`/${command}`))
  );
}

/** A group Botto could signal without reaching itself, every process (-1), or its own group (0). */
function leadsOwnGroup(listener: PortListener): boolean {
  const { pid, pgid } = listener;
  return Number.isSafeInteger(pid) && pid > 1 && pgid === pid && pid !== process.pid;
}

/** What holds the port, as the window is told. */
export function portHolder(listener: PortListener | undefined, leftover: boolean): EnginePortHolder {
  if (leftover) return { kind: "leftoverEngine" };
  const app = listener && appName(listener.executable);
  return app ? { kind: "otherApp", app } : { kind: "otherApp" };
}

/** The app's name from its executable: the bundle for a Mac app, else the file. */
export function appName(executable: string): string | undefined {
  const bundle = /\/([^/]+)\.app\/Contents\/MacOS\//u.exec(executable);
  if (bundle?.[1]) return bundle[1];
  const file = basename(executable.trim());
  return file || undefined;
}

/** The engine's words for a port it can't take. */
export function portInUseReason(holder: EnginePortHolder, port: number): string {
  if (holder.kind === "leftoverEngine") {
    return `An engine from an earlier Botto run is still using port ${port}. It was left running when Botto quit unexpectedly.`;
  }
  return `${holder.app ?? "Another app"} is using port ${port}, which Botto’s engine needs.`;
}

/** Whether something accepts connections on the loopback port. */
export function portAnswers(port: number, timeoutMs = 500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const done = (answers: boolean) => {
      socket.destroy();
      resolve(answers);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/**
 * Stops a leftover's whole process group: SIGTERM, then SIGKILL after the
 * grace period, then waits for the port to come free. Before each signal it
 * reads the leader again (`current`) and signals only while it is still the
 * same process: same start time, group and command line. A leader alive under
 * the same identity means its group is still the leftover's, so nothing a
 * reused ID now names is ever signalled. Resolves whether the port came free.
 */
export async function stopLeftover(
  listener: PortListener,
  port: number,
  graceMs: number,
  current: (pid: number) => Promise<PortListener | undefined>,
): Promise<boolean> {
  if (!leadsOwnGroup(listener)) return false;
  const same = async () => {
    const now = await current(listener.pid).catch(() => undefined);
    return now?.started === listener.started && now.pgid === listener.pgid && now.args === listener.args && now.uid === listener.uid;
  };
  const signal = (name: NodeJS.Signals) => {
    try {
      process.kill(-listener.pgid, name);
    } catch {
      // Already gone.
    }
  };
  if (!(await same())) return !(await portAnswers(port, 200));
  signal("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && (await same())) await delay(100);
  if (await same()) signal("SIGKILL");
  const freed = Date.now() + 3_000;
  while (Date.now() < freed) {
    if (!(await portAnswers(port, 200))) return true;
    await delay(50);
  }
  return false;
}
