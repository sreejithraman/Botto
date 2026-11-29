import type { DesktopOS } from "../contract/bridge.ts";
import type { DesktopPlatform } from "./index.ts";

/** Windows and Linux: closing the last window quits. Not shipped yet. */
export function otherPlatform(os: Exclude<DesktopOS, "darwin">): DesktopPlatform {
  return {
    os,
    quitsWithLastWindow: true,
    windowOptions: { autoHideMenuBar: true },
    applicationMenu: () => [{ role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }],
    markDownloaded: async () => {},
    openTerminal: async () => {
      throw new Error("Opening a terminal isn't supported on this system yet.");
    },
  };
}
