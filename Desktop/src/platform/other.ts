import type { DesktopOS } from "../contract/bridge.ts";
import type { DesktopPlatform } from "./index.ts";
import { viewMenu } from "./menus.ts";

/** Windows and Linux: closing the last window quits. Not shipped yet. */
export function otherPlatform(os: Exclude<DesktopOS, "darwin">): DesktopPlatform {
  return {
    os,
    quitsWithLastWindow: true,
    windowOptions: { autoHideMenuBar: true },
    applicationMenu: (_appName, command) => [
      {
        label: "File",
        submenu: [
          { id: "new-space", label: "New Space", accelerator: "Control+N", click: () => command("new-space") },
          { type: "separator" },
          { id: "settings", label: "Settings…", accelerator: "Control+,", click: () => command("settings") },
          { id: "pair-phone", label: "Pair a Phone…", accelerator: "Shift+Control+P", click: () => command("pair-phone") },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      { role: "editMenu" },
      viewMenu("Control+I", command),
      { role: "windowMenu" },
      {
        label: "Help",
        submenu: [{ id: "check-for-updates", label: "Check for Updates…", click: () => command("check-for-updates") }],
      },
    ],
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
