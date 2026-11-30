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
});

test("the app menu's Settings… reaches the window as the plain command `settings`", () => {
  const ipc = new EventEmitter() as unknown as Pick<IpcRenderer, "on" | "removeListener"> & EventEmitter;
  const received: string[] = [];
  onMenuCommand(ipc, (command) => received.push(command));
  ipc.emit(ipcChannels.menuCommand, {}, "settings");
  ipc.emit(ipcChannels.menuCommand, {}, "preferences");
  expect(received).toEqual(["settings"]);
});
