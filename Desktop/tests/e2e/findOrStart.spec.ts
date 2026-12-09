// The find-or-start field (W9), by keyboard alone, in the design system's
// gallery: it finds Spaces by name and by what was said, finds the bot's
// files, and starts a Space on Return. W26 mounts it at the top of the
// sidebar; the gallery's sample Spaces stand in for the service here.
import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures.ts";

const gallery = "botto-app://app/ui-gallery.html";

async function open(page: Page): Promise<Locator> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(gallery);
  const block = page.locator("#find");
  await block.scrollIntoViewIfNeeded();
  return block;
}

/** The block, with its results showing, in light and dark. */
async function shoot(page: Page, block: Locator, testInfo: TestInfo, name: string): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
    await page.waitForTimeout(150);
    const box = await block.boundingBox();
    await page.screenshot({
      path: testInfo.outputPath(`${name}-${theme}.png`),
      animations: "disabled",
      clip: { x: box!.x, y: box!.y, width: box!.width, height: box!.height + 360 },
    });
  }
  await page.evaluate(() => delete document.documentElement.dataset["theme"]);
}

test("typing a new name and Return starts a Space; a Space's own name opens it", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  const block = await open(page);
  const field = block.getByRole("combobox", { name: "Find or start a Space" }).first();
  const results = block.getByRole("listbox", { name: "Spaces and files" });
  const last = block.getByRole("status", { name: "Last choice" });
  await field.focus();
  await page.keyboard.type("Garden");
  await expect(results.getByRole("option")).toHaveText([/Start “Garden”/u]);
  await expect(results.getByRole("option", { selected: true })).toContainText("Start “Garden”");
  await expect(field).toHaveAccessibleDescription(/to start/u);
  await shoot(page, block, testInfo, "find-new-space");
  await page.keyboard.press("Enter");
  await expect(last).toHaveText("Opened Garden. Started here: 1.");
  await expect(field).toHaveValue("");

  // The new Space is a Space now: its name opens it instead of starting another.
  await page.keyboard.type("garden");
  await expect(results.getByRole("option", { name: /Start/u })).toHaveCount(0);
  await expect(results.getByRole("option", { selected: true })).toContainText("Garden");
  await page.keyboard.press("Enter");
  await expect(last).toHaveText("Opened Garden. Started here: 1.");
});

test("finds a Space by what was said in it, and a file by its name", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  const block = await open(page);
  const field = block.getByRole("combobox", { name: "Find or start a Space" }).first();
  const results = block.getByRole("listbox", { name: "Spaces and files" });
  const last = block.getByRole("status", { name: "Last choice" });
  await field.focus();

  // A word from a Space's latest message.
  await page.keyboard.type("ryokan");
  await expect(results.getByRole("option")).toHaveText([/Start “ryokan”/u, /Japan trip.*ryokan/u]);
  await expect(block.getByRole("status").filter({ hasText: "1 Space and 0 files match." }).first()).toBeAttached();
  await page.keyboard.press("ArrowDown");
  await expect(results.getByRole("option", { selected: true })).toContainText("Japan trip");
  await expect(field).toHaveAccessibleDescription(/to open Japan trip/u);
  await shoot(page, block, testInfo, "find-space-hit");
  await page.keyboard.press("Enter");
  await expect(last).toHaveText("Opened Japan trip. Started here: 0.");
  // The same words again start fresh: Return would start "ryokan", not reopen the Space picked before.
  await page.keyboard.type("ryokan");
  await expect(results.getByRole("option", { selected: true })).toContainText("Start “ryokan”");
  await page.keyboard.press("Escape");

  // A file the bot made.
  await page.keyboard.type("kyoto");
  await expect(results.getByRole("option")).toHaveText([/Start “kyoto”/u, /Kyoto itinerary\.md/u]);
  await page.keyboard.press("ArrowDown");
  await expect(results.getByRole("option", { selected: true })).toContainText("Kyoto itinerary.md");
  await shoot(page, block, testInfo, "find-file-hit");
  await page.keyboard.press("Enter");
  await expect(last).toHaveText("Previewed Kyoto itinerary.md. Started here: 0.");

  // Arrow keys wrap; Escape clears; archived Spaces are found and say so.
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("errands");
  await page.keyboard.press("ArrowUp");
  await expect(results.getByRole("option", { selected: true })).toContainText("Old errands");
  await expect(results.getByRole("option", { selected: true })).toContainText("Archived");
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue("");
  await expect(results).toHaveCount(0);

  // The results close when focus leaves, and come back with it; the text stays.
  await page.keyboard.type("kyoto");
  await expect(results).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(results).toHaveCount(0);
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await field.focus();
  await expect(results.getByRole("group", { name: "Files" }).getByRole("option")).toHaveText([/Kyoto itinerary\.md/u]);
});

test("the sidebar's compact field works the same way", async ({ page }, testInfo) => {
  const block = await open(page);
  const field = block.getByRole("combobox", { name: "Find or start a Space" }).last();
  await expect(field).toHaveAttribute("placeholder", "Find or start a Space");
  await field.focus();
  await page.keyboard.type("quote");
  const results = block.getByRole("listbox", { name: "Spaces and files" });
  await expect(results.getByRole("option")).toHaveText([/Start “quote”/u, /Kitchen renovation/u, /Kitchen quotes\.md/u]);
  await shoot(page, block, testInfo, "find-compact");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(block.getByRole("status", { name: "Last choice" })).toHaveText("Opened Kitchen renovation. Started here: 0.");
});
