import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { describe, expect, it } from "vitest";

import { afterLoading, followLoading } from "./afterLoading.ts";

/** A page's loads as Electron reports them, followed from before its first. */
function page() {
  const contents = Object.assign(new EventEmitter(), {
    loading: false,
    isLoading: () => contents.loading,
    /** A new document: Chromium says it finished loading a moment before it stops loading. */
    start: () => {
      contents.loading = true;
      contents.emit("did-start-loading");
      contents.emit("did-navigate");
    },
    finish: () => contents.emit("did-finish-load"),
    stop: () => {
      contents.loading = false;
      contents.emit("did-stop-loading");
    },
    load: () => {
      contents.start();
      contents.finish();
      contents.stop();
    },
    /** A hash change: loading starts and stops, with no new document. */
    hash: () => {
      contents.loading = true;
      contents.emit("did-start-loading");
      contents.emit("did-navigate-in-page");
      contents.stop();
    },
    /** The renderer crashes mid-load: loading stops, without finishing, before the crash is reported. */
    crash: () => {
      contents.stop();
      contents.emit("render-process-gone");
    },
  });
  followLoading(contents as unknown as Pick<WebContents, "on">);
  return { contents, followed: contents as unknown as Pick<WebContents, "isLoading" | "once"> };
}

describe("afterLoading", () => {
  it("runs at once for a page that has loaded", () => {
    const { contents, followed } = page();
    contents.load();
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    expect(heard).toBe(1);
  });

  it("waits for a page still loading to stop", () => {
    const { contents, followed } = page();
    contents.start();
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    contents.finish();
    expect(heard).toBe(0);
    contents.stop();
    expect(heard).toBe(1);
  });

  it("isn't lost when asked after the page finished loading but before it stopped", () => {
    const { contents, followed } = page();
    contents.start();
    contents.finish();
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    contents.stop();
    expect(heard).toBe(1);
  });

  it("waits for a page that hasn't begun loading", () => {
    const { contents, followed } = page();
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    expect(heard).toBe(0);
    contents.load();
    expect(heard).toBe(1);
  });

  it("goes to the page as a hash change stops", () => {
    const { contents, followed } = page();
    contents.load();
    contents.loading = true;
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    contents.hash();
    expect(heard).toBe(1);
  });

  it("waits past a renderer that crashed mid-load for the next load to finish, once", () => {
    const { contents, followed } = page();
    contents.load();
    contents.start();
    let heard = 0;
    afterLoading(followed, () => (heard += 1));
    contents.crash();
    expect(heard).toBe(0);
    contents.load();
    expect(heard).toBe(1);
    contents.load();
    expect(heard).toBe(1);
  });
});
