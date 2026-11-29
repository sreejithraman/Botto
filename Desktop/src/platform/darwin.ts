import { shell } from "electron";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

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
  markDownloaded: async (path) => {
    // The quarantine flag makes Gatekeeper and apps such as Office open the file as a download.
    const stamp = Math.floor(Date.now() / 1000).toString(16);
    await promisify(execFile)("/usr/bin/xattr", ["-w", "com.apple.quarantine", `0083;${stamp};Botto;`, path]);
  },
  openTerminal: async () => {
    const failure = await shell.openPath("/System/Applications/Utilities/Terminal.app");
    if (failure) throw new Error(failure);
  },
};
