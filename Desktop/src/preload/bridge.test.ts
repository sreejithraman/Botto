// The preload's host actions, as the sandboxed renderer reaches them.
import { beforeEach, describe, expect, test, vi } from "vitest";

import { EventEmitter } from "node:events";

import type { IpcRenderer } from "electron";

import { type BottoDesktopBridge, ipcChannels } from "../contract/bridge.ts";
import { onMenuCommand } from "./menuCommands.ts";

const electron = vi.hoisted(() => ({
  exposed: new Map<string, unknown>(),
  invoke: vi.fn(async (..._args: unknown[]) => ({ ok: true, value: null })),
}));

vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: (key: string, value: unknown) => electron.exposed.set(key, value) },
  ipcRenderer: { invoke: electron.invoke, on: vi.fn(), removeListener: vi.fn(), send: vi.fn() },
}));

describe("the preload bridge", () => {
  beforeEach(() => electron.invoke.mockClear());

  test("asks the main process to choose an executable on its own channel, sending nothing from the renderer", async () => {
    await import("./index.ts");
    const bridge = electron.exposed.get("botto") as BottoDesktopBridge & { chooseExecutable: (...args: unknown[]) => unknown };
    await bridge.chooseExecutable("/tmp/evil", { path: "/tmp/evil" });
    expect(electron.invoke.mock.calls).toEqual([[ipcChannels.chooseExecutable]]);
  });

  test("sends Show in Finder only an output's name in the bot's folder, or the folder, never a path", async () => {
    await import("./index.ts");
    const bridge = electron.exposed.get("botto") as BottoDesktopBridge;
    const raw = (value: unknown) => value as Parameters<BottoDesktopBridge["showInFolder"]>[0];
    const refused = { ok: false, error: { code: "invalid", message: "That file isn’t in Botto’s folder." } };

    // Extra fields are dropped: the main process gets a fresh object with the two it reads.
    await bridge.showInFolder(raw({ kind: "output", relativePath: "outputs/plan.md", path: "/etc/passwd" }));
    await bridge.showInFolder(raw({ kind: "botFolder", path: "/" }));
    await bridge.showInFolder(raw({ kind: "output", relativePath: "outputs/trip/day 1.md", root: "/" }));
    await bridge.showInFolder(raw({ kind: "engineData", path: "/etc" }));
    expect(electron.invoke.mock.calls).toEqual([
      [ipcChannels.showInFolder, { kind: "output", relativePath: "outputs/plan.md" }],
      [ipcChannels.showInFolder, { kind: "botFolder" }],
      [ipcChannels.showInFolder, { kind: "output", relativePath: "outputs/trip/day 1.md" }],
      [ipcChannels.showInFolder, { kind: "engineData" }],
    ]);

    electron.invoke.mockClear();
    for (const value of [
      "/Users/me/.ssh/id_ed25519",
      { kind: "output", relativePath: "/etc/passwd" },
      { kind: "output", relativePath: "outputs/../SOUL.md" },
      { kind: "output", relativePath: "SOUL.md" },
      { kind: "output", relativePath: "outputs\\..\\SOUL.md" },
      { kind: "file", path: "/etc/passwd" },
      { kind: "output" },
      null,
    ]) {
      expect(await bridge.showInFolder(raw(value))).toEqual(refused);
    }
    expect(electron.invoke).not.toHaveBeenCalled();
  });

  test("sends Open with Default App only an output's name in the bot's folder, never bytes, a path or a folder", async () => {
    await import("./index.ts");
    const bridge = electron.exposed.get("botto") as BottoDesktopBridge;
    const raw = (value: unknown) => value as Parameters<BottoDesktopBridge["openWithDefaultApp"]>[0];
    const refused = { ok: false, error: { code: "invalid", message: "That file isn’t in Botto’s folder." } };

    await bridge.openWithDefaultApp(raw({ kind: "output", relativePath: "outputs/plan.md", path: "/Applications/Calculator.app" }));
    expect(electron.invoke.mock.calls).toEqual([[ipcChannels.openWithDefaultApp, { kind: "output", relativePath: "outputs/plan.md" }]]);

    electron.invoke.mockClear();
    for (const value of [
      { name: "plan.md", mimeType: "text/markdown", data: new Uint8Array([35]) },
      "/Applications/Calculator.app",
      { kind: "botFolder" },
      { kind: "engineData" },
      { kind: "output", relativePath: "/etc/passwd" },
      { kind: "output", relativePath: "outputs/../run.command" },
      null,
    ]) {
      expect(await bridge.openWithDefaultApp(raw(value))).toEqual(refused);
    }
    expect(electron.invoke).not.toHaveBeenCalled();
  });

  test("sends Share the file and only a position made of two numbers", async () => {
    await import("./index.ts");
    const bridge = electron.exposed.get("botto") as BottoDesktopBridge;
    const file = { name: "plan.md", mimeType: "text/markdown", data: new Uint8Array([35]) };
    const anchor = (value: unknown) => value as Parameters<BottoDesktopBridge["shareFile"]>[1];
    await bridge.shareFile(file, anchor({ x: 10.4, y: 20.6, window: "other" }));
    await bridge.shareFile(file, anchor({ x: "10", y: 20 }));
    await bridge.shareFile(file);
    expect(electron.invoke.mock.calls).toEqual([
      [ipcChannels.shareFile, file, { x: 10, y: 21 }],
      [ipcChannels.shareFile, file, undefined],
      [ipcChannels.shareFile, file, undefined],
    ]);
  });
});

test("the app menu's Settings… reaches the window as the plain command `settings`", () => {
  const ipc = new EventEmitter() as unknown as Pick<IpcRenderer, "on" | "removeListener"> & EventEmitter;
  const received: string[] = [];
  onMenuCommand(ipc, (command) => received.push(command));
  ipc.emit(ipcChannels.menuCommand, {}, "settings");
  ipc.emit(ipcChannels.menuCommand, {}, "preferences");
  expect(received).toEqual(["settings"]);
});
