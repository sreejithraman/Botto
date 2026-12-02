import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";

import { quitWatchdogScript } from "./quitWatchdog.ts";

it.runIf(process.platform === "darwin")("leaves a live PID alone when the lifetime pipe reaches EOF", async () => {
  // Run the real script under a disposable parent, so a regression cannot kill
  // this test runner. The parent stays alive until the watchdog exits cleanly.
  const parent = `
    const { spawn } = require("node:child_process");
    const child = spawn("/bin/zsh", ["-dfc", process.argv[1], "botto-quit-watchdog", String(process.pid), "20", ""],
      { stdio: ["pipe", "ignore", "inherit"], env: {} });
    child.once("exit", (code, signal) => { process.exitCode = signal ? 1 : code; });
    child.stdin.end();
  `;
  await expect(promisify(execFile)(process.execPath, ["-e", parent, quitWatchdogScript], { timeout: 3_000 })).resolves.toMatchObject({
    stderr: "",
  });
});
