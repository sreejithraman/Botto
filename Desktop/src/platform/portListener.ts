import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { PortListener } from "./index.ts";

const run = async (file: string, args: readonly string[]) => (await promisify(execFile)(file, args, { timeout: 3_000 })).stdout;

/** The process listening on a TCP port, from macOS's `lsof` and `ps`. */
export async function findPortListenerWithLsof(port: number): Promise<PortListener | undefined> {
  // lsof exits 1 when nothing listens.
  const listing = await run("/usr/sbin/lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"]).catch(() => "");
  const pid = Number(/^p(\d+)$/mu.exec(listing)?.[1]);
  if (!pid) return undefined;
  const [fields, args] = await Promise.all([
    run("/bin/ps", ["-o", "ppid=,pgid=,uid=,comm=", "-p", String(pid)]).catch(() => ""),
    run("/bin/ps", ["-ww", "-o", "args=", "-p", String(pid)]).catch(() => ""),
  ]);
  const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/u.exec(fields.trim());
  if (!match) return undefined;
  return {
    pid,
    ppid: Number(match[1]),
    pgid: Number(match[2]),
    uid: Number(match[3]),
    executable: match[4] ?? "",
    args: args.trim(),
  };
}
