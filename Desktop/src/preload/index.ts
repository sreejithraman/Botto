import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

import { type BottoDesktopBridge, ipcChannels, type LeaveReason, localFileIn, menuAnchorIn } from "../contract/bridge.ts";
import type { BottoEvent } from "@botto/core/contract";
import { onMenuCommand } from "./menuCommands.ts";

let leaveHandler: ((reason: LeaveReason) => Promise<boolean>) | undefined;
ipcRenderer.on(ipcChannels.leaveRequest, (_event: IpcRendererEvent, id: unknown, reason: unknown, trace: unknown) => {
  if (trace === true) ipcRenderer.send(ipcChannels.leaveReceived, id);
  const handler = leaveHandler;
  const answer = handler ? handler(reason === "close" ? "close" : "quit").catch(() => false) : Promise.resolve(true);
  void answer.then((go) => ipcRenderer.send(ipcChannels.leaveAnswer, id, go === true));
});
// This page can answer from now on; until it says so, the main process doesn't wait on it.
ipcRenderer.send(ipcChannels.leaveReady);

const notLocal = { ok: false, error: { code: "invalid", message: "That file isn’t in Botto’s folder." } } as const;

// The renderer is sandboxed with no Node. This object is all it can reach.
const bridge: BottoDesktopBridge = {
  os: process.platform === "darwin" || process.platform === "win32" ? process.platform : "linux",
  call: (method, args) => ipcRenderer.invoke(ipcChannels.call, method, args),
  onEvent: (listener) => {
    const forward = (_event: IpcRendererEvent, event: BottoEvent) => listener(event);
    ipcRenderer.on(ipcChannels.event, forward);
    return () => {
      ipcRenderer.removeListener(ipcChannels.event, forward);
    };
  },
  openPreview: (request) => ipcRenderer.invoke(ipcChannels.openPreview, request),
  openExternal: (url) => ipcRenderer.invoke(ipcChannels.openExternal, url),
  saveFile: (file) => ipcRenderer.invoke(ipcChannels.saveFile, file),
  shareFile: (file, at) => ipcRenderer.invoke(ipcChannels.shareFile, file, menuAnchorIn(at)),
  // Only an output's name inside the bot's folder, or the folder itself, ever reaches the main process.
  showInFolder: (file) => {
    const local = localFileIn(file);
    return local ? ipcRenderer.invoke(ipcChannels.showInFolder, local) : Promise.resolve(notLocal);
  },
  openWithDefaultApp: (file) => {
    const local = localFileIn(file);
    return local?.kind === "output" ? ipcRenderer.invoke(ipcChannels.openWithDefaultApp, local) : Promise.resolve(notLocal);
  },
  chooseExecutable: () => ipcRenderer.invoke(ipcChannels.chooseExecutable),
  openTerminal: () => ipcRenderer.invoke(ipcChannels.openTerminal),
  onLeaveRequest: (handler) => {
    leaveHandler = handler;
    return () => {
      if (leaveHandler === handler) leaveHandler = undefined;
    };
  },
  onMenuCommand: (listener) => onMenuCommand(ipcRenderer, listener),
};

contextBridge.exposeInMainWorld("botto", bridge);
