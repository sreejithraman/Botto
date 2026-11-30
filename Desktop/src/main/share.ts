/**
 * Private copies of a bot file, for Share…. Each is written to a folder only
 * this user can read, unexecutable and marked as downloaded, as BottoMac's
 * `MacPreviewFile` shares a temporary copy. The copies stay while Botto runs,
 * since a share can outlast its menu. Botto removes them on exit or, after a
 * crash, at the next startup once their owner is gone.
 */
import type { BrowserWindow } from "electron";
import { rmSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import type { MenuAnchor } from "../contract/bridge.ts";
import type { DownloadedFile } from "../contract/model.ts";
import { BottoServiceError } from "../contract/service.ts";
import type { DesktopPlatform } from "../platform/index.ts";

/** The most bytes a file name can have on macOS, Windows and Linux. */
const nameBytes = 255;
const bytes = (text: string) => new TextEncoder().encode(text).length;
const copyPrefix = "botto-file-";
const copyName = /^botto-file-([1-9]\d*)-[A-Za-z0-9]{6}$/u;

/**
 * A file name that stays one name in one folder: no folders, no leading dots
 * or spaces, no control characters, and short enough to write, keeping its
 * extension.
 */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes.
  const leaf = basename(name.replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f:]/gu, "");
  const clean = leaf.replace(/^[\s.]+/u, "").trim() || "file";
  if (bytes(clean) <= nameBytes) return clean;
  const found = extname(clean);
  const extension = bytes(found) <= 32 ? found : "";
  let stem = "";
  for (const character of clean.slice(0, clean.length - extension.length)) {
    if (bytes(stem + character) + bytes(extension) > nameBytes) break;
    stem += character;
  }
  return stem + extension;
}

export interface FileCopies {
  /** Offers the system's share menu for a private copy, at `at` or the pointer. */
  share(window: BrowserWindow, file: DownloadedFile, at?: MenuAnchor): Promise<void>;
  /** Removes every copy. Synchronous, so it can run as the process exits. */
  clear(): void;
}

export interface FileCopyHost {
  readonly temp: string;
  readonly platform: Pick<DesktopPlatform, "markDownloaded" | "shareFile">;
}

export function fileCopies(host: FileCopyHost): FileCopies {
  const { platform } = host;
  void sweepStaleCopies(host.temp).catch(() => {});
  const folders = new Set<string>();
  const remove = (folder: string) => {
    folders.delete(folder);
    rmSync(folder, { recursive: true, force: true });
  };
  return {
    async share(window, file, at) {
      const share = platform.shareFile;
      if (!share) throw new BottoServiceError({ code: "unavailable", message: "Sharing isn’t available on this computer yet." });
      // mkdtemp makes the folder readable by this user only.
      const folder = await mkdtemp(join(host.temp, `${copyPrefix}${process.pid}-`));
      folders.add(folder);
      try {
        const path = join(folder, safeFileName(file.name));
        await writeFile(path, file.data, { mode: 0o600 });
        await platform.markDownloaded(path);
        if (window.isDestroyed()) throw new BottoServiceError({ code: "invalid", message: "Share from Botto’s window." });
        share(window, path, at);
      } catch (error) {
        // A copy that fails on the way goes at once.
        remove(folder);
        throw error;
      }
    },
    clear() {
      for (const folder of [...folders]) remove(folder);
    },
  };
}

async function sweepStaleCopies(temp: string): Promise<void> {
  const stale: string[] = [];
  for (const entry of await readdir(temp, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const owner = copyName.exec(entry.name)?.[1];
    if (!owner) continue;
    try {
      process.kill(Number(owner), 0);
    } catch (error) {
      // Only a missing process proves the copy is stale. A reused PID also keeps it for now.
      if ((error as NodeJS.ErrnoException).code === "ESRCH") stale.push(entry.name);
    }
  }
  await Promise.all(stale.map((name) => rm(join(temp, name), { recursive: true, force: true }).catch(() => {})));
}
