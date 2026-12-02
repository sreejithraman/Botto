import { EventEmitter } from "node:events";
import type { App, BrowserWindow, IpcMain } from "electron";
import { describe, expect, it, vi } from "vitest";

import { ipcChannels } from "../contract/bridge.ts";
import { guardLeaving } from "./leaveGuard.ts";

/** Just enough of Electron's app, ipcMain and windows to run the guard. */
function world() {
  const app = Object.assign(new EventEmitter(), {
    quits: 0,
    quit() {
      const event = { defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
      app.emit("before-quit", event);
      if (!event.defaultPrevented) {
        app.quits += 1;
        app.emit("will-quit");
        app.emit("quit", {}, 0);
      }
    },
  });
  const ipcMain = new EventEmitter();
  const windows: EventEmitter[] = [];
  function makeWindow(url = "botto-app://app/index.html", options: { readonly ready?: boolean } = {}) {
    const contents = Object.assign(new EventEmitter(), {
      url,
      asked: [] as { id: number; reason: string }[],
      crashed: false,
      send: (channel: string, id: number, reason: string) => {
        if (channel === ipcChannels.leaveRequest) contents.asked.push({ id, reason });
      },
      isDestroyed: () => false,
      isCrashed: () => contents.crashed,
      getURL: () => contents.url,
    });
    const window = Object.assign(new EventEmitter(), {
      webContents: contents,
      destroyed: false,
      closes: 0,
      isDestroyed: () => window.destroyed,
      close() {
        const event = { defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
        window.emit("close", event);
        if (!event.defaultPrevented) window.closes += 1;
      },
      /** The page answers the last question it was asked. */
      answer(go: boolean) {
        const last = contents.asked.at(-1);
        if (last) ipcMain.emit(ipcChannels.leaveAnswer, { sender: contents }, last.id, go);
      },
    });
    windows.push(window);
    app.emit("browser-window-created", {}, window);
    // The page's preload reports it can answer, as it does once it loads.
    if (options.ready ?? true) ipcMain.emit(ipcChannels.leaveReady, { sender: contents });
    return window;
  }
  guardLeaving({
    app: app as unknown as App,
    ipcMain: ipcMain as unknown as IpcMain,
    windows: () => windows as unknown as BrowserWindow[],
    isAppURL: (url) => url.startsWith("botto-app://"),
  });
  return { app, ipcMain, makeWindow };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const entryURL = "botto-app://app/index.html";

describe("guardLeaving", () => {
  it("holds Quit until every Botto window agrees, then quits once", async () => {
    const { app, makeWindow } = world();
    const window = makeWindow();
    app.quit();
    expect(app.quits).toBe(0);
    expect(window.webContents.asked).toEqual([{ id: 1, reason: "quit" }]);
    // A second Quit while the window is answering asks nothing new.
    app.quit();
    expect(window.webContents.asked).toHaveLength(1);
    window.answer(true);
    await settle();
    expect(app.quits).toBe(1);
    // Windows closing during that quit aren't asked again.
    window.close();
    expect(window.closes).toBe(1);
    expect(window.webContents.asked).toHaveLength(1);
  });

  it("stays open when a window says no, and asks again on the next Quit", async () => {
    const { app, makeWindow } = world();
    const window = makeWindow();
    const deadline = vi.fn();
    app.once("will-quit", () => app.once("quit", deadline));
    app.quit();
    expect(deadline).not.toHaveBeenCalled();
    window.answer(false);
    await settle();
    expect(app.quits).toBe(0);
    expect(deadline).not.toHaveBeenCalled();
    app.quit();
    expect(window.webContents.asked).toHaveLength(2);
    window.answer(true);
    await settle();
    expect(deadline).toHaveBeenCalledOnce();
  });

  it("never waits on previews, crashed pages, or answers from another page", async () => {
    const { app, ipcMain, makeWindow } = world();
    const preview = makeWindow("botto-preview://file");
    const crashed = makeWindow();
    crashed.webContents.crashed = true;
    const window = makeWindow();
    app.quit();
    expect(preview.webContents.asked).toEqual([]);
    expect(crashed.webContents.asked).toEqual([]);
    // Another page can't answer for this one.
    ipcMain.emit(ipcChannels.leaveAnswer, { sender: preview.webContents }, window.webContents.asked[0]?.id, true);
    await settle();
    expect(app.quits).toBe(0);
    window.answer(true);
    await settle();
    expect(app.quits).toBe(1);
  });

  it("never waits on a page whose preload hasn't said it can answer", async () => {
    const { app, makeWindow } = world();
    const loading = makeWindow("botto-app://app/index.html", { ready: false });
    app.quit();
    await settle();
    expect(loading.webContents.asked).toEqual([]);
    expect(app.quits).toBe(1);
  });

  it("quits when the first document commits before the startup leave answer", async () => {
    const { app, ipcMain, makeWindow } = world();
    const window = makeWindow("");
    // Electron can already report the app URL before dispatching did-navigate.
    window.webContents.url = entryURL;
    app.quit();
    expect(window.webContents.asked).toEqual([{ id: 1, reason: "quit" }]);
    expect(app.quits).toBe(0);
    window.webContents.emit("did-navigate", {}, window.webContents.url);
    ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
    window.answer(true);
    await settle();
    expect(app.quits).toBe(1);
  });

  it("quits after two seconds if the startup leave request has no answer", async () => {
    vi.useFakeTimers();
    try {
      const { app, ipcMain, makeWindow } = world();
      const window = makeWindow("");
      window.webContents.url = entryURL;
      app.quit();
      expect(window.webContents.asked).toEqual([{ id: 1, reason: "quit" }]);
      window.webContents.emit("did-navigate", {}, window.webContents.url);
      ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
      await vi.advanceTimersByTimeAsync(1_999);
      expect(app.quits).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(app.quits).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the app open when the first document refuses before the startup deadline", async () => {
    vi.useFakeTimers();
    try {
      const { app, ipcMain, makeWindow } = world();
      const window = makeWindow("");
      window.webContents.url = entryURL;
      app.quit();
      window.webContents.emit("did-navigate", {}, window.webContents.url);
      ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
      window.answer(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(app.quits).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets an established document keep Quit waiting beyond the startup deadline", async () => {
    vi.useFakeTimers();
    try {
      const { app, ipcMain, makeWindow } = world();
      const window = makeWindow("");
      window.webContents.url = entryURL;
      window.webContents.emit("did-navigate", {}, window.webContents.url);
      ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
      app.quit();
      expect(window.webContents.asked).toEqual([{ id: 1, reason: "quit" }]);
      await vi.advanceTimersByTimeAsync(2_001);
      expect(app.quits).toBe(0);
      window.answer(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(app.quits).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["a different first document", ["botto-app://app/other.html"]],
    ["a second commit to the same URL", [entryURL, entryURL]],
  ] as const)("cancels the pending startup Quit on %s", async (_scenario, urls) => {
    const { app, ipcMain, makeWindow } = world();
    const window = makeWindow("");
    window.webContents.url = entryURL;
    app.quit();
    expect(window.webContents.asked).toEqual([{ id: 1, reason: "quit" }]);
    for (const url of urls) {
      window.webContents.url = url;
      window.webContents.emit("did-navigate", {}, url);
      ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
    }
    window.answer(true);
    await settle();
    expect(app.quits).toBe(0);
  });

  it("keeps the first commit's cancellation for a window close", async () => {
    const { ipcMain, makeWindow } = world();
    const window = makeWindow("");
    window.webContents.url = entryURL;
    window.close();
    expect(window.webContents.asked).toEqual([{ id: 1, reason: "close" }]);
    window.webContents.emit("did-navigate", {}, window.webContents.url);
    ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
    window.answer(true);
    await settle();
    expect(window.closes).toBe(0);
  });

  it("stays open when the page is replaced mid-question, then asks the new page", async () => {
    const { app, ipcMain, makeWindow } = world();
    const window = makeWindow();
    app.quit();
    expect(window.webContents.asked).toHaveLength(1);
    // A hash change, a refused navigation or an aborted load leaves the page, so the question stands.
    window.webContents.emit("did-navigate-in-page");
    window.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    window.webContents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "file:///x", true);
    await settle();
    expect(app.quits).toBe(0);
    // Still the same question: another Quit waits on it rather than asking again.
    app.quit();
    expect(window.webContents.asked).toHaveLength(1);
    window.webContents.emit("did-navigate", {}, "botto-app://app/index.html");
    await settle();
    expect(app.quits).toBe(0);
    // While the new page loads, a quit doesn't wait on it; once it's listening, it's asked.
    ipcMain.emit(ipcChannels.leaveReady, { sender: window.webContents });
    app.quit();
    expect(window.webContents.asked).toHaveLength(2);
    window.answer(true);
    await settle();
    expect(app.quits).toBe(1);
  });

  it("keeps asking a page whose navigation was refused", async () => {
    const { app, makeWindow } = world();
    const window = makeWindow();
    window.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    app.quit();
    expect(window.webContents.asked).toHaveLength(1);
  });

  it("stops waiting on a page whose reload failed", async () => {
    const { app, makeWindow } = world();
    const window = makeWindow();
    app.quit();
    window.webContents.emit("did-fail-load", {}, -6, "ERR_FILE_NOT_FOUND", "botto-app://app/index.html", true);
    await settle();
    expect(app.quits).toBe(0);
    app.quit();
    await settle();
    expect(app.quits).toBe(1);
  });

  it("goes on when the page asked is gone", async () => {
    const { app, makeWindow } = world();
    const window = makeWindow();
    app.quit();
    window.webContents.emit("render-process-gone");
    await settle();
    expect(app.quits).toBe(1);
  });

  it("asks before one window closes, and closes it on yes", async () => {
    const { makeWindow } = world();
    const window = makeWindow();
    const preview = makeWindow("botto-preview://file");
    preview.close();
    expect(preview.closes).toBe(1);
    window.close();
    expect(window.closes).toBe(0);
    expect(window.webContents.asked).toEqual([{ id: 1, reason: "close" }]);
    window.answer(false);
    await settle();
    expect(window.closes).toBe(0);
    window.close();
    window.answer(true);
    await vi.waitFor(() => expect(window.closes).toBe(1));
  });
});
