import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

import { type BottoDesktopBridge, ipcChannels } from "../contract/bridge.ts";
import type { BottoEvent } from "../contract/service.ts";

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
  openFile: (file) => ipcRenderer.invoke(ipcChannels.openFile, file),
  openTerminal: () => ipcRenderer.invoke(ipcChannels.openTerminal),
};

contextBridge.exposeInMainWorld("botto", bridge);
