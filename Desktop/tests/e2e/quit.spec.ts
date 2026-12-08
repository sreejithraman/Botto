import { readFileSync } from "node:fs";

import { closeBotto, expect, test } from "./fixtures.ts";

test.skip(process.platform !== "darwin", "The quit deadline covers macOS Chromium shutdown stalls.");

test("quits within the post-quit deadline when the Network Service stalls", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await page.waitForLoadState();
  const helpers = await app.evaluate(({ app: electronApp }) => electronApp.getAppMetrics()
    .filter(({ type }) => ["GPU", "Utility", "Tab"].includes(type))
    .map(({ pid, serviceName }) => ({ pid, serviceName })));
  const networkService = helpers.find(({ serviceName }) => serviceName === "network.mojom.NetworkService")?.pid;
  if (networkService === undefined) throw new Error("Electron didn't start its Network Service helper.");

  // The worker holds only this test app's helper until the exit assertion settles.
  const child = app.process();
  process.kill(networkService, "SIGSTOP");
  const closing = closeBotto(app);
  try {
    await expect.poll(() => child.signalCode ?? child.exitCode, { timeout: 10_000 }).not.toBeNull();
    expect([0, "SIGKILL"]).toContain(child.signalCode ?? child.exitCode);
    await expect.poll(() => helpers.filter(({ pid }) => isRunning(pid)), { timeout: 2_000 }).toEqual([]);
  } finally {
    try {
      process.kill(networkService, "SIGCONT");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
    await closing;
  }

  const path = testInfo.outputPath("electron-close.jsonl");
  const readTrace = () => readFileSync(path, "utf8").trim().split("\n")
    .map((line) => JSON.parse(line) as { phase: string; time: number; elapsedMs?: number; helperPid?: number });
  await expect.poll(() => readTrace().some(({ phase, helperPid }) =>
    phase === "electron.forced-helper-exit" && helperPid === networkService,
  )).toBe(true);
  const lifecycle = [
    "electron.quit", "electron.quit-watchdog-spawned", "electron.quit-watchdog-deadline", "process.exit",
  ];
  const witnessed = readTrace().filter(({ phase }) => lifecycle.includes(phase));
  expect(witnessed.map(({ phase }) => phase)).toEqual(lifecycle);
  expect(witnessed[2]?.elapsedMs).toBeGreaterThanOrEqual(5_000);
  expect(witnessed[3]!.time - witnessed[0]!.time).toBeLessThan(7_500);
});

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    return false;
  }
}
