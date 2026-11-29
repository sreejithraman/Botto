import type { DesktopOS } from "../contract/bridge.ts";
import type { DesktopPlatform } from "./index.ts";

/** Windows and Linux: closing the last window quits. Not shipped yet. */
export function otherPlatform(os: Exclude<DesktopOS, "darwin">): DesktopPlatform {
  return {
    os,
    quitsWithLastWindow: true,
    windowOptions: { autoHideMenuBar: true },
    applicationMenu: () => [{ role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }],
    hasSecretStore: () => true,
    markDownloaded: async () => {},
    openTerminal: async () => {
      throw new Error("Opening a terminal isn't supported on this system yet.");
    },
    engine: {
      // No bundled engine yet; the executable override or PATH supplies t3.
      runsBundledEngine: false,
      searchDirectories: os === "win32" ? [] : ["/usr/local/bin", "/usr/bin", "/bin"],
      isLANInterface: () => true,
    },
  };
}
