import { EventEmitter } from "node:events";

import type { IpcRenderer } from "electron";
import { describe, expect, test } from "vitest";

import { ipcChannels } from "../contract/bridge.ts";
import { onMenuCommand } from "./menuCommands.ts";

const fakeIpc = () => new EventEmitter() as unknown as Pick<IpcRenderer, "on" | "removeListener"> & EventEmitter;

describe("the app menu's commands for the window", () => {
  test("pass on only allowed commands, as plain strings and never the IPC event", () => {
    const ipc = fakeIpc();
    const received: unknown[][] = [];
    onMenuCommand(ipc, (...args) => received.push(args));
    const event = { sender: { send: () => {} }, senderFrame: {} };
    ipc.emit(ipcChannels.menuCommand, event, "pair-phone");
    for (const command of ["new-space", "bot-page", "check-for-updates"]) ipc.emit(ipcChannels.menuCommand, event, command);
    ipc.emit(ipcChannels.menuCommand, event, "quit");
    ipc.emit(ipcChannels.menuCommand, event, { command: "pair-phone" });
    ipc.emit(ipcChannels.menuCommand, event);
    ipc.emit("botto:other", event, "pair-phone");
    expect(received).toEqual([["pair-phone"], ["new-space"], ["bot-page"], ["check-for-updates"]]);
  });

  test("stop when unsubscribed", () => {
    const ipc = fakeIpc();
    const received: string[] = [];
    const stop = onMenuCommand(ipc, (command) => received.push(command));
    stop();
    ipc.emit(ipcChannels.menuCommand, {}, "pair-phone");
    expect(received).toEqual([]);
    expect(ipc.listenerCount(ipcChannels.menuCommand)).toBe(0);
  });
});
