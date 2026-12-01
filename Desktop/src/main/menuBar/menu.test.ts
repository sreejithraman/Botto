import { describe, expect, test, vi } from "vitest";

import type { EngineState } from "../../contract/model.ts";
import { isAwake, type MenuBarState, menuBarMenu, statusLine } from "./menu.ts";

const at = (state: EngineState, more: Partial<MenuBarState> = {}): MenuBarState => ({
  botName: "Juno",
  engine: { state },
  ...more,
});
const actions = () => ({ start: vi.fn(), open: vi.fn(), pairPhone: vi.fn(), quit: vi.fn() });
const labels = (state: MenuBarState) =>
  menuBarMenu(state, actions()).map((item) => (item.type === "separator" ? "—" : item.label));

describe("the menu bar item", () => {
  test("says what the engine is doing, in the bot's name", () => {
    expect(statusLine(at("running"))).toBe("Juno is running");
    expect(statusLine(at("starting"))).toBe("Juno is starting…");
    expect(statusLine(at("stopped"))).toBe("Juno isn’t running");
    expect(statusLine(at("failed"))).toBe("Juno couldn’t start");
  });

  test("is awake only while the engine runs", () => {
    expect(isAwake(at("running"))).toBe(true);
    for (const state of ["starting", "stopped", "failed"] as const) expect(isAwake(at(state))).toBe(false);
  });

  test("holds the status, Open Botto, pairing and Quit, and no Sleep, Restart or log", () => {
    expect(labels(at("running"))).toEqual(["Juno is running", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
    expect(menuBarMenu(at("running"), actions())[0]).toMatchObject({ enabled: false });
  });

  test("offers another phone once one is paired", () => {
    expect(labels(at("running", { pairedPhone: true }))).toContain("Pair Another Phone…");
    expect(labels(at("running", { pairedPhone: false }))).toContain("Pair a Phone…");
  });

  test("offers the window's own fix when the engine isn't running", () => {
    expect(labels(at("stopped"))).toEqual(["Juno isn’t running", "Start", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
    expect(labels(at("failed"))).toEqual(["Juno couldn’t start", "Try Again", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
  });

  test("leaves a held port to the window, which explains it", () => {
    for (const kind of ["leftoverEngine", "otherApp"] as const) {
      expect(labels(at("failed", { engine: { state: "failed", portHolder: { kind } } }))).not.toContain("Try Again");
    }
  });

  test("each item does what it says", () => {
    const calls = actions();
    const items = menuBarMenu(at("failed"), calls);
    const click = (id: string) => (items.find((item) => item.id === id)?.click as () => void)();
    click("start");
    click("open");
    click("pair-phone");
    click("quit");
    expect(calls.start).toHaveBeenCalledOnce();
    expect(calls.open).toHaveBeenCalledOnce();
    expect(calls.pairPhone).toHaveBeenCalledOnce();
    expect(calls.quit).toHaveBeenCalledOnce();
  });
});
