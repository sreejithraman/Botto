import type { AppUpdater } from "electron-updater";

import type { UpdateChannel } from "../../contract/service.ts";

export async function checkForUpdates(
  updater: Pick<AppUpdater, "channel" | "allowPrerelease" | "allowDowngrade" | "checkForUpdates">,
  channel: UpdateChannel,
): Promise<void> {
  updater.channel = channel === "beta" ? "beta" : "latest";
  updater.allowPrerelease = channel === "beta";
  // Assigning a channel enables downgrades in electron-updater. Stay on the current build until a newer one arrives.
  updater.allowDowngrade = false;
  const result = await updater.checkForUpdates();
  await result?.downloadPromise;
}
