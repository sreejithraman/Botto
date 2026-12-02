import { EventEmitter } from "node:events";
import type { UpdateCheckResult } from "electron-updater";
import { expect, it, vi } from "vitest";

import type { UpdateChannel } from "@botto/core/contract";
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
  return { updater, native, prefs, updates: desktopUpdates(updater, prefs, native) };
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
  expect(updates.installPending()).toBe(false);
  updates.write("beta");
  updater.emit("update-downloaded", { version: "1.0.0-beta.2" });
  expect(updates.installPending()).toBe(true);
  native.emit("update-downloaded");
  native.emit("error", new Error("Later error"));
  expect(updates.installPending()).toBe(true);
  expect(() => updates.write("stable")).toThrow(/Restart/);
  expect(updates.read()).toBe("beta");
});

it("allows another check and a stable opt-out after macOS rejects a beta ZIP", async () => {
  const { updater, native, updates } = fixture();
  updates.write("beta");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  updater.emit("update-downloaded", { version: "1.0.0-beta.2" });
  native.emit("error", new Error("Native staging failed"));
  expect(updates.installPending()).toBe(false);
  updates.check();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(2));
  updates.write("stable");
  expect(updates.read()).toBe("stable");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(3));
});

it("checks for a person even with automatic checks off, and says what it found", async () => {
  const { updater, prefs, updates } = fixture();
  prefs.automaticChecks = () => false;
  updates.check();
  await Promise.resolve();
  expect(updater.checkForUpdates).not.toHaveBeenCalled();

  await expect(updates.checkNow()).resolves.toEqual({ state: "upToDate" });
  expect(updater).toMatchObject({ channel: "latest", allowPrerelease: false, allowDowngrade: false });

  const download = Promise.withResolvers<string[]>();
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updater.checkForUpdates.mockResolvedValueOnce({
    isUpdateAvailable: true,
    updateInfo: { version: "1.1.0" },
    cancellationToken: { cancel: vi.fn() },
  } as unknown as UpdateCheckResult);
  await expect(updates.checkNow()).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  expect(updater.autoInstallOnAppQuit).toBe(true);
  updater.emit("update-downloaded", { version: "1.1.0" });
  download.resolve([]);
  await expect(updates.checkNow()).resolves.toEqual({ state: "ready", version: "1.1.0" });
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
});

it("checks the new channel when the person switches during their check", async () => {
  const { updater, updates } = fixture();
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  const answer = updates.checkNow();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  updates.write("beta");
  checking.resolve({ isUpdateAvailable: true, updateInfo: { version: "1.1.0" } } as UpdateCheckResult);
  await expect(answer).resolves.toEqual({ state: "upToDate" });
  expect(updater).toMatchObject({ channel: "beta", allowPrerelease: true });
  expect(updater.downloadUpdate).not.toHaveBeenCalled();
});

it("forgets a download macOS refused, and reports a failed check in plain words", async () => {
  const { updater, native, updates } = fixture();
  updater.emit("update-downloaded", { version: "1.1.0" });
  native.emit("error", new Error("Native staging failed"));
  await expect(updates.checkNow()).resolves.toEqual({ state: "upToDate" });

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  updater.checkForUpdates.mockRejectedValueOnce(new Error("net::ERR_INTERNET_DISCONNECTED"));
  await expect(updates.checkNow()).rejects.toMatchObject({ code: "failed", message: expect.stringMatching(/couldn’t check for updates/u) });
  warn.mockRestore();
});

it("answers a person at once while an automatic download runs", async () => {
  const { updater, updates } = fixture();
  const download = Promise.withResolvers<string[]>();
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updater.checkForUpdates.mockResolvedValueOnce({
    isUpdateAvailable: true,
    updateInfo: { version: "1.1.0" },
    cancellationToken: { cancel: vi.fn() },
  } as unknown as UpdateCheckResult);
  updates.check();
  await vi.waitFor(() => expect(updater.downloadUpdate).toHaveBeenCalledTimes(1));
  await expect(updates.checkNow()).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  download.resolve([]);
});

it("never reports a download cancelled by a channel switch as ready", async () => {
  const { updater, native, updates } = fixture();
  const download = Promise.withResolvers<string[]>();
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updater.checkForUpdates.mockResolvedValueOnce({
    isUpdateAvailable: true,
    updateInfo: { version: "1.1.0-beta.1" },
    cancellationToken: { cancel: vi.fn() },
  } as unknown as UpdateCheckResult);
  updates.write("beta");
  await vi.waitFor(() => expect(updater.downloadUpdate).toHaveBeenCalledTimes(1));
  updates.write("stable");
  // The download finishes anyway; with nothing to install on Quit, macOS never hears of it.
  updater.emit("update-downloaded", { version: "1.1.0-beta.1" });
  download.resolve([]);
  void native;
  await expect(updates.checkNow()).resolves.toEqual({ state: "upToDate" });
});

it("keeps the build macOS staged when it refuses a later one", async () => {
  const { updater, native, updates } = fixture();
  updater.emit("update-downloaded", { version: "1.0.1" });
  native.emit("update-downloaded");
  updater.emit("update-downloaded", { version: "1.0.2" });
  native.emit("error", new Error("Native staging failed"));
  await expect(updates.checkNow()).resolves.toEqual({ state: "ready", version: "1.0.1" });
});

it("joins an automatic check already on its way, and answers before its download", async () => {
  const { updater, updates } = fixture();
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  const download = Promise.withResolvers<string[]>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  // Switching channels starts an automatic check, which is still asking the feed.
  updates.write("beta");
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  const answer = updates.checkNow();
  checking.resolve({ isUpdateAvailable: true, updateInfo: { version: "1.1.0-beta.1" }, cancellationToken: { cancel: vi.fn() } } as unknown as UpdateCheckResult);
  await expect(answer).resolves.toEqual({ state: "downloading", version: "1.1.0-beta.1" });
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  download.resolve([]);
});

it("joins the check in flight, not one queued behind it, and answers before its download", async () => {
  const { updater, updates } = fixture();
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  const download = Promise.withResolvers<string[]>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updates.check();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  // Another automatic check queues behind the one still asking the feed.
  updates.check();
  const answer = updates.checkNow();
  checking.resolve({ isUpdateAvailable: true, updateInfo: { version: "1.1.0" }, cancellationToken: { cancel: vi.fn() } } as unknown as UpdateCheckResult);
  await expect(answer).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  download.resolve([]);
});

it("answers a person whose channel switches away and back during their check", async () => {
  const { updater, updates } = fixture();
  const stable = Promise.withResolvers<UpdateCheckResult | null>();
  const beta = Promise.withResolvers<UpdateCheckResult | null>();
  updater.checkForUpdates.mockReturnValueOnce(stable.promise).mockReturnValueOnce(beta.promise);
  const answer = updates.checkNow();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  // The person's check follows the switch to beta...
  updates.write("beta");
  stable.resolve(null);
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(2));
  // ...and back to stable, while beta's check is still asking the feed.
  updates.write("stable");
  beta.resolve(null);
  await expect(answer).resolves.toEqual({ state: "upToDate" });
});

it("answers a person when a download starts on a check their channel switch overtook and then rejoined", async () => {
  const { updater, updates } = fixture();
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  const download = Promise.withResolvers<string[]>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  updates.check();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  // The person asks on beta, then goes back to stable while stable's check is still asking the feed.
  updates.write("beta");
  const answer = updates.checkNow();
  updates.write("stable");
  checking.resolve({ isUpdateAvailable: true, updateInfo: { version: "1.1.0" }, cancellationToken: { cancel: vi.fn() } } as unknown as UpdateCheckResult);
  await expect(answer).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  download.resolve([]);
});

it("asks the feed nothing more for a person once they have their answer", async () => {
  const { updater, prefs, updates } = fixture();
  prefs.automaticChecks = () => false;
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  const download = Promise.withResolvers<string[]>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  updater.downloadUpdate.mockReturnValueOnce(download.promise);
  const first = updates.checkNow();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  updates.write("beta");
  const second = updates.checkNow();
  updates.write("stable");
  checking.resolve({ isUpdateAvailable: true, updateInfo: { version: "1.1.0" }, cancellationToken: { cancel: vi.fn() } } as unknown as UpdateCheckResult);
  await expect(first).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  await expect(second).resolves.toEqual({ state: "downloading", version: "1.1.0" });
  // Switching away cancels the download; the checks queued meanwhile skip, as automatic checks are off.
  updates.write("beta");
  download.reject(new Error("cancelled"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  expect(updater.downloadUpdate).toHaveBeenCalledTimes(1);
});

it("sends no one round again from a person's check that a channel switch overtook after they were answered", async () => {
  const { updater, native, prefs, updates } = fixture();
  prefs.automaticChecks = () => false;
  const checking = Promise.withResolvers<UpdateCheckResult | null>();
  updater.checkForUpdates.mockReturnValueOnce(checking.promise);
  const answer = updates.checkNow();
  await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledTimes(1));
  updater.emit("update-downloaded", { version: "1.0.9" });
  await expect(answer).resolves.toEqual({ state: "ready", version: "1.0.9" });
  native.emit("error", new Error("Native staging failed"));
  updates.write("beta");
  checking.resolve(null);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
});

it("treats a build handed over with no version as waiting for Quit, not as nothing", async () => {
  const { updater, native, updates } = fixture();
  updater.emit("update-downloaded", { version: "1.0.0-beta.1" });
  updater.emit("update-downloaded", { version: "" });
  native.emit("update-downloaded");
  await expect(updates.checkNow()).resolves.toEqual({ state: "ready", version: "" });
});
