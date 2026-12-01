import { Menu, Tray } from "electron";

import type { Bot, Engine } from "../../contract/model.ts";
import type { BottoService } from "../../contract/service.ts";
import { watchPairedPhone } from "../../core/pairedPhone.ts";
import { drawMenuBarFaces, type MenuBarFaces } from "./face.ts";
import { isAwake, type MenuBarActions, menuBarMenu, type MenuBarState, statusLine } from "./menu.ts";

/** What tests read from the main process, as they read `bottoFake`. */
export interface MenuBarItem {
  readonly tray: Tray;
  menu(): Menu;
  state(): MenuBarState;
  faces(): MenuBarFaces;
  /** The face the item shows now. */
  face(): "awake" | "resting";
}

/**
 * Botto's menu bar item (W16-D1, option C): the bot's face, awake while the
 * engine runs, and a menu with its status, Open Botto, pairing and Quit. It
 * follows the service as the window does. Returns a function that removes it.
 */
export async function showMenuBarItem(
  service: BottoService,
  actions: Omit<MenuBarActions, "start">,
): Promise<() => void> {
  // Events that arrive while the snapshot loads are newer than it, so they win.
  let engine: Engine | undefined;
  let bot: Bot | null | undefined;
  let connected: boolean | undefined;
  let pairedPhone: boolean | undefined;
  let tray: Tray | undefined;
  let menu = Menu.buildFromTemplate([]);
  let faces: MenuBarFaces | undefined;
  let face: "awake" | "resting" = "resting";
  let drawn: string | undefined;
  let drawing = Promise.resolve();
  let removed = false;

  const state = (): MenuBarState => ({
    botName: bot?.name || "Botto",
    engine: engine ?? { state: "starting" },
    ...(pairedPhone === undefined ? {} : { pairedPhone }),
  });
  const render = () => {
    if (!faces || removed) return;
    // The item appears once it has a face to show.
    if (!tray) {
      tray = new Tray(faces.resting);
      expose(tray);
    }
    const now = state();
    face = isAwake(now) ? "awake" : "resting";
    tray.setImage(faces[face]);
    tray.setToolTip(statusLine(now));
    menu = Menu.buildFromTemplate(
      menuBarMenu(now, { ...actions, start: () => void service.startEngine().catch(() => undefined) }),
    );
    tray.setContextMenu(menu);
  };
  const expose = (item: Tray) => {
    (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar = {
      tray: item,
      menu: () => menu,
      state,
      faces: () => faces!,
      face: () => face,
    };
  };
  // A new look redraws the face; the latest look wins. A draw that failed is tried again on the next change.
  const redraw = () => {
    drawing = drawing
      .then(async () => {
        const look = bot?.look;
        const key = JSON.stringify(look ?? null);
        if (key === drawn) return;
        faces = drawMenuBarFaces(look);
        drawn = key;
        render();
      })
      .catch((error: unknown) => console.error("The menu bar face didn't draw:", error));
  };

  const phone = watchPairedPhone(service, (paired) => {
    pairedPhone = paired;
    render();
  });
  let endRead: (() => void) | undefined;
  const connection = (isConnected: boolean) => {
    connected = isConnected;
    if (isConnected) endRead ??= phone.connected();
    else {
      endRead?.();
      endRead = undefined;
    }
  };
  const unsubscribe = service.subscribe((event) => {
    if (event.type === "engine") engine = event.engine;
    else if (event.type === "bot") {
      bot = event.bot;
      redraw();
    } else if (event.type === "connection") connection(event.connection.state === "connected");
    else return;
    render();
  });

  const snapshot = await service.snapshot();
  engine ??= snapshot.engine;
  if (bot === undefined) bot = snapshot.bot ?? null;
  if (connected === undefined) connection(snapshot.connection.state === "connected");
  redraw();
  await drawing;
  // A look event during the snapshot can draw the face before the engine's state is known.
  render();
  return () => {
    removed = true;
    unsubscribe();
    phone.stop();
    endRead?.();
    tray?.destroy();
  };
}
