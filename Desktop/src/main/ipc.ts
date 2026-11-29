import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, shell } from "electron";
import { mkdtemp, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import { ipcChannels, type PreviewRequest, type ServiceResult } from "../contract/bridge.ts";
import type { DownloadedFile } from "../contract/model.ts";
import { type BottoService, BottoServiceError } from "../contract/service.ts";
import { dispatchServiceCall, toErrorInfo } from "../contract/transport.ts";
import type { DesktopPlatform } from "../platform/index.ts";
import type { PreviewHost } from "./preview.ts";

export interface BridgeHost {
  readonly service: BottoService;
  readonly preview: PreviewHost;
  readonly platform: DesktopPlatform;
  /** Whether a URL belongs to the app's own renderer. Calls from anywhere else are refused. */
  readonly isAppURL: (url: string) => boolean;
}

const externalProtocols = new Set(["https:", "http:", "mailto:"]);

/**
 * Kinds a bot file may open in its default app: documents, images and media.
 * None is a web page, script, app, archive or installer, though a document's
 * own app may still follow links inside it; that app sees the file marked as
 * downloaded. HTML and SVG render only in the isolated preview (ADR 0004).
 */
const openableExtensions = new Set([
  ".pdf", ".txt", ".md", ".csv", ".tsv", ".json", ".rtf", ".log",
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".tiff", ".bmp",
  ".mp3", ".m4a", ".wav", ".aac", ".flac", ".mp4", ".mov", ".m4v",
  ".docx", ".xlsx", ".pptx", ".pages", ".numbers", ".key", ".odt", ".ods", ".odp",
]);

/** Exposes the service and host actions to trusted renderers, and forwards live events. */
export function exposeBridge(host: BridgeHost): () => void {
  const refuse = { ok: false, error: { code: "invalid", message: "Refused." } } as const;
  const trusted = (event: IpcMainInvokeEvent) => {
    // Only the app's own top-level page; never a subframe or a page that navigated elsewhere.
    const frame = event.senderFrame;
    return frame !== null && frame.parent === null && host.isAppURL(frame.url);
  };
  const handle = <T>(channel: string, action: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<T>) =>
    ipcMain.handle(channel, async (event, ...args): Promise<ServiceResult<T>> => {
      if (!trusted(event)) return refuse;
      try {
        return { ok: true, value: await action(event, ...args) };
      } catch (error) {
        return { ok: false, error: toErrorInfo(error) };
      }
    });

  ipcMain.handle(ipcChannels.call, (event, method: unknown, args: unknown) =>
    trusted(event) ? dispatchServiceCall(host.service, method, args) : refuse,
  );
  handle(ipcChannels.openPreview, (_event, request) => host.preview.open(checkPreview(request)));
  handle(ipcChannels.openExternal, async (_event, raw) => {
    const url = typeof raw === "string" ? URL.parse(raw) : null;
    if (!url || !externalProtocols.has(url.protocol)) throw invalid("Only web and mail links open.");
    await shell.openExternal(url.toString());
  });
  handle(ipcChannels.saveFile, async (event, raw) => {
    const file = checkFile(raw);
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = { defaultPath: join(app.getPath("downloads"), safeName(file.name)) };
    const choice = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
    if (choice.canceled || !choice.filePath) return { saved: false };
    await writeFile(choice.filePath, file.data);
    await host.platform.markDownloaded(choice.filePath);
    return { saved: true };
  });
  handle(ipcChannels.openFile, async (_event, raw) => {
    const file = checkFile(raw);
    const name = safeName(file.name);
    if (!openableExtensions.has(extname(name).toLowerCase())) {
      throw invalid(`Botto doesn't open ${name} outside the app. Save it instead.`);
    }
    const folder = await mkdtemp(join(app.getPath("temp"), "botto-open-"));
    const path = join(folder, name);
    await writeFile(path, file.data, { mode: 0o600 });
    await host.platform.markDownloaded(path);
    const failure = await shell.openPath(path);
    if (failure) throw new Error(failure);
  });
  handle(ipcChannels.openTerminal, () => host.platform.openTerminal());

  const unsubscribe = host.service.subscribe((event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      const contents = window.webContents;
      if (!contents.isDestroyed() && host.isAppURL(contents.getURL())) contents.send(ipcChannels.event, event);
    }
  });
  return () => {
    unsubscribe();
    for (const channel of Object.values(ipcChannels)) ipcMain.removeHandler(channel);
  };
}

function invalid(message: string): BottoServiceError {
  return new BottoServiceError({ code: "invalid", message });
}

function safeName(name: string): string {
  const base = basename(name).replace(/^\.+/, "").trim();
  return base || "file";
}

function checkFile(value: unknown): DownloadedFile {
  const file = value as Partial<DownloadedFile> | null;
  if (
    typeof file?.name !== "string" ||
    typeof file.mimeType !== "string" ||
    !(file.data instanceof Uint8Array)
  ) {
    throw invalid("That isn't a file.");
  }
  return { name: file.name, mimeType: file.mimeType, data: file.data };
}

function checkPreview(value: unknown): PreviewRequest {
  const request = value as Partial<PreviewRequest> | null;
  if (typeof request?.title !== "string") throw invalid("A preview needs a title.");
  return { title: request.title, file: checkFile(request.file) };
}
