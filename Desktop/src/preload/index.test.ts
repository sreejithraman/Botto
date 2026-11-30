import { beforeAll, describe, expect, it, vi } from "vitest";

import { type BottoDesktopBridge, ipcChannels } from "../contract/bridge.ts";

// The preload runs against a stand-in for Electron's ipcRenderer and contextBridge.
const electron = vi.hoisted(() => {
  const listeners = new Map<string, ((event: unknown, ...args: unknown[]) => void)[]>();
  return {
    exposed: {} as Record<string, unknown>,
    sent: [] as unknown[][],
    listeners,
    emit(channel: string, event: unknown, ...args: unknown[]) {
      for (const listener of listeners.get(channel) ?? []) listener(event, ...args);
    },
  };
});

vi.mock("electron", () => ({
  contextBridge: {
    exposeInMainWorld: (key: string, value: unknown) => (electron.exposed[key] = value),
  },
  ipcRenderer: {
    on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
      electron.listeners.set(channel, [...(electron.listeners.get(channel) ?? []), listener]),
    removeListener: () => {},
    send: (...args: unknown[]) => electron.sent.push(args),
    invoke: async () => ({ ok: true, value: undefined }),
  },
}));

let bridge: BottoDesktopBridge;
let readySignals: unknown[][] = [];

beforeAll(async () => {
  await import("./index.ts");
  bridge = electron.exposed["botto"] as BottoDesktopBridge;
  readySignals = electron.sent.filter(([channel]) => channel === ipcChannels.leaveReady);
});

/** Main asks; resolves with what the preload answered. */
async function ask(id: number, reason: unknown, event: unknown = { sender: "the IpcRendererEvent" }): Promise<unknown[]> {
  electron.sent = [];
  electron.emit(ipcChannels.leaveRequest, event, id, reason);
  await vi.waitFor(() => expect(electron.sent).toHaveLength(1));
  return electron.sent[0] ?? [];
}

describe("onLeaveRequest", () => {
  it("tells the main process once that this page can answer", () => {
    expect(readySignals).toEqual([[ipcChannels.leaveReady]]);
  });


  it("lets the app go when no page holds it", async () => {
    expect(await ask(1, "quit")).toEqual([ipcChannels.leaveAnswer, 1, true]);
  });

  it("hands the page only the reason, and answers on the fixed channel", async () => {
    const seen: unknown[][] = [];
    const stop = bridge.onLeaveRequest(async (...args) => {
      seen.push(args);
      return false;
    });
    expect(await ask(2, "close")).toEqual([ipcChannels.leaveAnswer, 2, false]);
    expect(await ask(3, "anything else")).toEqual([ipcChannels.leaveAnswer, 3, false]);
    expect(seen).toEqual([["close"], ["quit"]]);
    stop();
    expect(await ask(4, "quit")).toEqual([ipcChannels.leaveAnswer, 4, true]);
  });

  it("keeps the app open when the page's answer fails, and answers only true or false", async () => {
    const stop = bridge.onLeaveRequest(async () => {
      throw new Error("broken");
    });
    expect(await ask(5, "quit")).toEqual([ipcChannels.leaveAnswer, 5, false]);
    stop();
    const yes = bridge.onLeaveRequest(async () => "yes" as unknown as boolean);
    expect(await ask(6, "quit")).toEqual([ipcChannels.leaveAnswer, 6, false]);
    yes();
  });

  it("is one function on the bridge, and its unsubscribe leaves a newer handler alone", async () => {
    expect(typeof bridge.onLeaveRequest).toBe("function");
    const first = bridge.onLeaveRequest(async () => false);
    const second = bridge.onLeaveRequest(async () => false);
    first();
    expect(await ask(7, "quit")).toEqual([ipcChannels.leaveAnswer, 7, false]);
    second();
  });
});
