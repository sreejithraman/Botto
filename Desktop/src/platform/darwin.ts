import { shell } from "electron";

import type { DesktopPlatform } from "./index.ts";

/** macOS: the app keeps running without windows and has an app menu. */
export const darwinPlatform: DesktopPlatform = {
  os: "darwin",
  quitsWithLastWindow: false,
  windowOptions: {},
  applicationMenu: (appName) => [
    {
      label: appName,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "fileMenu" },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ],
  openTerminal: async () => {
    const failure = await shell.openPath("/System/Applications/Utilities/Terminal.app");
    if (failure) throw new Error(failure);
  },
};
