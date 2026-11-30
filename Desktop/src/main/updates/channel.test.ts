import { EventEmitter } from "node:events";
import type { UpdateCheckResult } from "electron-updater";
import { expect, it, vi } from "vitest";

import type { UpdateChannel } from "../../contract/service.ts";
import { desktopUpdates } from "./check.ts";

function fixture() {
  let channel: UpdateChannel = "stable";
  const updater = Object.assign(new EventEmitter(), {
    channel: "" as string | null, allowPrerelease: false, allowDowngrade: true, autoDownload: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: vi.fn<() => Promise<UpdateCheckResult | null>>(async () => null),
    downloadUpdate: vi.fn(async () => [] as string[]),
  });
  const prefs = { read: () => channel, write: (next: UpdateChannel) => { channel = next; }, automaticChecks: () => true };
  const native = new EventEmitter();
  return { updater, native, updates: desktopUpdates(updater, prefs, native) };
}

it("checks the selected feed immediately and skips an obsolete beta lookup", async () => {
  const { updater, updates } = fixture();
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  updates.write("beta");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  expect(updater).toMatchObject({ channel: "beta", allowPrerelease: true, allowDowngrade: false });
  updates.write("stable");
  checking.resolve({ isUpdateAvailable: true } as UpdateCheckResult);
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(2));
  expect(updater).toMatchObject({ channel: "latest", allowPrerelease: false, allowDowngrade: false });
  expect(updater.downloadUpdate).not.toHaveBeenCalled();
});

it("cancels a pending download on opt-out and prevents a late native handoff", async () => {
  const { updater, updates } = fixture();
  const download = Promise.withResolvers<string[]>();
  const cancel = vi.fn();
  updater.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: true, cancellationToken: { cancel } } as unknown as UpdateCheckResult);
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updates.write("beta");
  await vi.waitFor(() => expect(updater.downloadUpdate).toHaveBeenCalledTimes(1));
  updates.write("stable");
  expect(cancel).toHaveBeenCalledOnce();
  expect(updater.autoInstallOnAppQuit).toBe(false);
  download.resolve([]);
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(2));
});

it("retains the channel when macOS already has a beta staged to install", () => {
  const { updater, native, updates } = fixture();
  updates.write("beta");
  updater.emit("update-downloaded", { version: "1.0.0-beta.2" });
  native.emit("update-downloaded");
  native.emit("error", new Error("Later error"));
  expect(() => updates.write("stable")).toThrow(/Restart/);
  expect(updates.read()).toBe("beta");
});

it("allows another check and a stable opt-out after macOS rejects a beta ZIP", async () => {
  const { updater, native, updates } = fixture();
  updates.write("beta");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  updater.emit("update-downloaded", { version: "1.0.0-beta.2" });
  native.emit("error", new Error("Native staging failed"));
  updates.check();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(2));
  updates.write("stable");
  expect(updates.read()).toBe("stable");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(3));
});
