import type { MenuItemConstructorOptions } from "electron";

import type { MenuCommand } from "../contract/bridge.ts";

/** The View menu: the bot's page, as BottoMac has it under ⌘I, then Electron's usual items. */
export function viewMenu(botPage: string, command: (command: MenuCommand) => void): MenuItemConstructorOptions {
  return {
    label: "View",
    submenu: [
      { id: "bot-page", label: "Bot Page", accelerator: botPage, click: () => command("bot-page") },
      { type: "separator" },
      { role: "reload" },
      { role: "forceReload" },
      { role: "toggleDevTools" },
      { type: "separator" },
      { role: "resetZoom" },
      { role: "zoomIn" },
      { role: "zoomOut" },
      { type: "separator" },
      { role: "togglefullscreen" },
    ],
  };
}
