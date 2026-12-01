import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { describe, expect, it } from "vitest";

import { afterLoading } from "./afterLoading.ts";

/** A page's loading as Chromium reports it: finished loading, then a moment later, stopped. */
function page() {
  const contents = Object.assign(new EventEmitter(), {
    loading: true,
    isLoading: () => contents.loading,
    finish: () => contents.emit("did-finish-load"),
    stop: () => {
      contents.loading = false;
      contents.emit("did-stop-loading");
    },
  });
  return { contents, held: contents as unknown as Pick<WebContents, "isLoading" | "once"> };
}

describe("afterLoading", () => {
  it("runs at once for a page that has loaded", () => {
    const { contents, held } = page();
    contents.stop();
    let heard = 0;
    afterLoading(held, () => (heard += 1));
    expect(heard).toBe(1);
  });

  it("waits for a page still loading to stop", () => {
    const { contents, held } = page();
    let heard = 0;
    afterLoading(held, () => (heard += 1));
    contents.finish();
    expect(heard).toBe(0);
    contents.stop();
    expect(heard).toBe(1);
  });

  it("isn't lost when asked after the page finished loading but before it stopped", () => {
    const { contents, held } = page();
    contents.finish();
    let heard = 0;
    afterLoading(held, () => (heard += 1));
    contents.stop();
    expect(heard).toBe(1);
  });
});
