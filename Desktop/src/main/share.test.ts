import type { BrowserWindow } from "electron";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BottoServiceError } from "../contract/service.ts";
import { type FileCopyHost, fileCopies, safeFileName } from "./share.ts";

vi.mock(import("node:fs/promises"), { spy: true });

let temp: string;
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "botto-copies-test-"));
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

const file = (name: string, text = "hello") => ({ name, mimeType: "text/plain", data: new TextEncoder().encode(text) });
const window = (destroyed = false) => ({ isDestroyed: () => destroyed }) as unknown as BrowserWindow;
const copiesLeft = () => readdirSync(temp).filter((name) => name.startsWith("botto-file-"));

function host(overrides: Partial<FileCopyHost["platform"]> = {}) {
  const calls: { marked: string[]; shared: string[] } = { marked: [], shared: [] };
  const value: FileCopyHost = {
    temp,
    platform: {
      markDownloaded: async (path) => void calls.marked.push(path),
      shareFile: (_window, path) => void calls.shared.push(path),
      ...overrides,
    },
  };
  return { host: value, calls };
}

async function refusal(work: Promise<unknown>): Promise<string> {
  const error = await work.then(() => undefined, (caught: unknown) => caught);
  if (!BottoServiceError.is(error)) throw new Error(`expected a refusal, got ${String(error)}`);
  return `${error.code}: ${error.message}`;
}

describe("safe file names", () => {
  test("stay one name in one folder", () => {
    expect(safeFileName("plan.md")).toBe("plan.md");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("a\\b\\c.txt")).toBe("c.txt");
    expect(safeFileName("we:ird\u0000\u001fname.txt")).toBe("weirdname.txt");
    for (const name of ["..", ".", " ..", " .", "a/ ..", "a/..", "", "   ", "/"]) expect(safeFileName(name)).toBe("file");
    expect(safeFileName(" .bashrc")).toBe("bashrc");
    expect(safeFileName("...hidden")).toBe("hidden");
  });

  test("fit in 255 bytes, keeping the extension", () => {
    const fits = `${"a".repeat(251)}.csv`;
    expect(safeFileName(fits)).toBe(fits);
    expect(safeFileName(`${"a".repeat(300)}.csv`)).toBe(`${"a".repeat(251)}.csv`);
    // Whole characters only: each é is two bytes.
    const accented = safeFileName(`${"é".repeat(200)}.pdf`);
    expect(accented).toBe(`${"é".repeat(125)}.pdf`);
    expect(new TextEncoder().encode(accented).length).toBeLessThanOrEqual(255);
    // An "extension" too long to be one is trimmed with the rest.
    expect(safeFileName(`plan.${"x".repeat(300)}`)).toBe(`plan.${"x".repeat(250)}`);
  });
});

describe("Share", () => {
  test("startup removes only directories whose owner process is gone", async () => {
    const stopped = spawnSync(process.execPath, ["-e", ""], { timeout: 5_000 });
    expect(stopped.status).toBe(0);
    const stale = mkdtempSync(join(temp, `botto-file-${stopped.pid}-`));
    const running = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
    const exited = once(running, "exit");
    const inaccessiblePid = 1;
    const kill = process.kill.bind(process);
    const probe = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
      if (pid === inaccessiblePid && signal === 0) throw Object.assign(new Error("Permission denied"), { code: "EPERM" });
      return kill(pid, signal);
    });
    try {
      const live = mkdtempSync(join(temp, `botto-file-${running.pid}-`));
      const inaccessible = mkdtempSync(join(temp, `botto-file-${inaccessiblePid}-`));
      const unowned = mkdtempSync(join(temp, "botto-file-"));
      const unrelated = mkdtempSync(join(temp, "someone-elses-file-"));
      const nonDirectory = join(temp, `botto-file-${stopped.pid}-file01`);
      writeFileSync(nonDirectory, "keep");
      fileCopies(host().host);
      await expect.poll(() => existsSync(stale)).toBe(false);
      expect(vi.mocked(rm).mock.calls.map(([path]) => path)).toEqual([stale]);
      for (const path of [live, inaccessible, unowned, unrelated, nonDirectory]) expect(existsSync(path)).toBe(true);
    } finally {
      probe.mockRestore();
      vi.mocked(rm).mockClear();
      running.stdin.end();
      await exited;
    }
  });

  test("offers a private, marked copy", async () => {
    const { host: value, calls } = host();
    await fileCopies(value).share(window(), file("plan.md", "# Plan"));
    const [shared] = calls.shared;
    expect(shared && readFileSync(shared, "utf8")).toBe("# Plan");
    expect(calls.marked).toEqual([shared]);
    expect(statSync(shared!).mode & 0o777).toBe(0o600);
    expect(copiesLeft()[0]).toMatch(new RegExp(`^botto-file-${process.pid}-`, "u"));
    expect(statSync(dirname(shared!)).mode & 0o777).toBe(0o700);
  });

  test("is unavailable without a share menu, and leaves nothing behind", async () => {
    const { host: value } = host();
    const { shareFile: _none, ...platform } = value.platform;
    expect(await refusal(fileCopies({ ...value, platform }).share(window(), file("plan.md")))).toBe("unavailable: Sharing isn’t available on this computer yet.");
    expect(copiesLeft()).toEqual([]);
  });

  test("removes its copy at once when preparing it fails, or the window has closed", async () => {
    const failing = host({ markDownloaded: async () => Promise.reject(new Error("xattr failed")) });
    await expect(fileCopies(failing.host).share(window(), file("plan.md"))).rejects.toThrow("xattr failed");
    expect(copiesLeft()).toEqual([]);

    const closed = host();
    expect(await refusal(fileCopies(closed.host).share(window(true), file("plan.md")))).toBe("invalid: Share from Botto’s window.");
    expect(closed.calls.shared).toEqual([]);
    expect(copiesLeft()).toEqual([]);
  });
});

test("clearing removes every copy", async () => {
  const { host: value, calls } = host();
  const copies = fileCopies(value);
  await copies.share(window(), file("a.md"));
  await copies.share(window(), file("a.md"));
  expect(copiesLeft()).toHaveLength(2);
  copies.clear();
  expect(copiesLeft()).toEqual([]);
  expect(existsSync(calls.shared[0]!)).toBe(false);
});
