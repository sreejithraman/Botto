import type { WebContents } from "electron";

/**
 * Runs `heard` once the page in `contents` can hear it: now, or when it stops loading. Chromium says a page
 * finished loading (`did-finish-load`) a moment before it stops loading (`did-stop-loading`), and `isLoading()`
 * stays true in between, so something asked in that moment and held for `did-finish-load` would wait forever.
 */
export function afterLoading(contents: Pick<WebContents, "isLoading" | "once">, heard: () => void): void {
  if (contents.isLoading()) contents.once("did-stop-loading", heard);
  else heard();
}
