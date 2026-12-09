import { BrowserWindow } from "electron";
import { join } from "node:path";

import type { DesktopPlatform } from "../platform/index.ts";
import { followLoading } from "./afterLoading.ts";
import type { Presentation } from "./presentation.ts";

/** The renderer's security settings. Changing any of these needs a security review. */
export const rendererWebPreferences = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  spellcheck: true,
} as const;

export function createMainWindow(platform: DesktopPlatform, presentation: Presentation, entryURL: string): BrowserWindow {
  const window = new BrowserWindow({
    title: "Botto",
    width: 1100,
    height: 720,
    minWidth: 720,
    minHeight: 480,
    show: false,
    ...platform.windowOptions,
    ...platform.mainWindowOptions,
    webPreferences: {
      ...rendererWebPreferences,
      preload: join(import.meta.dirname, "../preload/index.cjs"),
    },
  });
  window.once("ready-to-show", () => presentation.show(window));
  followLoading(window.webContents);
  void window.loadURL(entryURL);
  return window;
}
