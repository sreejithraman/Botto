import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { PortListener } from "./index.ts";

// The C locale keeps `lstart` in one shape; other locales reorder and translate it.
const run = async (file: string, args: readonly string[]) =>
  (await promisify(execFile)(file, args, { timeout: 3_000, env: { ...process.env, LC_ALL: "C" } })).stdout;

/**
 * A process as macOS's `ps` reports it. Everything that decides whether Botto
 * may stop it comes from one `ps` snapshot; the executable's name, for what the
 * window says, comes from a second.
 */
export async function describeProcessWithPs(pid: number): Promise<PortListener | undefined> {
  if (!Number.isSafeInteger(pid) || pid <= 1) return undefined;
  const [fields, executable] = await Promise.all([
    run("/bin/ps", ["-ww", "-o", "ppid=,pgid=,uid=,lstart=,args=", "-p", String(pid)]).catch(() => ""),
    run("/bin/ps", ["-o", "comm=", "-p", String(pid)]).catch(() => ""),
  ]);
  // lstart is five words, such as "Sun Nov 30 12:00:00 2026".
  const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/u.exec(fields.trim());
  if (!match) return undefined;
  return {
    pid,
    ppid: Number(match[1]),
    pgid: Number(match[2]),
    uid: Number(match[3]),
    started: (match[4] ?? "").replace(/\s+/gu, " "),
    executable: executable.trim(),
    args: (match[5] ?? "").trim(),
  };
}

/** The process listening on a TCP port, from macOS's `lsof` and `ps`. */
export async function findPortListenerWithLsof(port: number): Promise<PortListener | undefined> {
  // lsof exits 1 when nothing listens.
  const listing = await run("/usr/sbin/lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"]).catch(() => "");
  const pid = Number(/^p(\d+)$/mu.exec(listing)?.[1]);
  return pid ? describeProcessWithPs(pid) : undefined;
}
