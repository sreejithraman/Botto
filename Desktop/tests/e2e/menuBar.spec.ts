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

test("says how the bot is, and offers the window's fix when the engine is down", async ({ app }) => {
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

test("Open Botto opens the window again after it was closed", async ({ app, page }) => {
  await expect(home(page)).toBeVisible();
  await page.close();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(0);
  // Closing the window left Botto, and its menu bar item, running.
  await expect.poll(() => app.evaluate(() => (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.tray.isDestroyed())).toBe(false);
  const opened = app.waitForEvent("window");
  await chooseFromMenuBar(app, "open");
  await expect(home(await opened)).toBeVisible();
});

test("Pair a Phone… opens pairing, and offers another phone once one is paired", async ({ app, page }) => {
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

test.describe("Pair a Phone… during first run", () => {
  test.use({ fakeSeed: "fresh" });

  test("waits for first run to end, then opens pairing", async ({ app, page }) => {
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
});

test.describe("Quit Botto", () => {
  test.use({ fakeSeed: "bot" });

  test("saves waiting prose first, then quits", async ({ app, page }, testInfo) => {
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
    // The text hasn't saved by itself yet, so only Quit can save it. The app may be gone before the call returns.
    void app
      .evaluate((_electron, text) => {
        const fake = (globalThis as unknown as { bottoFake: { brain: { memoryMarkdown: string } } }).bottoFake;
        if (fake.brain.memoryMarkdown === text) throw new Error("The edit saved before Quit; this test proves nothing.");
        (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar!.menu().getMenuItemById("quit")!.click();
      }, "- Planning a trip to Porto in May.")
      .catch(() => undefined);
    await closed;
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(record, "utf8")).toBe("- Planning a trip to Porto in May.");
  });
});
