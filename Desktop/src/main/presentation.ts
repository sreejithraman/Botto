import type { App, BrowserWindow } from "electron";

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
 * launch needs its own settings folder: sharing the person's would share their
 * single-instance lock, so it would bring their Botto forward, or a later
 * normal launch would end up in this unseen one.
 */
export function backgroundLaunchProblem(env: NodeJS.ProcessEnv): string | undefined {
  if (env[backgroundVariable] !== "1" || env["BOTTO_DESKTOP_USER_DATA"]) return undefined;
  return `A background launch (${backgroundVariable}=1) needs its own settings folder: set BOTTO_DESKTOP_USER_DATA.`;
}

/** How Botto's windows and Botto itself come forward. */
export interface Presentation {
  /** Whether this is a background launch. */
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
  app: Pick<App, "focus" | "setActivationPolicy">,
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
