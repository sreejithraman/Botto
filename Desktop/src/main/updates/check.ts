import type { AppUpdater, UpdateCheckResult } from "electron-updater";

import { BottoServiceError, type UpdateChannel } from "../../contract/service.ts";
import type { UpdatePreferences } from "../../platform/index.ts";

type Updater = Pick<AppUpdater, "channel" | "allowPrerelease" | "allowDowngrade" | "autoDownload" |
  "autoInstallOnAppQuit" | "checkForUpdates" | "downloadUpdate"> & {
  on(event: "update-downloaded", listener: (info: { version: string }) => void): void;
};

export function desktopUpdates(updater: Updater, preferences: UpdatePreferences) {
  let work = Promise.resolve();
  let download: UpdateCheckResult["cancellationToken"];
  let stagedBeta = false;
  updater.autoDownload = false;
  updater.on("update-downloaded", ({ version }) => {
    // On Mac this event immediately precedes handing the ZIP to Squirrel, which cannot unstage it.
    if (updater.autoInstallOnAppQuit) stagedBeta = version.includes("-");
  });

  function check(): void {
    const channel = preferences.read();
    work = work.then(async () => {
      if (channel !== preferences.read() || !preferences.automaticChecks() || stagedBeta) return;
      updater.channel = channel === "beta" ? "beta" : "latest";
      updater.allowPrerelease = channel === "beta";
      // The channel setter enables downgrades even for a beta-to-stable switch.
      updater.allowDowngrade = false;
      const result = await updater.checkForUpdates();
      if (!result?.isUpdateAvailable || preferences.read() !== channel) return;
      download = result.cancellationToken;
      updater.autoInstallOnAppQuit = true;
      try {
        await updater.downloadUpdate(download);
      } finally {
        download = undefined;
      }
    }).catch((error: unknown) => console.warn("Checking for Botto updates failed:", error));
  }

  return {
    read: preferences.read,
    write(channel: UpdateChannel) {
      if (channel === preferences.read()) return;
      if (stagedBeta && channel === "stable") {
        throw new BottoServiceError({ code: "unavailable", message: "Restart Botto to finish the pending beta update before switching to stable." });
      }
      preferences.write(channel);
      if (download) {
        updater.autoInstallOnAppQuit = false;
        download.cancel();
      }
      check();
    },
    check,
  };
}
