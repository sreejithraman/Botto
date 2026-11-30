import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type OpenDialogOptions, shell } from "electron";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { ipcChannels, menuAnchorIn, opensWithDefaultApp, type PreviewRequest, type ServiceResult } from "../contract/bridge.ts";
import type { DownloadedFile } from "../contract/model.ts";
import { type BottoService, BottoServiceError } from "../contract/service.ts";
import { dispatchServiceCall, toErrorInfo } from "../contract/transport.ts";
import type { DesktopPlatform } from "../platform/index.ts";
import { findLocalFile } from "./localFiles.ts";
import type { PreviewHost } from "./preview.ts";
import { type FileCopies, safeFileName } from "./share.ts";

export interface BridgeHost {
  readonly service: BottoService;
  readonly preview: PreviewHost;
  readonly platform: DesktopPlatform;
  readonly copies: FileCopies;
  /** Whether a URL belongs to the app's own renderer. Calls from anywhere else are refused. */
  readonly isAppURL: (url: string) => boolean;
}

const externalProtocols = new Set(["https:", "http:", "mailto:"]);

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
    const options = { defaultPath: join(app.getPath("downloads"), safeFileName(file.name)) };
    const choice = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
    if (choice.canceled || !choice.filePath) return { saved: false };
    await writeFile(choice.filePath, file.data);
    await host.platform.markDownloaded(choice.filePath);
    return { saved: true };
  });
  handle(ipcChannels.shareFile, async (event, raw, at) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw invalid("Share from Botto’s window.");
    await host.copies.share(window, checkFile(raw), menuAnchorIn(at));
  });
  // Both find the file from the service again; the renderer never sends a path (localFiles.ts).
  handle(ipcChannels.showInFolder, async (_event, raw) => {
    shell.showItemInFolder((await findLocalFile(host.service, raw)).path);
  });
  handle(ipcChannels.openWithDefaultApp, async (_event, raw) => {
    const found = await findLocalFile(host.service, raw);
    // The real file decides, after every link: a document, never a program, script or shortcut.
    if (found.kind !== "file" || !opensWithDefaultApp(found.path)) {
      throw invalid("Botto opens documents, pictures and media this way. Save it to open it another way.");
    }
    const failure = await shell.openPath(found.path);
    if (failure) throw new BottoServiceError({ code: "failed", message: failure });
  });
  handle(ipcChannels.openTerminal, () => host.platform.openTerminal());
  handle(ipcChannels.chooseExecutable, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    // t3 often lives in a hidden folder or inside an app bundle.
    const options: OpenDialogOptions = {
      title: "Choose the t3 executable",
      buttonLabel: "Choose",
      properties: ["openFile", "showHiddenFiles", "treatPackageAsDirectory"],
    };
    const choice = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return choice.canceled ? null : (choice.filePaths[0] ?? null);
  });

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
