import { ShareMenu, shell, systemPreferences } from "electron";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import type { DesktopPlatform } from "./index.ts";
import { describeProcessWithPs, findPortListenerWithLsof } from "./portListener.ts";

/** macOS: the app keeps running without windows and has an app menu. */
export const darwinPlatform: DesktopPlatform = {
  os: "darwin",
  quitsWithLastWindow: false,
  // The window buttons sit inside Botto's toolbar (src/ui/shell/shell.css), centred in its 52 px.
  windowOptions: { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 20, y: 20 } },
  applicationMenu: (appName, command) => [
    {
      label: appName,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { id: "settings", label: "Settings…", accelerator: "Command+,", click: () => command("settings") },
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
  // Without the user's keychains, safeStorage waits on a prompt to create one, and that holds the app open.
  hasSecretStore: () => existsSync(join(homedir(), "Library", "Keychains")),
  // The release bundle keeps BottoMac's preference domain.
  notificationRelay: () => systemPreferences.getUserDefault("T3PushRelayURL", "string"),
  previousEngineSettings: () => ({
    executableOverride: systemPreferences.getUserDefault("t3ExecutableOverride", "string"),
    pairingTunnel: systemPreferences.getUserDefault("t3CustomTunnelOrigin", "string"),
  }),
  markDownloaded: async (path) => {
    // The quarantine flag makes Gatekeeper and apps such as Office open the file as a download.
    const stamp = Math.floor(Date.now() / 1000).toString(16);
    await promisify(execFile)("/usr/bin/xattr", ["-w", "com.apple.quarantine", `0083;${stamp};Botto;`, path]);
  },
  shareFile: (window, path, at) => new ShareMenu({ filePaths: [path] }).popup({ window, ...at }),
  openTerminal: async () => {
    const failure = await shell.openPath("/System/Applications/Utilities/Terminal.app");
    if (failure) throw new Error(failure);
  },
  updatePreferences(version, isolatedUserData) {
    // Register fallbacks in memory. Existing Sparkle preferences in BottoMac's bundle domain win.
    const betaKey = "BottoIncludeBetaUpdates";
    const autoKey = "SUEnableAutomaticChecks";
    const beta = version.includes("-beta.");
    if (isolatedUserData) {
      const path = join(isolatedUserData, betaKey);
      return {
        read: () => (existsSync(path) ? readFileSync(path, "utf8") === "true" : beta) ? "beta" : "stable",
        write: (channel) => {
          const temp = path + ".tmp";
          writeFileSync(temp, String(channel === "beta"));
          renameSync(temp, path);
        },
        automaticChecks: () => true,
      };
    }
    systemPreferences.registerDefaults({ [betaKey]: beta, [autoKey]: true });
    return {
      read: () => systemPreferences.getUserDefault(betaKey, "boolean") ? "beta" : "stable",
      write: (channel) => systemPreferences.setUserDefault(betaKey, "boolean", channel === "beta"),
      automaticChecks: () => systemPreferences.getUserDefault(autoKey, "boolean"),
    };
  },
  engine: {
    runsBundledEngine: process.arch === "arm64",
    // Apps opened from the Finder get a minimal PATH; Homebrew installs t3 and tailscale here.
    searchDirectories: ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"],
    // Wi-Fi and Ethernet are en*; Wi-Fi is usually en0.
    isLANInterface: (name) => name.startsWith("en"),
    preferredLANInterface: "en0",
    findPortListener: findPortListenerWithLsof,
    describeProcess: describeProcessWithPs,
  },
};
