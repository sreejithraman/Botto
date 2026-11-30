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
  /** The version downloading now, for a person who checks meanwhile. */
  let downloading: string | undefined;
  /** The version handed to macOS to install on Quit, until it stages or refuses it. */
  let handedOver: string | undefined;
  /** The version macOS has staged to install on Quit. */
  let staged: string | undefined;
  const ready = () => handedOver ?? staged;
  /** What a person asking now hears at once: a build waiting for Quit, or one downloading. */
  const known = (): UpdateCheck | undefined => {
    const waiting = ready();
    if (waiting) return { state: "ready", version: waiting };
    return downloading === undefined ? undefined : { state: "downloading", version: downloading };
  };
  /** People still waiting on the feed, told whenever a download starts or a build is handed over. */
  const asking = new Set<() => void>();
  const tell = () => asking.forEach((hear) => hear());
  /** Turns on the feed that don't yet know what they found, in the order they run. */
  const unsettled = new Set<{ readonly channel: UpdateChannel; readonly found: Promise<UpdateCheck | undefined> }>();
  updater.autoDownload = false;
  updater.on("update-downloaded", ({ version }) => {
    // A download cancelled by a channel switch can still finish; it isn't handed to macOS.
    if (!updater.autoInstallOnAppQuit) return;
    handedOver = version;
    tell();
    // On Mac this event immediately precedes handing the ZIP to Squirrel, which cannot unstage it.
    if (version.includes("-")) betaHandoff = "pending";
  });

  native.on("error", () => {
    if (betaHandoff === "pending") betaHandoff = undefined;
    handedOver = undefined;
  });
  native.on("update-downloaded", () => {
    if (handedOver) staged = handedOver;
    handedOver = undefined;
    if (betaHandoff === "pending") betaHandoff = "staged";
  });

  /**
   * One turn on the feed: what it found, as soon as it knows, then the download.
   * An automatic turn skips when checks are off; a person's check never does.
   * Undefined when an automatic turn skipped or a channel switch made it obsolete.
   */
  function lookup(byPerson: boolean): Promise<UpdateCheck | undefined> {
    const channel = preferences.read();
    const answer = Promise.withResolvers<UpdateCheck | undefined>();
    const turn = { channel, found: answer.promise };
    unsettled.add(turn);
    // A turn stops being joinable once it decides, even when it hands a person on to another turn.
    const found = {
      resolve(value: UpdateCheck | undefined | Promise<UpdateCheck | undefined>) {
        unsettled.delete(turn);
        answer.resolve(value);
      },
      reject(error: unknown) {
        unsettled.delete(turn);
        answer.reject(error);
      },
    };
    work = work.then(async () => {
      const waiting = ready();
      if (byPerson && waiting) return found.resolve({ state: "ready", version: waiting });
      if (channel !== preferences.read()) return found.resolve(byPerson ? checkNow() : undefined);
      if ((!byPerson && !preferences.automaticChecks()) || betaHandoff) return found.resolve(undefined);
      updater.channel = channel === "beta" ? "beta" : "latest";
      updater.allowPrerelease = channel === "beta";
      // The channel setter enables downgrades even for a beta-to-stable switch.
      updater.allowDowngrade = false;
      const result = await updater.checkForUpdates();
      if (preferences.read() !== channel) return found.resolve(byPerson ? checkNow() : undefined);
      if (!result?.isUpdateAvailable) return found.resolve({ state: "upToDate" });
      // Typed as always present, but a feed's metadata comes from outside.
      const version = (result.updateInfo as typeof result.updateInfo | undefined)?.version ?? "";
      found.resolve({ state: "downloading", version });
      download = result.cancellationToken;
      downloading = version;
      tell();
      updater.autoInstallOnAppQuit = true;
      try {
        await updater.downloadUpdate(download);
      } finally {
        download = undefined;
        downloading = undefined;
      }
    }).catch((error: unknown) => {
      console.warn("Checking for Botto updates failed:", error);
      found.reject(new BottoServiceError({
        code: "failed",
        message: "Botto couldn’t check for updates. Check your internet connection, then try again.",
      }));
    });
    return answer.promise;
  }

  /**
   * A check the person asked for, from Settings. It answers as soon as it
   * knows, never after a download: what's downloading or waiting for Quit
   * answers at once, and a turn already on its way for this channel is joined.
   */
  function checkNow(): Promise<UpdateCheck> {
    const now = known();
    if (now) return Promise.resolve(now);
    // Turns run in order, so the earliest one for this channel answers first.
    const joined = [...unsettled].find((turn) => turn.channel === preferences.read());
    const answer = joined ? joined.found : lookup(true);
    // A download any turn starts meanwhile answers at once, so no one waits behind it.
    const heard = Promise.withResolvers<UpdateCheck>();
    let answered = false;
    const hear = () => {
      const news = known();
      if (!news) return;
      answered = true;
      heard.resolve(news);
    };
    // An automatic turn that skipped, or one a channel switch overtook, leaves the person's
    // question open, unless a download has answered it: then nothing more is asked.
    const looked = answer.then((result) => result ?? (answered ? heard.promise : checkNow()));
    asking.add(hear);
    looked.catch(() => {});
    return Promise.race([looked, heard.promise]).finally(() => {
      answered = true;
      asking.delete(hear);
    });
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
        downloading = undefined;
      }
      check();
    },
    check,
    checkNow,
  };
}
