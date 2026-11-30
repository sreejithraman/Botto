/**
 * The window's side of the app menu: a listener on one fixed channel that
 * passes on only an allowed command, as a plain string, never the IPC event.
 */
import type { IpcRenderer, IpcRendererEvent } from "electron";

import { ipcChannels, isMenuCommand, type MenuCommand } from "../contract/bridge.ts";

export function onMenuCommand(
  ipc: Pick<IpcRenderer, "on" | "removeListener">,
  listener: (command: MenuCommand) => void,
): () => void {
  const forward = (_event: IpcRendererEvent, command: unknown) => {
    if (isMenuCommand(command)) listener(command);
  };
  ipc.on(ipcChannels.menuCommand, forward);
  return () => {
    ipc.removeListener(ipcChannels.menuCommand, forward);
  };
}
