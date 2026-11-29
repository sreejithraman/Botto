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
  /** Asks where to save a file and saves it. False when the person cancels. */
  saveFile(file: DownloadedFile): Promise<ServiceResult<{ readonly saved: boolean }>>;
  /**
   * Opens a document, image or media file in its default app, from a private
   * temporary copy. Refuses kinds that could run code or load the web.
   */
  openFile(file: DownloadedFile): Promise<ServiceResult<void>>;
  /** Opens the system terminal, for provider sign-in commands. */
  openTerminal(): Promise<ServiceResult<void>>;
}

/** IPC channel names shared by main and preload. */
export const ipcChannels = {
  call: "botto:service-call",
  event: "botto:service-event",
  openPreview: "botto:open-preview",
  openExternal: "botto:open-external",
  saveFile: "botto:save-file",
  openFile: "botto:open-file",
  openTerminal: "botto:open-terminal",
} as const;
