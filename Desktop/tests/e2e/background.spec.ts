// Test and proof launches stay out of the person's way on macOS (W140), and a normal launch still comes forward.
import type { ElectronApplication } from "@playwright/test";

import type { MenuBarItem } from "../../src/main/menuBar/index.ts";

import { chooseFromMenuBar, closeBotto, expect, launchBotto, tabTo, test } from "./fixtures.ts";

/**
 * What Electron says about the main window or the preview, and whether Botto shows in the Dock. Not `isVisible()`:
 * on macOS it follows the window server's occlusion state, which a test runner's display can report either way.
 * The page's own `visibilityState` is checked instead.
 */
function windowState(app: ElectronApplication, which: "main" | "preview") {
  return app.evaluate(({ app, BrowserWindow }, which) => {
    const window = BrowserWindow.getAllWindows().find((each) => each.webContents.getURL().startsWith("botto-preview:") === (which === "preview"));
    if (!window) return undefined;
    return { opacity: window.getOpacity(), focused: window.isFocused(), inDock: app.dock?.isVisible() };
  }, which);
}

const unseen = { opacity: 0, focused: false, inDock: false };
/** Whether the menu bar item is a real status item in the menu bar, once it's up. */
const inMenuBar = (app: ElectronApplication) =>
  app.evaluate(({ Tray }) => {
    const item = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar;
    return item === undefined ? undefined : item.tray instanceof Tray;
  });

/** How often Botto became the active app since it was ready, before its first window. */
const activations = (app: ElectronApplication) => app.evaluate(() => (globalThis as { bottoActivations?: () => number }).bottoActivations?.());

test.skip(process.platform !== "darwin", "Background launches keep out of the way on macOS only.");

test.describe("a background launch", () => {
  test.use({ fakeSeed: "rich", background: true });

  test("draws its windows unseen, never focused, and keeps keyboard focus working", { tag: "@macos" }, async ({ app, page }) => {
    await expect.poll(() => windowState(app, "main")).toEqual(unseen);
    expect(await activations(app)).toBe(0);
    // The renderer still counts as shown and focused, so keyboard focus and visibility work as for a person.
    expect(await page.evaluate(() => ({ visibility: document.visibilityState, focus: document.hasFocus() }))).toEqual({ visibility: "visible", focus: true });
    const kitchen = page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Spaces" }).getByRole("button", { name: "Kitchen redo", exact: true });
    await tabTo(page, kitchen);
    await page.keyboard.press("Enter");
    const room = page.getByRole("main", { name: "Kitchen redo" });
    await expect(room.getByRole("list", { name: "Messages" })).toBeVisible();

    // A preview opens the same way.
    const opened = app.waitForEvent("window");
    await room.getByRole("button", { name: "Preview quote-totals.csv" }).first().click();
    const preview = await opened;
    await expect(preview.getByRole("table")).toContainText("Laminate");
    await expect.poll(() => windowState(app, "preview")).toEqual(unseen);
    expect(await preview.evaluate(() => document.visibilityState)).toBe("visible");

    // The app menu and the menu bar item bring the window back without focusing it.
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("settings")?.click());
    await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
    // The menu bar item works, but never reaches the person's menu bar.
    await expect.poll(() => inMenuBar(app)).toBe(false);
    await chooseFromMenuBar(app, "open");
    await expect.poll(() => windowState(app, "main")).toEqual(unseen);
    expect(await activations(app)).toBe(0);
  });
});

test("a normal launch shows its window focused, with Botto in the Dock", { tag: "@macos" }, async ({}, testInfo) => {
  test.skip(!process.env["CI"] && process.env["BOTTO_E2E_FOREGROUND"] !== "1", "Takes focus: runs in CI, or locally with BOTTO_E2E_FOREGROUND=1.");
  const app = await launchBotto({ service: "fake", fakeSeed: "default", engine: undefined, userData: testInfo.outputPath("user-data"), background: false });
  try {
    await expect.poll(() => windowState(app, "main"), { timeout: 15_000 }).toEqual({ opacity: 1, focused: true, inDock: true });
    await expect.poll(() => inMenuBar(app)).toBe(true);
    const page = await app.firstWindow();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("visible");
    expect(await activations(app)).toBeUndefined();
  } finally {
    await closeBotto(app);
  }
});
