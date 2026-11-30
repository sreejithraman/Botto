import type { AppUpdater, UpdateCheckResult } from "electron-updater";

import { BottoServiceError, type UpdateChannel, type UpdateCheck } from "../../contract/service.ts";
import type { UpdatePreferences } from "../../platform/index.ts";

type Updater = Pick<AppUpdater, "channel" | "allowPrerelease" | "allowDowngrade" | "autoDownload" |
  "autoInstallOnAppQuit" | "checkForUpdates" | "downloadUpdate"> & {
  on(event: "update-downloaded", listener: (info: { version: string }) => void): void;
};

export function desktopUpdates(
  updater: Updater,
  preferences: UpdatePreferences,
  native: { on(event: "update-downloaded" | "error", listener: () => void): void },
) {
  let work = Promise.resolve();
  let download: UpdateCheckResult["cancellationToken"];
  let betaHandoff: "pending" | "staged" | undefined;
  /** The version downloaded to install on Quit, until macOS refuses it. */
  let downloaded: string | undefined;
  let staged = false;
  updater.autoDownload = false;
  updater.on("update-downloaded", ({ version }) => {
    downloaded = version;
    // On Mac this event immediately precedes handing the ZIP to Squirrel, which cannot unstage it.
    if (updater.autoInstallOnAppQuit && version.includes("-")) betaHandoff = "pending";
  });

  native.on("error", () => {
    if (betaHandoff === "pending") betaHandoff = undefined;
    if (!staged) downloaded = undefined;
  });
  native.on("update-downloaded", () => {
    staged = true;
    if (betaHandoff === "pending") betaHandoff = "staged";
  });

  /**
   * One turn on the feed: what it found, as soon as it knows, then the download.
   * An automatic turn skips when checks are off; a person's check never does.
   * Undefined when an automatic turn skipped or a channel switch made it obsolete.
   */
  function lookup(byPerson: boolean): Promise<UpdateCheck | undefined> {
    const channel = preferences.read();
    const found = Promise.withResolvers<UpdateCheck | undefined>();
    work = work.then(async () => {
      if (byPerson && downloaded) return found.resolve({ state: "ready", version: downloaded });
      if (channel !== preferences.read()) return found.resolve(byPerson ? lookup(true) : undefined);
      if ((!byPerson && !preferences.automaticChecks()) || betaHandoff) return found.resolve(undefined);
      updater.channel = channel === "beta" ? "beta" : "latest";
      updater.allowPrerelease = channel === "beta";
      // The channel setter enables downgrades even for a beta-to-stable switch.
      updater.allowDowngrade = false;
      const result = await updater.checkForUpdates();
      if (preferences.read() !== channel) return found.resolve(byPerson ? lookup(true) : undefined);
      if (!result?.isUpdateAvailable) return found.resolve({ state: "upToDate" });
      // Typed as always present, but a feed's metadata comes from outside.
      found.resolve({ state: "downloading", version: (result.updateInfo as typeof result.updateInfo | undefined)?.version ?? "" });
      download = result.cancellationToken;
      updater.autoInstallOnAppQuit = true;
      try {
        await updater.downloadUpdate(download);
      } finally {
        download = undefined;
      }
    }).catch((error: unknown) => {
      console.warn("Checking for Botto updates failed:", error);
      found.reject(new BottoServiceError({
        code: "failed",
        message: "Botto couldn’t check for updates. Check your internet connection, then try again.",
      }));
    });
    return found.promise;
  }

  function check(): void {
    lookup(false).catch(() => {});
  }

  return {
    read: preferences.read,
    write(channel: UpdateChannel) {
      if (channel === preferences.read()) return;
      if (betaHandoff && channel === "stable") {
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
    /** A check the person asked for, from Settings. */
    checkNow: () => lookup(true).then((result) => result ?? { state: "upToDate" as const }),
  };
}
