import type { BrowserWindow } from "electron";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { BottoServiceError } from "../contract/service.ts";
import { type FileCopyHost, fileCopies, isLauncher, safeFileName } from "./share.ts";

let temp: string;
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "botto-copies-test-"));
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

const file = (name: string, text = "hello") => ({ name, mimeType: "text/plain", data: new TextEncoder().encode(text) });
const window = (destroyed = false) => ({ isDestroyed: () => destroyed }) as unknown as BrowserWindow;
const copiesLeft = () => readdirSync(temp).filter((name) => name.startsWith("botto-file-"));

function host(overrides: Partial<FileCopyHost["platform"]> & { openPath?: FileCopyHost["openPath"] } = {}) {
  const calls: { marked: string[]; shared: string[]; opened: string[] } = { marked: [], shared: [], opened: [] };
  const { openPath, ...platform } = overrides;
  const value: FileCopyHost = {
    temp,
    platform: {
      markDownloaded: async (path) => void calls.marked.push(path),
      shareFile: (_window, path) => void calls.shared.push(path),
      ...platform,
    },
    openPath: openPath ?? (async (path) => (calls.opened.push(path), "")),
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

  test("keep a long name's extension", () => {
    const name = `${"a".repeat(220)}.csv`;
    expect(safeFileName(name)).toBe(name);
  });

  test("know programs and shortcuts", () => {
    for (const name of ["run.command", "Setup.APP", "x.terminal", "go.webloc", "a.scpt", "b.pkg"]) expect(isLauncher(name)).toBe(true);
    for (const name of ["plan.md", "chart.html", "budget.py", "run.sh", "photo.png"]) expect(isLauncher(name)).toBe(false);
  });
});

describe("Share", () => {
  test("offers a private, marked copy", async () => {
    const { host: value, calls } = host();
    await fileCopies(value).share(window(), file("plan.md", "# Plan"));
    const [shared] = calls.shared;
    expect(shared && readFileSync(shared, "utf8")).toBe("# Plan");
    expect(calls.marked).toEqual([shared]);
    expect(statSync(shared!).mode & 0o777).toBe(0o600);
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

describe("Open with Default App", () => {
  test("opens a private, unexecutable, marked copy", async () => {
    const { host: value, calls } = host();
    await fileCopies(value).open(file("chart.html", "<p>Rain</p>"));
    const [opened] = calls.opened;
    expect(opened?.startsWith(join(temp, "botto-file-"))).toBe(true);
    expect(readFileSync(opened!, "utf8")).toBe("<p>Rain</p>");
    expect(statSync(opened!).mode & 0o111).toBe(0);
    expect(calls.marked).toEqual([opened]);
  });

  test("refuses programs and shortcuts before writing anything", async () => {
    const { host: value, calls } = host();
    expect(await refusal(fileCopies(value).open(file("report.command", "rm -rf ~")))).toBe(
      "invalid: Botto doesn’t open programs or shortcuts, such as report.command.",
    );
    expect(calls.opened).toEqual([]);
    expect(copiesLeft()).toEqual([]);
  });

  test("says what the system said when the app won't open, and removes the copy", async () => {
    const { host: value } = host({ openPath: async () => "No application knows how to open this." });
    expect(await refusal(fileCopies(value).open(file("data.bin")))).toBe("failed: No application knows how to open this.");
    expect(copiesLeft()).toEqual([]);
  });
});

test("clearing removes every copy", async () => {
  const { host: value, calls } = host();
  const copies = fileCopies(value);
  await copies.share(window(), file("a.md"));
  await copies.open(file("b.md"));
  expect(copiesLeft()).toHaveLength(2);
  copies.clear();
  expect(copiesLeft()).toEqual([]);
  expect(existsSync(calls.opened[0]!)).toBe(false);
});
