import type { App, BrowserWindow, IpcMain, WebContents } from "electron";

import { ipcChannels, type LeaveReason } from "../contract/bridge.ts";
import { quitTrace } from "./quitTrace.ts";

const initialQuitAnswerMs = 2_000;

export interface LeaveGuardHost {
  readonly app: App;
  readonly ipcMain: IpcMain;
  readonly windows: () => readonly BrowserWindow[];
  /** Only the app's own pages are asked; previews and anything else close freely. */
  readonly isAppURL: (url: string) => boolean;
}

/**
 * Asks Botto's windows before the app quits or one of them closes, so prose
 * that hasn't saved yet is saved first, or the person decides (BottoMac's
 * `applicationShouldTerminate`). A window answers through the preload's
 * `onLeaveRequest`; one that has crashed or gone never holds anything up.
 *
 * Install it before the first window opens. It runs in `before-quit`, ahead of
 * `will-quit`, so the engine stop and a staged update's install-on-quit (W15)
 * happen only once every window has agreed. SIGTERM skips it, as in BottoMac.
 */
export function guardLeaving(host: LeaveGuardHost): void {
  const { app, ipcMain, isAppURL } = host;
  let nextID = 1;
  const waiting = new Map<number, { readonly contents: WebContents; readonly answer: (go: boolean) => void }>();
  ipcMain.on(ipcChannels.leaveAnswer, (event, id: unknown, go: unknown) => {
    const entry = typeof id === "number" ? waiting.get(id) : undefined;
    if (entry?.contents === event.sender) entry.answer(go === true);
  });
  if (quitTrace) {
    ipcMain.on(ipcChannels.leaveReceived, (event, id: unknown) => {
      if (typeof id === "number" && waiting.get(id)?.contents === event.sender) {
        quitTrace?.("renderer.received", { id, window: event.sender.id });
      }
    });
  }
  // Pages whose preload is listening. A page that's replaced (a reload, a load
  // that failed) isn't, until its new preload says so.
  const ready = new WeakSet<WebContents>();
  const awaitingFirstDocument = new WeakSet<WebContents>();
  ipcMain.on(ipcChannels.leaveReady, (event) => ready.add(event.sender));

  const asks = (window: BrowserWindow): boolean => {
    if (window.isDestroyed()) return false;
    const contents = window.webContents;
    return !contents.isDestroyed() && !contents.isCrashed() && ready.has(contents) && isAppURL(contents.getURL());
  };

  const ask = (window: BrowserWindow, reason: LeaveReason): Promise<boolean> => {
    if (!asks(window)) return Promise.resolve(true);
    const contents = window.webContents;
    // getURL() can already show the app's entry URL while did-navigate for the
    // first document is still queued. Its commit does not abandon this quit.
    let initialQuitURL = reason === "quit" && awaitingFirstDocument.has(contents) ? contents.getURL() : undefined;
    return new Promise((resolve) => {
      const id = nextID++;
      // Nothing is left to save in a page that's gone.
      const gone = () => answer(true, "gone");
      // A page replaced mid-question (a reload, say) drops it: stay open, and ask the new page next time.
      const replaced = (_event: unknown, url: string) => {
        if (initialQuitURL !== undefined && url === initialQuitURL) {
          initialQuitURL = undefined;
          return;
        }
        answer(false, "navigation");
      };
      const failed = (_event: unknown, code: number, _description: string, _url: string, isMainFrame: boolean) => {
        if (replacesPage(code, isMainFrame)) answer(false, "load-failed");
      };
      const answer = (go: boolean, source = "renderer") => {
        if (!waiting.delete(id)) return;
        quitTrace?.("leave.resolved", { id, go, source });
        clearTimeout(deadline);
        contents.removeListener("render-process-gone", gone);
        contents.removeListener("destroyed", gone);
        contents.removeListener("did-navigate", replaced);
        contents.removeListener("did-fail-load", failed);
        resolve(go);
      };
      // The initial page may never receive the question. No document was
      // available for editing when this startup quit was requested.
      const deadline = initialQuitURL === undefined ? undefined : setTimeout(() => answer(true, "startup-deadline"), initialQuitAnswerMs);
      waiting.set(id, { contents, answer });
      contents.once("render-process-gone", gone);
      contents.once("destroyed", gone);
      contents.on("did-navigate", replaced);
      contents.on("did-fail-load", failed);
      quitTrace?.("leave.request", { id, reason, window: contents.id, loading: contents.isLoading() });
      contents.send(ipcChannels.leaveRequest, id, reason, Boolean(quitTrace));
    });
  };

  let quitAgreed = false;
  let askingToQuit = false;
  app.on("before-quit", (event) => {
    quitTrace?.("electron.before-quit", { quitAgreed, askingToQuit });
    if (quitAgreed) return;
    event.preventDefault();
    // A second Quit while the windows are still answering waits for that answer.
    if (askingToQuit) return;
    askingToQuit = true;
    void Promise.all(host.windows().map((window) => ask(window, "quit"))).then((answers) => {
      askingToQuit = false;
      quitTrace?.("quit.answers", { answers });
      if (!answers.every(Boolean)) return;
      quitAgreed = true;
      app.quit();
    });
  });

  const closeAgreed = new WeakSet<BrowserWindow>();
  const askingToClose = new WeakSet<BrowserWindow>();
  app.on("browser-window-created", (_event, window) => {
    const contents = window.webContents;
    if (contents.getURL() === "") awaitingFirstDocument.add(contents);
    // Only a navigation that replaces the page counts: one the app refuses (security.ts) leaves this page,
    // and its listening preload, in place. A hash change is `did-navigate-in-page`, and changes nothing.
    contents.on("did-navigate", () => {
      awaitingFirstDocument.delete(contents);
      ready.delete(contents);
    });
    window.webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (replacesPage(code, isMainFrame)) ready.delete(window.webContents);
    });
    window.on("close", (event) => {
      if (quitAgreed || closeAgreed.has(window) || !asks(window)) return;
      event.preventDefault();
      if (askingToClose.has(window)) return;
      askingToClose.add(window);
      void ask(window, "close").then((go) => {
        askingToClose.delete(window);
        if (!go || window.isDestroyed()) return;
        closeAgreed.add(window);
        window.close();
      });
    });
  });
}

/** A main-frame load that failed for real. An aborted one (-3, ERR_ABORTED) leaves the page in place. */
function replacesPage(code: number, isMainFrame: boolean): boolean {
  return isMainFrame && code !== -3;
}
