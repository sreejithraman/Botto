import { appendFileSync } from "node:fs";

// The test worker and main process append to the same per-test timeline. It
// survives debugger detachment and a worker killed during fixture teardown.
export function quitTraceWriter(path: string, pid: number | undefined) {
  return (phase: string, details?: object): void => {
    try {
      appendFileSync(path, JSON.stringify({ time: Date.now(), pid, phase, ...details }) + "\n");
    } catch {
      // Losing a diagnostic file must never interrupt a quit.
    }
  };
}

const path = process.env["BOTTO_DESKTOP_QUIT_TRACE"];
export const quitTrace = path ? quitTraceWriter(path, process.pid) : undefined;
