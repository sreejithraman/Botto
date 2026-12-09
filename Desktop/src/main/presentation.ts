import type { App, BrowserWindow } from "electron";
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

import type { BackgroundWindow, DesktopPlatform } from "../platform/index.ts";

/**
 * Set to `1` for test runs and agents' proof launches, so they never take over
 * the computer they run on. Where the platform supports it (macOS), Botto then
 * never becomes the active app and its windows draw unseen; elsewhere it
 * changes nothing.
 */
export const backgroundVariable = "BOTTO_DESKTOP_BACKGROUND";

export type PresentedWindow = Pick<BrowserWindow, "show" | "focus" | "isMinimized" | "restore" | "isVisible"> & BackgroundWindow;

/**
 * Why this launch can't start in the background, if it can't. A background
 * launch needs its own settings folder, an absolute path that isn't the
 * person's (`personal()`, read only for a background launch): sharing theirs
 * would share their single-instance lock, so it would bring their Botto
 * forward, or a later normal launch would end up in this unseen one.
 */
export function backgroundLaunchProblem(env: NodeJS.ProcessEnv, personal: () => string): string | undefined {
  if (env[backgroundVariable] !== "1") return undefined;
  const folder = env["BOTTO_DESKTOP_USER_DATA"];
  const theirs = personal();
  if (folder && isAbsolute(folder) && !hasDotSegments(folder) && differentFolders(folder, theirs)) return undefined;
  return `A background launch (${backgroundVariable}=1) needs its own settings folder: set BOTTO_DESKTOP_USER_DATA to an absolute path other than ${theirs}.`;
}

/** Whether a path steps through `.` or `..`, which the file system resolves after links and `resolve()` before them. */
function hasDotSegments(path: string): boolean {
  return path.split(/[\\/]/u).some((segment) => segment === "." || segment === "..");
}

/** Whether two folders are surely different. One that can't be read (`realpath` fails) counts as the same. */
function differentFolders(a: string, b: string): boolean {
  try {
    return folderIdentity(a) !== folderIdentity(b);
  } catch {
    return false;
  }
}

/**
 * One name for a folder however it's spelled: links followed as far as the
 * folder exists, and case folded, as macOS's file system ignores case. Two
 * folders differing only in case count as one, even where case matters.
 */
export function folderIdentity(path: string): string {
  let head = resolve(path);
  const rest: string[] = [];
  while (!existsSync(head) && dirname(head) !== head) {
    rest.unshift(basename(head));
    head = dirname(head);
  }
  return join(realpathSync.native(head), ...rest).toLowerCase();
}

/** What presenting needs of Electron's `app`. */
export interface PresentedApp extends Pick<App, "focus" | "setActivationPolicy"> {
  on(event: "did-become-active", listener: () => void): unknown;
}

/** How Botto's windows and Botto itself come forward. */
export interface Presentation {
  /** Whether this is a background launch: Botto then also keeps out of the menu bar. */
  readonly background: boolean;
  /** Shows a new window once it can draw. */
  show(window: PresentedWindow): void;
  /** Brings a window back to the person: restored and focused. */
  bringForward(window: PresentedWindow): void;
  /** Brings Botto in front of other apps, as the menu bar item does. */
  bringAppForward(): void;
}

/**
 * Normally a window takes focus as it shows. A background launch shows every
 * window without activating Botto, and never steals focus afterwards. Call it
 * once the app is ready, before the first window.
 */
export function windowPresentation(
  env: NodeJS.ProcessEnv,
  platform: Pick<DesktopPlatform, "background">,
  app: PresentedApp,
): Presentation {
  const background = env[backgroundVariable] === "1" ? platform.background : undefined;
  if (!background) {
    return {
      background: false,
      show: (window) => window.show(),
      bringForward: (window) => {
        if (window.isMinimized()) window.restore();
        window.focus();
      },
      bringAppForward: () => app.focus({ steal: true }),
    };
  }
  background.start(app);
  // Nothing should ever activate Botto now; say so if something does. Tests read the count.
  let activations = 0;
  app.on("did-become-active", () => {
    activations += 1;
    console.warn("Botto became the active app during a background launch.");
  });
  (globalThis as { bottoActivations?: () => number }).bottoActivations = () => activations;
  return {
    background: true,
    show: (window) => background.show(window),
    bringForward: (window) => {
      if (window.isMinimized()) window.restore();
      if (!window.isVisible()) background.show(window);
    },
    bringAppForward: () => {},
  };
}
