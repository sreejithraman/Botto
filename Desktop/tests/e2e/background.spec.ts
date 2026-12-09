// Test and proof launches stay out of the person's way on macOS (W140), and a normal launch still comes forward.
import type { ElectronApplication } from "@playwright/test";

import { chooseFromMenuBar, closeBotto, expect, launchBotto, tabTo, test } from "./fixtures.ts";

/** What Electron says about the main window or the preview, and whether Botto shows in the Dock. */
function windowState(app: ElectronApplication, which: "main" | "preview") {
  return app.evaluate(({ app, BrowserWindow }, which) => {
    const window = BrowserWindow.getAllWindows().find((each) => each.webContents.getURL().startsWith("botto-preview:") === (which === "preview"));
    if (!window) return undefined;
    return { visible: window.isVisible(), opacity: window.getOpacity(), focused: window.isFocused(), inDock: app.dock?.isVisible() };
  }, which);
}

const unseen = { visible: true, opacity: 0, focused: false, inDock: false };

test.skip(process.platform !== "darwin", "Background launches keep out of the way on macOS only.");

test.describe("a background launch", () => {
  test.use({ fakeSeed: "rich", background: true });

  test("draws its windows unseen, never focused, and keeps keyboard focus working", { tag: "@macos" }, async ({ app, page }) => {
    await expect.poll(() => windowState(app, "main")).toEqual(unseen);
    // Count every time Botto becomes the active app from here on.
    await app.evaluate(({ app }) => {
      const counter = globalThis as { activations?: number };
      counter.activations = 0;
      app.on("did-become-active", () => void (counter.activations! += 1));
    });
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
    await chooseFromMenuBar(app, "open");
    await expect.poll(() => windowState(app, "main")).toEqual(unseen);
    expect(await app.evaluate(() => (globalThis as { activations?: number }).activations)).toBe(0);
  });
});

test("a normal launch shows its window focused, with Botto in the Dock", { tag: "@macos" }, async ({}, testInfo) => {
  test.skip(!process.env["CI"] && process.env["BOTTO_E2E_FOREGROUND"] !== "1", "Takes focus: runs in CI, or locally with BOTTO_E2E_FOREGROUND=1.");
  const app = await launchBotto({ service: "fake", fakeSeed: "default", engine: undefined, userData: testInfo.outputPath("user-data"), background: false });
  try {
    await expect.poll(() => windowState(app, "main"), { timeout: 15_000 }).toEqual({ visible: true, opacity: 1, focused: true, inDock: true });
  } finally {
    await closeBotto(app);
  }
});
