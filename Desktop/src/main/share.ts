/**
 * Private copies of a bot file, for Share… and Open with Default App. Each is
 * written to a folder only this user can read, unexecutable and marked as
 * downloaded, as BottoMac's `MacPreviewFile` shares a temporary copy. Opening
 * a copy, never the bot's own file, means what opens is exactly what Botto
 * read, and a script can't run from it. The copies stay while Botto runs,
 * since a share or an open app can outlast its menu, and go when Botto exits.
 */
import type { BrowserWindow } from "electron";
import { rmSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import type { MenuAnchor } from "../contract/bridge.ts";
import type { DownloadedFile } from "../contract/model.ts";
import { BottoServiceError } from "../contract/service.ts";
import type { DesktopPlatform } from "../platform/index.ts";

/** A file name that stays one name in one folder: no folders, no leading dots or spaces, no control characters. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes.
  const leaf = basename(name.replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f:]/gu, "");
  const clean = leaf.replace(/^[\s.]+/u, "").trim();
  return clean || "file";
}

/**
 * Kinds of file that start a program or act when opened, rather than show a
 * document. Open with Default App refuses them; Show in Finder still works.
 */
const launchers = new Set([
  ".app", ".command", ".tool", ".terminal", ".workflow", ".action", ".scpt", ".scptd", ".applescript",
  ".pkg", ".mpkg", ".dmg", ".jar", ".webloc", ".inetloc", ".fileloc", ".url", ".shortcut", ".desktop",
]);

export function isLauncher(name: string): boolean {
  return launchers.has(extname(safeFileName(name)).toLowerCase());
}

export interface FileCopies {
  share(window: BrowserWindow, file: DownloadedFile, at?: MenuAnchor): Promise<void>;
  /** Opens a copy in its default app. */
  open(file: DownloadedFile): Promise<void>;
  /** Removes every copy. Synchronous, so it can run as the process exits. */
  clear(): void;
}

export interface FileCopyHost {
  readonly temp: string;
  readonly platform: Pick<DesktopPlatform, "markDownloaded" | "shareFile">;
  /** The default app for a path; an error message when it can't open. */
  readonly openPath: (path: string) => Promise<string>;
}

export function fileCopies(host: FileCopyHost): FileCopies {
  const { platform } = host;
  const folders = new Set<string>();
  const remove = (folder: string) => {
    folders.delete(folder);
    rmSync(folder, { recursive: true, force: true });
  };
  /** Writes the copy and hands its path to `use`; a copy that fails on the way is removed at once. */
  const withCopy = async (file: DownloadedFile, use: (path: string) => Promise<void> | void) => {
    // mkdtemp makes the folder readable by this user only.
    const folder = await mkdtemp(join(host.temp, "botto-file-"));
    folders.add(folder);
    try {
      const path = join(folder, safeFileName(file.name));
      await writeFile(path, file.data, { mode: 0o600 });
      await platform.markDownloaded(path);
      await use(path);
    } catch (error) {
      remove(folder);
      throw error;
    }
  };
  return {
    async share(window, file, at) {
      const share = platform.shareFile;
      if (!share) throw new BottoServiceError({ code: "unavailable", message: "Sharing isn’t available on this computer yet." });
      await withCopy(file, (path) => {
        if (window.isDestroyed()) throw new BottoServiceError({ code: "invalid", message: "Share from Botto’s window." });
        share(window, path, at);
      });
    },
    async open(file) {
      if (isLauncher(file.name)) {
        throw new BottoServiceError({ code: "invalid", message: `Botto doesn’t open programs or shortcuts, such as ${safeFileName(file.name)}.` });
      }
      await withCopy(file, async (path) => {
        const failure = await host.openPath(path);
        if (failure) throw new BottoServiceError({ code: "failed", message: failure });
      });
    },
    clear() {
      for (const folder of [...folders]) remove(folder);
    },
  };
}
