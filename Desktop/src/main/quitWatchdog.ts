import { execFileSync, spawn } from "node:child_process";
import { closeSync, constants, mkdtempSync, openSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { App } from "electron";

import { quitTrace } from "./quitTrace.ts";

// Ordinary quits usually take less than a second. Leave five seconds for
// Chromium cleanup before bounding the 12–42 s stalls seen in close traces.
const quitDeadlineMs = 5_000;

// FD 0 becomes readable at EOF when the exact app process closes the pipe.
// Check it again before signaling, with a live check of the watchdog's parent.
export const quitWatchdogScript = String.raw`
zmodload zsh/system zsh/zselect zsh/datetime || exit 1
[[ $sysparams[ppid] == "$1" ]] || exit 0
typeset -F SECONDS=0
zselect -t "$2" -r 0 && exit 0
(( SECONDS * 100 >= $2 )) || exit 1
zselect -t 0 -r 0 && exit 0
[[ $sysparams[ppid] == "$1" ]] || exit 0
if [[ -n "$3" ]]; then
  typeset -i now=$(( EPOCHREALTIME * 1000 )) elapsed=$(( SECONDS * 1000 ))
  printf '{"time":%d,"pid":%d,"phase":"electron.quit-watchdog-deadline","elapsedMs":%d}\n' "$now" "$1" "$elapsed" >> "$3"
fi
typeset -i helpers=0
if [[ -n "$4" ]]; then
  # Only this browser's own bundled Chromium helpers may be signaled. Their
  # process group can be inherited from the shell that started the app.
  while read -r -u 3 pid parent executable; do
    [[ "$parent" == "$1" && "$executable" == "$4"*".app/Contents/MacOS/"* ]] || continue
    zselect -t 0 -r 0 && exit 0
    [[ $sysparams[ppid] == "$1" ]] || exit 0
    if kill -KILL -- "$pid"; then
      (( helpers += 1 ))
      if [[ -n "$3" ]]; then
        typeset -i now=$(( EPOCHREALTIME * 1000 ))
        printf '{"time":%d,"pid":%d,"phase":"electron.forced-helper-exit","helperPid":%d}\n' "$now" "$1" "$pid" >> "$3"
      fi
    fi
  done 3<<< "$(/bin/ps -ww -axo pid=,ppid=,comm=)"
fi
zselect -t 0 -r 0 && exit 0
[[ $sysparams[ppid] == "$1" ]] || exit 0
kill -KILL -- "$1" || exit 1
if [[ -n "$3" ]]; then
  typeset -i now=$(( EPOCHREALTIME * 1000 )) elapsed=$(( SECONDS * 1000 ))
  printf '{"time":%d,"pid":%d,"phase":"electron.forced-exit","elapsedMs":%d,"signal":"SIGKILL","helpersKilled":%d}\n' \
    "$now" "$1" "$elapsed" "$helpers" >> "$3"
fi
`;

/** Call once Botto has finished its work on an ordinary Quit. */
export function watchForStalledQuit(app: Pick<App, "once">, updateOwnsQuit?: () => boolean): void {
  if (process.platform !== "darwin") return;
  app.once("quit", () => {
    if (updateOwnsQuit?.()) return;
    try {
      startWatchdog();
    } catch {
      quitTrace?.("electron.quit-watchdog-unavailable");
    }
  });
}

function startWatchdog(): void {
  const executable = realpathSync(process.execPath);
  const helpers = join(dirname(executable), "../Frameworks", `${basename(executable)} Helper`);
  const directory = mkdtempSync(join(tmpdir(), "botto-quit-"));
  let reader: number | undefined;
  let writer: number | undefined;
  try {
    const pipe = join(directory, "lifetime");
    execFileSync("/usr/bin/mkfifo", [pipe], { stdio: "ignore", timeout: 1_000 });
    reader = openSync(pipe, constants.O_RDONLY | constants.O_NONBLOCK);
    writer = openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK);
    const watchdog = spawn("/bin/zsh", [
      "-dfc", quitWatchdogScript, "botto-quit-watchdog", String(process.pid),
      String(quitDeadlineMs / 10), process.env["BOTTO_DESKTOP_QUIT_TRACE"] ?? "", helpers,
    ], { detached: true, stdio: [reader, "ignore", "ignore"], env: {} });
    watchdog.on("error", () => quitTrace?.("electron.quit-watchdog-unavailable"));
    if (watchdog.pid !== undefined) {
      // The OS closes this raw writer at process exit. Electron can close a
      // Node-managed child stdin before its native shutdown has finished.
      writer = undefined;
      watchdog.unref();
      quitTrace?.("electron.quit-watchdog-spawned", { watchdogPid: watchdog.pid, deadlineMs: quitDeadlineMs });
    }
  } finally {
    if (reader !== undefined) closeSync(reader);
    if (writer !== undefined) closeSync(writer);
    rmSync(directory, { recursive: true, force: true });
  }
}
