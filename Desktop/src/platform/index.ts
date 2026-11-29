import type { BrowserWindowConstructorOptions, MenuItemConstructorOptions } from "electron";

import type { DesktopOS } from "../contract/bridge.ts";
import { darwinPlatform } from "./darwin.ts";
import { otherPlatform } from "./other.ts";

/**
 * Everything that differs between operating systems. No code outside this
 * folder may branch on the platform, so Windows and Linux builds only add a
 * file here.
 */
export interface DesktopPlatform {
  readonly os: DesktopOS;
  /** Whether closing the last window quits the app. */
  readonly quitsWithLastWindow: boolean;
  /** Extra options for the main window, such as title bar style. */
  readonly windowOptions: BrowserWindowConstructorOptions;
  applicationMenu(appName: string): MenuItemConstructorOptions[];
  /** Opens the system terminal app. */
  openTerminal(): Promise<void>;
  /** Marks a file Botto wrote as downloaded, so the system and the apps that open it treat it as untrusted. */
  markDownloaded(path: string): Promise<void>;
}

export function currentPlatform(os: NodeJS.Platform = process.platform): DesktopPlatform {
  return os === "darwin" ? darwinPlatform : otherPlatform(os === "win32" ? "win32" : "linux");
}
