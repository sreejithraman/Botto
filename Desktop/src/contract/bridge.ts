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
   * person cancels. This is the only way a bot file leaves the app: Botto never
   * opens one in another app itself, as BottoMac opens a file only once it is saved.
   */
  saveFile(file: DownloadedFile): Promise<ServiceResult<{ readonly saved: boolean }>>;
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
export const menuCommands = ["pair-phone", "settings"] as const;
export type MenuCommand = (typeof menuCommands)[number];

export function isMenuCommand(value: unknown): value is MenuCommand {
  return typeof value === "string" && (menuCommands as readonly string[]).includes(value);
}

/** IPC channel names shared by main and preload. */
export const ipcChannels = {
  call: "botto:service-call",
  event: "botto:service-event",
  openPreview: "botto:open-preview",
  openExternal: "botto:open-external",
  saveFile: "botto:save-file",
  chooseExecutable: "botto:choose-executable",
  openTerminal: "botto:open-terminal",
  leaveReady: "botto:leave-ready",
  leaveRequest: "botto:leave-request",
  leaveAnswer: "botto:leave-answer",
  /** Main to renderer only: a `MenuCommand`. */
  menuCommand: "botto:menu-command",
} as const;
