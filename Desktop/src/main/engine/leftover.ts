import { connect } from "node:net";
import { basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import type { EnginePortHolder } from "../../contract/model.ts";
import type { PortListener } from "../../platform/index.ts";

/**
 * W2-F5: after Botto crashes or is SIGKILLed, the engine it started keeps
 * running in its own session and holds the port, so the next start fails.
 * Botto may stop such a leftover, and only such a leftover: a `t3 serve` for
 * this port and data folder, run by this user, leading its own process group
 * (as the supervisor starts it), and orphaned (its parent is launchd). A live
 * BottoMac engine has BottoMac as its parent, so it never qualifies.
 */
export function isLeftoverEngine(
  listener: PortListener,
  expected: { readonly port: number; readonly baseDirectory: string; readonly uid: number | undefined },
): boolean {
  const args = ` ${listener.args} `;
  return (
    expected.uid !== undefined &&
    listener.uid === expected.uid &&
    listener.ppid === 1 &&
    listener.pgid === listener.pid &&
    / serve /u.test(args) &&
    args.includes(` --port ${expected.port} `) &&
    args.includes(` --base-dir ${expected.baseDirectory} `)
  );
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
 * grace period, then waits for the port to come free. Resolves whether it did.
 */
export async function stopLeftover(listener: PortListener, port: number, graceMs: number): Promise<boolean> {
  const group = -listener.pgid;
  const alive = () => {
    try {
      process.kill(group, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  };
  const signal = (name: NodeJS.Signals) => {
    try {
      process.kill(group, name);
    } catch {
      // Already gone.
    }
  };
  signal("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && alive()) await delay(50);
  if (alive()) signal("SIGKILL");
  const freed = Date.now() + 3_000;
  while (Date.now() < freed) {
    if (!alive() && !(await portAnswers(port, 200))) return true;
    await delay(50);
  }
  return !(await portAnswers(port, 200));
}
