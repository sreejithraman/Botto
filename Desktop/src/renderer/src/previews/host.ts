/**
 * The host actions for files, over the preload bridge: preview a file in the
 * main process's isolated preview window (ADR 0004), or save it. Failures
 * throw a `BottoServiceError`, as service calls do.
 */
import type { DownloadedFile } from "../../../contract/model.ts";
import { unwrap } from "../../../contract/transport.ts";

export async function previewFile(title: string, file: DownloadedFile): Promise<void> {
  unwrap(await window.botto.openPreview({ title, file }));
}

/** Asks where to save the file. False when the person cancels. */
export async function saveFile(file: DownloadedFile): Promise<boolean> {
  return unwrap(await window.botto.saveFile(file)).saved;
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
