/**
 * The host actions for files, over the preload bridge: preview a file in the
 * main process's isolated preview window (ADR 0004), save or share it, and
 * open a copy in its default app, and show the bot's outputs on this computer. Failures throw a
 * `BottoServiceError`, as service calls do.
 */
import type { LocalFile, MenuAnchor } from "../../../contract/bridge.ts";
import type { DownloadedFile } from "../../../contract/model.ts";
import { unwrap } from "../../../contract/transport.ts";

export async function previewFile(title: string, file: DownloadedFile): Promise<void> {
  unwrap(await window.botto.openPreview({ title, file }));
}

/** Asks where to save the file. False when the person cancels. */
export async function saveFile(file: DownloadedFile): Promise<boolean> {
  return unwrap(await window.botto.saveFile(file)).saved;
}

// Read once; outside a window (unit tests) there is no bridge.
const os = typeof window === "undefined" ? undefined : window.botto?.os;

/** Only macOS has a share menu (`DesktopPlatform.shareFile`). */
export const canShare = os === "darwin";

/** What the system's file browser is called. */
export const showInFolderLabel = os === "darwin" ? "Show in Finder" : os === "win32" ? "Show in File Explorer" : "Show in Folder";

/** Offers the system's share menu for a copy of the file. */
export async function shareFile(file: DownloadedFile, at?: MenuAnchor): Promise<void> {
  unwrap(await window.botto.shareFile(file, at));
}

/** Shows one of the bot's outputs, or its folder, selected in the file browser. */
export async function showLocalFile(file: LocalFile): Promise<void> {
  unwrap(await window.botto.showInFolder(file));
}

/** Opens a private copy of the file in its default app. Only ever on the person's explicit ask. */
export async function openWithDefaultApp(file: DownloadedFile): Promise<void> {
  unwrap(await window.botto.openWithDefaultApp(file));
}

const utf8 = new TextEncoder();

/** A reply's HTML or SVG fence as a file the preview window can open. */
export function fenceFile(format: "html" | "svg", source: string, name?: string): DownloadedFile {
  const title = format === "html" ? /<title[^>]*>([^<]{1,80})<\/title>/iu.exec(source)?.[1]?.trim() : undefined;
  const base = (name?.trim() || title || (format === "html" ? "Page" : "Drawing")).replace(/[/\\:]/gu, "-");
  return {
    name: `${base}.${format}`,
    mimeType: format === "html" ? "text/html" : "image/svg+xml",
    data: utf8.encode(source),
  };
}
