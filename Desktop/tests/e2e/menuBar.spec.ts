// The menu bar item on the fake (W16-D1, option C): the bot's status and its
// fix, Open Botto after the window has closed, pairing a first or another
// phone, and Quit saving waiting prose first. Its menu is native, so the tests
// read and choose its items in the main process, as macOS would.
import type { ElectronApplication, Page } from "@playwright/test";

import type { MenuBarItem } from "../../src/main/menuBar/index.ts";
import { chooseFromMenuBar, expect, menuBarLabels, tabTo, test, withFake } from "./fixtures.ts";

test.skip(process.platform !== "darwin", "The menu bar item is macOS's.");

/** Whether the face the menu bar item shows is the awake one. */
const awake = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.face() === "awake");

const home = (page: Page) => page.getByRole("main", { name: "Home" });

test("says how the bot is, and offers the window's fix when the engine is down", { tag: "@macos" }, async ({ app }) => {
  await expect.poll(() => menuBarLabels(app)).toEqual(["Pip is running", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
  expect(await awake(app)).toBe(true);
  // The status is a line to read, not an item to choose.
  expect(await app.evaluate(() => (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.menu().items[0]?.enabled)).toBe(false);

  await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
  await expect.poll(() => menuBarLabels(app)).toEqual(["Pip couldn’t start", "Try Again", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
  expect(await awake(app)).toBe(false);
  await chooseFromMenuBar(app, "start");
  await expect.poll(() => awake(app)).toBe(true);
  await expect.poll(async () => (await menuBarLabels(app))?.[0]).toBe("Pip is running");

  // Something else on the engine's port: the window explains it, so the menu only leads there.
  await withFake(app, (fake) => fake.holdEnginePort({ kind: "otherApp", app: "Other" }));
  await expect.poll(() => menuBarLabels(app)).toEqual(["Pip couldn’t start", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
});

test("Open Botto opens the window again after it was closed", { tag: "@macos" }, async ({ app, page }) => {
  await expect(home(page)).toBeVisible();
  await expect.poll(() => menuBarLabels(app)).toContain("Open Botto");
  const [opened] = await Promise.all([
    app.waitForEvent("window"),
    app.evaluate(async ({ app: electronApp, BrowserWindow }) => {
      // The tray probe sent just after the last window closed timed out in CI.
      // Keep this inspector call in flight across the close.
      const closed = new Promise<void>((resolve) => electronApp.once("window-all-closed", resolve));
      BrowserWindow.getAllWindows()[0]!.close();
      await closed;
      await new Promise<void>((resolve) => setImmediate(resolve));

      if (BrowserWindow.getAllWindows().length !== 0) throw new Error("Botto still has a window open.");
      const menuBar = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar;
      if (!menuBar || menuBar.tray.isDestroyed()) throw new Error("The menu bar item disappeared when the window closed.");
      const open = menuBar.menu().getMenuItemById("open");
      if (!open?.enabled) throw new Error("The menu bar item has no Open Botto to choose.");
      open.click();
    }),
  ]);
  await expect(home(opened)).toBeVisible();
});

test("Pair a Phone… opens pairing, and offers another phone once one is paired", { tag: "@macos" }, async ({ app, page }) => {
  await expect(home(page)).toBeVisible();
  await expect.poll(() => menuBarLabels(app)).toContain("Pair a Phone…");
  await chooseFromMenuBar(app, "pair-phone");
  await expect(page).toHaveTitle("Pair a phone – Botto");
  await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
  await expect.poll(() => menuBarLabels(app)).toContain("Pair Another Phone…");
  // The window still says the last phone paired; Pair Another Phone… brings a fresh code there.
  await expect(page.getByRole("heading", { level: 1, name: "Pip is on your phone now" })).toBeVisible();
  await chooseFromMenuBar(app, "pair-phone");
  await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
});

test("Pair a Phone… over an expired code brings a fresh one, and leaves a working one alone", { tag: "@macos" }, async ({ app, page }) => {
  await expect(home(page)).toBeVisible();
  await withFake(app, (fake) => fake.setPairingLifetime(1_500));
  await chooseFromMenuBar(app, "pair-phone");
  await expect(page.getByText("This code expired.")).toBeVisible({ timeout: 4_000 });
  await withFake(app, (fake) => fake.setPairingLifetime(5 * 60_000));
  await chooseFromMenuBar(app, "pair-phone");
  const code = page.getByRole("img", { name: "Phone pairing code" });
  await expect(code).toBeVisible();
  const timer = page.getByRole("timer");
  await expect(timer).toHaveText(/^Expires in [45]:\d\d · works once$/u);
  // A working code stays: choosing again doesn't replace it. Settings next, so once the window
  // shows it, the window has handled the earlier Pair a Phone… too.
  const before = await withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "pairPhone").length);
  await chooseFromMenuBar(app, "pair-phone");
  await app.evaluate(({ BrowserWindow }, channel) => BrowserWindow.getAllWindows()[0]!.webContents.send(channel, "settings"), "botto:menu-command");
  await expect(page).toHaveTitle(/^Settings/u);
  expect(await withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "pairPhone").length)).toBe(before);
});

test.describe("Pair a Phone… during first run", () => {
  test.use({ fakeSeed: "fresh" });

  test("waits for first run to end, then opens pairing", { tag: "@macos" }, async ({ app, page }) => {
    const name = page.getByRole("textbox", { name: "Your bot’s name" });
    await expect(name).toBeFocused();
    await expect.poll(() => menuBarLabels(app)).toContain("Pair a Phone…");
    await chooseFromMenuBar(app, "pair-phone");
    // Nothing acts for a bot that isn't set up: first run stays.
    await expect(name).toBeVisible();
    await page.keyboard.type("Juno");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Juno needs a brain" })).toBeVisible();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page).toHaveTitle("Pair a phone – Botto");
    await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  });

  test("gives way to a newer Settings…", { tag: "@macos" }, async ({ app, page }) => {
    await expect(page.getByRole("textbox", { name: "Your bot’s name" })).toBeFocused();
    await expect.poll(() => menuBarLabels(app)).toContain("Pair a Phone…");
    await chooseFromMenuBar(app, "pair-phone");
    await app.evaluate(({ BrowserWindow }, channel) => BrowserWindow.getAllWindows()[0]!.webContents.send(channel, "settings"), "botto:menu-command");
    // Settings was the newer ask, so the waiting pairing is dropped: first run ends on Home.
    const name = page.getByRole("textbox", { name: "Your bot’s name" });
    await expect(name).toBeVisible();
    await name.focus();
    await page.keyboard.type("Juno");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(home(page)).toBeVisible();
    // A waiting pairing would open in the effect after Home first shows, so let effects run first.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 300)))));
    await expect(home(page)).toBeVisible();
    expect(await page.title()).not.toBe("Pair a phone – Botto");
  });
});

test.describe("Quit Botto", () => {
  test.use({ fakeSeed: "bot" });

  test("saves waiting prose first, then quits", { tag: "@macos" }, async ({ app, page }, testInfo) => {
    await page.evaluate(() => (window.location.hash = "/bot"));
    const memory = page.getByRole("textbox", { name: "What Pip remembers" });
    await expect(memory).toBeVisible();
    // What the host holds as the app ends, written down before the process goes.
    const record = testInfo.outputPath("memory-at-quit.txt");
    await app.evaluate(({ app: electronApp }, path) => {
      const fake = (globalThis as unknown as { bottoFake: { brain: { memoryMarkdown: string } } }).bottoFake;
      electronApp.on("will-quit", () => {
        process.getBuiltinModule("node:fs").writeFileSync(path, fake.brain.memoryMarkdown);
      });
    }, record);
    await tabTo(page, memory);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("- Planning a trip to Porto in May.");
    // Quit before the pause ends: the edit saves on the way out, and nothing is asked.
    const closed = app.waitForEvent("close");
    // Quit while the text hasn't saved by itself yet, so only Quit can save it.
    const chosen = await app.evaluate((_electron, text) => {
      const fake = (globalThis as unknown as { bottoFake: { brain: { memoryMarkdown: string } } }).bottoFake;
      if (fake.brain.memoryMarkdown === text) return "saved before Quit";
      const quit = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar!.menu().getMenuItemById("quit")!;
      // After this call returns, so the app can go.
      setTimeout(() => quit.click(), 0);
      return "quit";
    }, "- Planning a trip to Porto in May.");
    expect(chosen).toBe("quit");
    await closed;
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(record, "utf8")).toBe("- Planning a trip to Porto in May.");
  });
});
