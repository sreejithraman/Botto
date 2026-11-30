/**
 * Share… for a bot file: a copy in a private temporary folder, offered to the
 * system's share menu, as BottoMac's `MacPreviewFile` shares a temporary copy.
 * The copies stay while Botto runs, since a share can outlast its menu, and
 * go when Botto quits.
 */
import type { BrowserWindow } from "electron";
import { rmSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import type { MenuAnchor } from "../contract/bridge.ts";
import type { DownloadedFile } from "../contract/model.ts";
import { BottoServiceError } from "../contract/service.ts";
import type { DesktopPlatform } from "../platform/index.ts";

/** A file name that stays one name in one folder: no folders, no leading dots, no control characters. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes.
  const leaf = basename(name.replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f:]/gu, "");
  const clean = leaf.replace(/^\.+/u, "").trim().slice(0, 200);
  return clean || "file";
}

export interface FileSharing {
  share(window: BrowserWindow, file: DownloadedFile, at?: MenuAnchor): Promise<void>;
  /** Removes every copy made for sharing. */
  clear(): void;
}

export function fileSharing(options: { readonly temp: string; readonly platform: DesktopPlatform }): FileSharing {
  const { platform } = options;
  const folders = new Set<string>();
  return {
    async share(window, file, at) {
      if (!platform.shareFile) {
        throw new BottoServiceError({ code: "unavailable", message: "Sharing isn’t available on this computer yet." });
      }
      // mkdtemp makes the folder readable by this user only.
      const folder = await mkdtemp(join(options.temp, "botto-share-"));
      folders.add(folder);
      const path = join(folder, safeFileName(file.name));
      await writeFile(path, file.data, { mode: 0o600 });
      await platform.markDownloaded(path);
      platform.shareFile(window, path, at);
    },
    clear() {
      for (const folder of folders) rmSync(folder, { recursive: true, force: true });
      folders.clear();
    },
  };
}
