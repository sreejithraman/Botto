import type { WebContents } from "electron";

type Loads = Pick<WebContents, "on">;
type Contents = Pick<WebContents, "isLoading" | "once">;

/** Whether each followed page's document finished loading, and so runs Botto's renderer. */
const finished = new WeakMap<object, { done: boolean }>();

/**
 * Follows a page's loads from before its first, so `afterLoading` knows whether the document it shows finished
 * loading. A new document isn't, until it finishes; nor is one whose renderer crashed, until a new one does.
 * A hash change is `did-navigate-in-page`, and changes nothing.
 */
export function followLoading(contents: Loads): void {
  const load = { done: false };
  finished.set(contents, load);
  contents.on("did-navigate", () => (load.done = false));
  contents.on("render-process-gone", () => (load.done = false));
  contents.on("did-finish-load", () => (load.done = true));
}

/**
 * Runs `heard` once the page in `contents` can hear it: now, or once it stops loading a document that finished
 * loading. Chromium says a page finished loading (`did-finish-load`) a moment before it stops loading
 * (`did-stop-loading`), and `isLoading()` stays true in between, so waiting for `did-finish-load` there would
 * wait forever. A renderer that crashes mid-load also stops loading, without finishing, so that waits for the
 * next load to finish.
 */
export function afterLoading(contents: Contents, heard: () => void): void {
  const load = finished.get(contents);
  const ready = () => !contents.isLoading() && (load?.done ?? true);
  const check = () => {
    if (ready()) heard();
    else contents.once("did-stop-loading", check);
  };
  check();
}
