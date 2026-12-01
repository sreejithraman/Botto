import type { DownloadedFile } from "./model.ts";
import type {
  BottoEvent,
  BottoService,
  BottoServiceErrorInfo,
  BottoServiceMethod,
} from "./service.ts";

/** A call's outcome as it crosses IPC. Errors travel as data so their code survives. */
export type ServiceResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: BottoServiceErrorInfo };

export type ServiceArgs<M extends BottoServiceMethod> = Parameters<BottoService[M]>;
export type ServiceValue<M extends BottoServiceMethod> = Awaited<ReturnType<BottoService[M]>>;

/**
 * Opens a file in a preview window that the main process owns. HTML and SVG
 * render isolated: no network, no preload and no host actions (ADR 0004).
 * The same action previews an Output, a reply's file reference, or a reply's
 * inline HTML fence (as a file the renderer builds from the fence).
 */
export interface PreviewRequest {
  readonly title: string;
  readonly file: DownloadedFile;
}

export type DesktopOS = "darwin" | "win32" | "linux";

/**
 * A file on this computer, named by what the service handed the renderer:
 * one of the bot's outputs by its `relativePath`, the bot's folder itself, or
 * the engine's data folder. Never a path. The main process finds each from the
 * service again: an output only inside the bot's folder, and the engine's data
 * folder only as the engine names it.
 */
export type LocalFile =
  | { readonly kind: "output"; readonly relativePath: string }
  | { readonly kind: "botFolder" }
  | { readonly kind: "engineData" };

/** Where to show a menu, in the window's content coordinates. */
export interface MenuAnchor {
  readonly x: number;
  readonly y: number;
}

/** Why the main process asks a window before going on: the app is quitting, or this window is closing. */
export type LeaveReason = "quit" | "close";

/**
 * The one API the preload script exposes to renderers, as `window.botto`.
 * The renderer has no Node and reaches the main process only through this.
 */
export interface BottoDesktopBridge {
  readonly os: DesktopOS;
  call<M extends BottoServiceMethod>(
    method: M,
    args: ServiceArgs<M>,
  ): Promise<ServiceResult<ServiceValue<M>>>;
  /** Live service events. Returns a function that stops delivery. */
  onEvent(listener: (event: BottoEvent) => void): () => void;
  openPreview(request: PreviewRequest): Promise<ServiceResult<void>>;
  /** Opens an http, https or mailto link in the default browser or mail app. */
  openExternal(url: string): Promise<ServiceResult<void>>;
  /**
   * Asks where to save a file and saves it, marked as downloaded. False when the
   * person cancels. A bot file leaves the app only this way, by Share, or by
   * Open with Default App: Botto opens a file in another app only when the
   * person asks for exactly that, and then only a document.
   */
  saveFile(file: DownloadedFile): Promise<ServiceResult<{ readonly saved: boolean }>>;
  /**
   * Offers the system's share menu for a copy of the file, at `at` or the
   * pointer. Rejects with `unavailable` where the system has no share menu.
   */
  shareFile(file: DownloadedFile, at?: MenuAnchor): Promise<ServiceResult<void>>;
  /** Shows the file, the bot's folder or the engine's data folder, selected in Finder. Nothing opens or runs. */
  showInFolder(file: LocalFile): Promise<ServiceResult<void>>;
  /**
   * Opens one of the bot's outputs in its default app, when the person asks for
   * exactly that. Only a listed document inside the bot's folder opens (see
   * `opensWithDefaultApp`); never a program, script or shortcut.
   */
  openWithDefaultApp(file: LocalFile): Promise<ServiceResult<void>>;
  /**
   * Asks the person to choose the t3 executable in the system's file chooser.
   * The path, or null when they cancel. Nothing is saved until the renderer
   * passes it to `setEngineExecutable`.
   */
  chooseExecutable(): Promise<ServiceResult<string | null>>;
  /** Opens the system terminal, for provider sign-in commands. */
  openTerminal(): Promise<ServiceResult<void>>;
  /**
   * Answers before the app quits or this window closes. The handler resolves
   * true to go on, after saving or asking the person; false keeps Botto open.
   * One handler at a time; a window without one never holds a quit.
   */
  onLeaveRequest(handler: (reason: LeaveReason) => Promise<boolean>): () => void;
  /**
   * The app menu's commands for the window, such as Pair a Phone. Only the
   * commands in `menuCommands` arrive. Returns a function that stops delivery.
   */
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
}

/** What the app menu can ask the window to do. The preload passes on nothing else. */
export const menuCommands = ["pair-phone", "settings", "new-space", "bot-page", "check-for-updates"] as const;
export type MenuCommand = (typeof menuCommands)[number];

export function isMenuCommand(value: unknown): value is MenuCommand {
  return typeof value === "string" && (menuCommands as readonly string[]).includes(value);
}

/**
 * The `LocalFile` in a value, rebuilt from its allowed fields only, or
 * undefined. A path string, an output outside `outputs/`, or extra fields such
 * as `path` never pass.
 */
export function localFileIn(value: unknown): LocalFile | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const file = value as { readonly kind?: unknown; readonly relativePath?: unknown };
  if (file.kind === "botFolder") return { kind: "botFolder" };
  if (file.kind === "engineData") return { kind: "engineData" };
  if (file.kind !== "output" || typeof file.relativePath !== "string") return undefined;
  const parts = file.relativePath.split("/");
  const inside =
    parts[0] === "outputs" &&
    parts.length > 1 &&
    parts.every((part) => part !== "" && part !== "." && part !== ".." && !part.includes("\\") && !part.includes("\0"));
  return inside ? { kind: "output", relativePath: file.relativePath } : undefined;
}

/**
 * Documents, pictures and media: what Open with Default App opens. Everything
 * else, such as scripts, code, web pages, programs and shortcuts, could act
 * when opened, so it stays with Preview and Save… (ADR 0004 treats the bot's
 * files as untrusted). An allowed list, so a kind nobody thought of stays shut.
 */
const documentExtensions = new Set([
  "pdf", "txt", "md", "markdown", "csv", "tsv", "rtf", "log",
  "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "tif", "tiff", "bmp",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "pages", "numbers", "key", "odt", "ods", "odp", "epub",
  "mp3", "m4a", "wav", "aac", "flac", "aif", "aiff", "mp4", "mov", "m4v",
]);

/** Whether Open with Default App opens a file of this name. */
export function opensWithDefaultApp(name: string): boolean {
  // The main process checks a real path, which uses \ on Windows.
  const leaf = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  const dot = leaf.lastIndexOf(".");
  return dot > 0 && documentExtensions.has(leaf.slice(dot + 1).toLowerCase());
}

/** A menu position: two finite numbers, or undefined. */
export function menuAnchorIn(value: unknown): MenuAnchor | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { x, y } = value as { readonly x?: unknown; readonly y?: unknown };
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)
    ? { x: Math.round(x), y: Math.round(y) }
    : undefined;
}

/** IPC channel names shared by main and preload. */
export const ipcChannels = {
  call: "botto:service-call",
  event: "botto:service-event",
  openPreview: "botto:open-preview",
  openExternal: "botto:open-external",
  saveFile: "botto:save-file",
  shareFile: "botto:share-file",
  showInFolder: "botto:show-in-folder",
  openWithDefaultApp: "botto:open-with-default-app",
  chooseExecutable: "botto:choose-executable",
  openTerminal: "botto:open-terminal",
  leaveReady: "botto:leave-ready",
  leaveRequest: "botto:leave-request",
  leaveAnswer: "botto:leave-answer",
  /** Main to renderer only: a `MenuCommand`. */
  menuCommand: "botto:menu-command",
} as const;
