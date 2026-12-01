import type { MenuItemConstructorOptions } from "electron";

import type { Engine } from "../../contract/model.ts";

/** What the menu bar item shows. */
export interface MenuBarState {
  readonly botName: string;
  readonly engine: Pick<Engine, "state" | "portHolder">;
  /** Undefined until the first read: the menu offers a first pairing until then. */
  readonly pairedPhone?: boolean;
}

export interface MenuBarActions {
  /** Starts the engine again, as the window's own Start and Try again do. */
  start(): void;
  /** Shows and focuses the main window, opening one if none is open. */
  open(): void;
  /** Opens pairing in the main window, through the app menu's allowlisted commands. */
  pairPhone(): void;
  /** Quits the way the app menu's Quit does, so waiting prose saves first. */
  quit(): void;
}

/** Whether the face in the menu bar is awake: only while the engine runs. */
export function isAwake(state: MenuBarState): boolean {
  return state.engine.state === "running";
}

/** The first line of the menu, and the item's tooltip. */
export function statusLine({ botName, engine }: MenuBarState): string {
  switch (engine.state) {
    case "running":
      return `${botName} is running`;
    case "starting":
      return `${botName} is starting…`;
    case "stopped":
      return `${botName} isn’t running`;
    case "failed":
      return `${botName} couldn’t start`;
  }
}

/**
 * BottoMac's menu bar extra without Sleep, Restart or the server log (W16-D1):
 * the status, its one fix, Open Botto, pairing and Quit. When something holds
 * the engine's port, the fix needs the window's explanation, so Open Botto
 * leads there instead.
 */
export function menuBarMenu(state: MenuBarState, actions: MenuBarActions): MenuItemConstructorOptions[] {
  const { engine } = state;
  const fix =
    engine.state === "stopped" ? "Start" : engine.state === "failed" && !engine.portHolder ? "Try Again" : undefined;
  return [
    { id: "status", label: statusLine(state), enabled: false },
    ...(fix ? [{ id: "start", label: fix, click: () => actions.start() }] : []),
    { type: "separator" },
    { id: "open", label: "Open Botto", click: () => actions.open() },
    {
      id: "pair-phone",
      label: state.pairedPhone ? "Pair Another Phone…" : "Pair a Phone…",
      click: () => actions.pairPhone(),
    },
    { type: "separator" },
    { id: "quit", label: "Quit Botto", click: () => actions.quit() },
  ];
}
