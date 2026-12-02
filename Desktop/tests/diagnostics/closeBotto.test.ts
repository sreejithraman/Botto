import type { ElectronApplication } from "@playwright/test";
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { closeBotto, traceLaunch } from "../e2e/closeBotto.ts";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
  execFileSync: () => "",
}));

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "botto-close-"));
  vi.useFakeTimers();
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

function closing() {
  const child = Object.assign(new EventEmitter(), { pid: 42, exitCode: null, signalCode: null });
  const pending = Promise.withResolvers<void>();
  const app = Object.assign(new EventEmitter(), { process: () => child, close: () => pending.promise });
  const path = join(folder, "electron-close.jsonl");
  const application = app as unknown as ElectronApplication;
  traceLaunch(application, path);
  return {
    closed: closeBotto(application),
    finish: pending.resolve,
    phases: () => readFileSync(path, "utf8").trim().split("\n").map((line) => JSON.parse(line).phase),
  };
}

it("returns a fast close without a warning or a later stack sample", async () => {
  const quit = closing();
  quit.finish();
  await quit.closed;
  await vi.advanceTimersByTimeAsync(12_000);
  expect(quit.phases()).toEqual(["playwright.launched", "playwright.close-start", "playwright.close-return"]);
  expect(console.info).not.toHaveBeenCalled();
  expect(execFile).not.toHaveBeenCalled();
});

it("inventories helpers at three seconds and reports a slow close once at eight seconds", async () => {
  const quit = closing();
  await vi.advanceTimersByTimeAsync(7_999);
  expect(quit.phases()).toContain("playwright.waiting");
  if (process.platform !== "win32") expect(quit.phases()).toContain("process.children");
  expect(execFile).not.toHaveBeenCalled();
  expect(console.info).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(console.info).toHaveBeenCalledTimes(1);
  expect(console.info).toHaveBeenCalledWith(expect.stringContaining("electron-close.jsonl"));
  expect(execFile).toHaveBeenCalledTimes(process.platform === "darwin" ? 1 : 0);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(console.info).toHaveBeenCalledTimes(1);
  quit.finish();
  await quit.closed;
});
