import { ShareMenu, shell, systemPreferences } from "electron";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import type { DesktopPlatform } from "./index.ts";
import { viewMenu } from "./menus.ts";
import { describeProcessWithPs, findPortListenerWithLsof } from "./portListener.ts";

/** macOS: the app keeps running without windows and has an app menu. */
export const darwinPlatform: DesktopPlatform = {
  os: "darwin",
  quitsWithLastWindow: false,
  // A preview's window buttons sit in its header's leading corner (previews/viewer/viewer.css).
  windowOptions: { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 20, y: 20 } },
  // The main window's sit on the open sidebar's top bar, level with its button and clear of its curve, and stay
  // there beside the rail (W6-D8; src/ui/shell/shell.css: the panel's 12 px inset and 46 px top bar).
  mainWindowOptions: { trafficLightPosition: { x: 30, y: 29 } },
  applicationMenu: (appName, command) => [
    {
      label: appName,
      submenu: [
        { role: "about" },
        // As BottoMac has them: Check for Updates…, New Space (⌘N) and the bot's page (⌘I).
        { id: "check-for-updates", label: "Check for Updates…", click: () => command("check-for-updates") },
        { type: "separator" },
        { id: "settings", label: "Settings…", accelerator: "Command+,", click: () => command("settings") },
        // As BottoMac has it.
        { id: "pair-phone", label: "Pair a Phone…", accelerator: "Shift+Command+P", click: () => command("pair-phone") },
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
    {
      label: "File",
      submenu: [
        { id: "new-space", label: "New Space", accelerator: "Command+N", click: () => command("new-space") },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    viewMenu("Command+I", command),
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
  background: {
    // An accessory app has no Dock icon or menu bar, and showing a window doesn't activate it.
    start: (app) => app.setActivationPolicy("accessory"),
    // The window still sits in front of the frontmost app (showInactive orders it front), but fully
    // transparent and click-through: it keeps drawing, counts as visible, and screenshots still read
    // its pixels, while the person sees and clicks what's behind it.
    show: (window) => {
      window.setOpacity(0);
      window.setIgnoreMouseEvents(true);
      window.showInactive();
    },
  },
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
