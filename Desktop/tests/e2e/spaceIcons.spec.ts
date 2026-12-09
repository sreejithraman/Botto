// Space icons on the fake (W50, W6-D9 option d): the rail, sidebar rows and a
// Space's header show each Space's sanitized icon or first letter, Main keeps
// the bot's face, and Change icon saves a tile colour and a glyph through
// `setSpaceIcon`. A change from another client shows at once.
import type { ElectronApplication, Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";

import type { Space, SpaceIcon } from "@botto/core/contract";
import type { FakeBottoService } from "@botto/core/fake";
import { expect, shootThemes, test, withFake } from "./fixtures.ts";

const catalog = JSON.parse(
  readFileSync(new URL("../../../Sources/BottoCore/Resources/SpaceGlyphs.json", import.meta.url), "utf8"),
) as { id: string; label: string; svg: string }[];

// Pip's first drawing of a torii gate (W6-D9's Japan trip), as the drawing layer would store it.
const torii: SpaceIcon = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5Q12 7 21 4.5V7.5Q19.5 8 18 8.5L19.5 21H15.5L14.5 13H9.5L8.5 21H4.5L6 8.5Q4.5 8 3 7.5Z"/></svg>',
  color: "#C24F76",
  origin: "auto",
};

/** Puts an icon on a Space as the host holds it, bypassing the service's own checks. */
function hostIcon(app: ElectronApplication, spaceId: string, icon: unknown) {
  return withFake(
    app,
    (fake, [id, value]: [string, SpaceIcon]) =>
      (fake as unknown as { updateSpace(id: string, fields: Partial<Space>): void }).updateSpace(id, { icon: value }),
    [spaceId, icon],
  );
}

const aside = (page: Page) => page.getByRole("complementary", { name: "Sidebar" });
const sidebar = (page: Page) => page.getByRole("navigation", { name: "Spaces" });
const row = (page: Page, name: string) => sidebar(page).getByRole("button", { name, exact: true });
const tileIn = (row: Locator) => row.locator(".b-space-icon");
const settled = (page: Page) =>
  expect.poll(() => aside(page).evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
const picker = (page: Page) => page.getByRole("dialog", { name: "Change icon" });
const header = (page: Page) => page.locator(".b-space-header");

test("shows each Space's icon or letter, and changes it with a colour and a glyph", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await hostIcon(app, "thread-lisbon", torii);
  // An icon that fails the sanitizer shows the Space's letter, and nothing of it reaches the page.
  await hostIcon(app, "thread-taxes", { ...torii, svg: '<svg viewBox="0 0 24 24"><script>window.pwned=1</script><path d="M3 3h18"/></svg>' });

  // The rail: the Main Space keeps the bot's face; Lisbon trip shows Pip's drawing on its own colour.
  const main = row(page, "Pip, Main Space");
  await expect(main.locator(".b-space-icon")).toHaveCount(0);
  await expect(main.locator(".b-face, canvas, img, svg").first()).toBeVisible();
  const lisbon = row(page, "Lisbon trip");
  await expect(tileIn(lisbon)).toHaveAttribute("data-space-icon", "drawn");
  await expect(tileIn(lisbon)).toHaveCSS("background-color", "rgb(194, 79, 118)");
  await expect(tileIn(lisbon).locator("path")).toHaveAttribute("fill", "none");

  // Open, the rail fills the open Space's drawing, and its header wears the icon as a badge on the face.
  await lisbon.click();
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await expect(tileIn(lisbon).locator("path")).toHaveAttribute("fill", "currentColor");
  const badge = header(page).getByRole("button", { name: "Change icon for Lisbon trip" });
  await expect(badge.locator(".b-space-icon")).toHaveAttribute("data-space-icon", "drawn");
  await shootThemes(page, testInfo, "01-rail-drawn-selected");

  // The open sidebar: drawings and letters, each on its colour; the open row is marked, not filled.
  await aside(page).getByRole("button", { name: /^Show sidebar/u }).click();
  await settled(page);
  await expect(tileIn(lisbon).locator("path")).toHaveAttribute("fill", "none");
  const garden = row(page, "Garden plan, needs you, unread");
  await expect(tileIn(garden)).toHaveAttribute("data-space-icon", "letter");
  await expect(tileIn(garden)).toHaveText("G");
  // The fallback colour is the one BottoCore derives from the ID.
  await expect(tileIn(garden)).toHaveCSS("background-color", "rgb(201, 133, 22)");
  const taxes = row(page, "Tax documents");
  await expect(tileIn(taxes)).toHaveAttribute("data-space-icon", "letter");
  await expect(tileIn(taxes)).toHaveText("T");
  expect(await page.evaluate(() => (window as { pwned?: number }).pwned)).toBeUndefined();
  await expect(page.locator("script:not([src]), foreignObject, image")).toHaveCount(0);
  await shootThemes(page, testInfo, "02-sidebar-icons");

  // Garden plan's header shows its letter; the badge opens Change icon.
  await garden.click();
  await expect(page).toHaveTitle("Garden plan – Botto");
  const gardenBadge = header(page).getByRole("button", { name: "Change icon for Garden plan" });
  await expect(gardenBadge).toHaveText("G");
  await gardenBadge.click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByText("Shows its first letter")).toBeVisible();
  const colours = picker(page).getByRole("group", { name: "Tile colour" });
  const glyphs = picker(page).getByRole("group", { name: "Pick a glyph" });
  await expect(glyphs.getByRole("button")).toHaveCount(80);
  await expect(colours.getByRole("button", { name: "Amber" })).toHaveAttribute("aria-pressed", "true");

  // A colour picked for a letter waits for the glyph; nothing is saved yet.
  const saved = () => withFake(app, async (fake) => (await fake.snapshot()).spaces.find((space) => space.id === "thread-garden")?.icon);
  await colours.getByRole("button", { name: "Sage" }).click();
  await expect(colours.getByRole("button", { name: "Sage" })).toHaveAttribute("aria-pressed", "true");
  expect(await saved()).toBeUndefined();

  // Keyboard: the glyph grid is one Tab stop that the arrow keys move through.
  await glyphs.getByRole("button", { name: "House" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(glyphs.getByRole("button", { name: "Chef hat" })).toBeFocused();
  await expect(glyphs.getByRole("button", { name: "Chef hat" })).toHaveAttribute("tabindex", "0");
  await expect(glyphs.getByRole("button", { name: "House" })).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("ArrowUp");
  await expect(glyphs.getByRole("button", { name: "Chef hat" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(glyphs.locator("button:focus")).not.toHaveAttribute("aria-label", "Chef hat");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");

  // The glyph saves at once, as chosen, in the waiting colour: header and sidebar follow the service.
  await expect.poll(saved).toMatchObject({ color: "#3F8A68", origin: "chosen" });
  await expect(glyphs.getByRole("button", { name: "Chef hat" })).toHaveAttribute("aria-pressed", "true");
  await expect(picker(page).getByText("Chosen by you")).toBeVisible();
  await expect(gardenBadge.locator(".b-space-icon")).toHaveAttribute("data-space-icon", "drawn");
  await expect(tileIn(row(page, "Garden plan, needs you, unread").or(row(page, "Garden plan, needs you")))).toHaveAttribute("data-space-icon", "drawn");
  await picker(page).locator(".b-sheet__body").evaluate((body) => body.scrollTo(0, 0));
  await shootThemes(page, testInfo, "03-picker-chosen", picker(page));
  await shootThemes(page, testInfo, "04-picker-window");

  // Recolouring a saved icon saves it again.
  await colours.getByRole("button", { name: "Plum" }).click();
  await expect.poll(saved).toMatchObject({ color: "#85558F", origin: "chosen" });

  // Another client picks a glyph: the open picker, the header and the sidebar show it live.
  const book = catalog.find((glyph) => glyph.id === "book-open")!.svg;
  await withFake(app, (fake, svg: string) => fake.setSpaceIcon("thread-garden", { svg, color: "#2B7C8C", origin: "chosen" }), book);
  await expect(glyphs.getByRole("button", { name: "Book" })).toHaveAttribute("aria-pressed", "true");
  await expect(colours.getByRole("button", { name: "Teal" })).toHaveAttribute("aria-pressed", "true");
  await expect(gardenBadge.locator(".b-space-icon")).toHaveCSS("background-color", "rgb(43, 124, 140)");

  // Done closes and returns focus to the badge.
  await picker(page).getByRole("button", { name: "Done" }).click();
  await expect(picker(page)).toBeHidden();
  await expect(gardenBadge).toBeFocused();
  await shootThemes(page, testInfo, "05-space-chosen-glyph");

  // The Main Space keeps the bot's face, with no badge.
  await row(page, "Pip, Main Space").click();
  await expect(header(page).locator(".b-space-header__badge")).toHaveCount(0);

  // Home: a Space card's menu offers Change icon… too, but not the Main Space's.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await page.getByRole("button", { name: "Actions for Pip" }).click();
  await expect(page.getByRole("menuitem", { name: "Change icon…" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Actions for Tax documents" }).click();
  await page.getByRole("menuitem", { name: "Change icon…" }).click();
  await expect(picker(page).getByText("Tax documents")).toBeVisible();
  await expect(picker(page).locator(".b-icon-picker__preview .b-space-icon")).toHaveText("T");
  await expect(picker(page).getByText("Shows its first letter")).toBeVisible();
  await picker(page).getByRole("button", { name: "Close" }).click();
  await expect(picker(page)).toBeHidden();
});

test("shows the same letter fallback in the rail and picker for a bad icon colour, then saves a glyph", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await hostIcon(app, "thread-lisbon", { ...torii, color: "url(data:image/png;base64,)" });
  const lisbon = row(page, "Lisbon trip");
  await expect(tileIn(lisbon)).toHaveText("L");
  const fallback = "rgb(194, 79, 118)";
  await expect(tileIn(lisbon)).toHaveCSS("background-color", fallback);
  await lisbon.click();
  await header(page).getByRole("button", { name: "Change icon for Lisbon trip" }).click();
  const sheet = picker(page);
  const preview = sheet.locator(".b-icon-picker__preview .b-space-icon");
  await expect(preview).toHaveText("L");
  await expect(preview).toHaveCSS("background-color", fallback);
  await expect(sheet.getByText("Shows its first letter")).toBeVisible();

  await sheet.getByRole("button", { name: "Teal" }).click();
  await expect(preview).toHaveCSS("background-color", "rgb(43, 124, 140)");
  await withFake(app, (fake) => fake.failNext("setSpaceIcon", { code: "failed", message: "Could not save the icon." }));
  await sheet.getByRole("button", { name: "House" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Could not save the icon.");
  await expect(preview).toHaveText("L");
  await sheet.getByRole("button", { name: "House" }).click();
  await expect(sheet.getByRole("alert")).toBeHidden();
  await expect(tileIn(lisbon)).toHaveAttribute("data-space-icon", "drawn");
  await expect(tileIn(lisbon)).toHaveCSS("background-color", "rgb(43, 124, 140)");
});

test("keeps the picker closed when an engine problem sends the user to Settings", async ({ app, page }) => {
  await row(page, "Lisbon trip").click();
  await header(page).getByRole("button", { name: "Change icon for Lisbon trip" }).click();
  await expect(picker(page)).toBeVisible();
  await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
  await expect(picker(page)).toBeHidden();
  await page.getByRole("button", { name: "Open Settings" }).click();
  await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
  await expect(picker(page)).toBeHidden();
});

test("a pending save in one Space does not carry into another Space's picker", { tag: "@macos" }, async ({ app, page }) => {
  const pending = await app.evaluateHandle(() => {
    const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
    const save = fake.setSpaceIcon.bind(fake);
    const started = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    fake.setSpaceIcon = async (id, icon) => {
      fake.setSpaceIcon = save;
      started.resolve();
      await released.promise;
      await save(id, icon);
    };
    return { started: started.promise, release: () => released.resolve() };
  });
  try {
    await row(page, "Lisbon trip").click();
    await header(page).getByRole("button", { name: "Change icon for Lisbon trip" }).click();
    await picker(page).getByRole("button", { name: "House" }).click();
    await pending.evaluate(({ started }) => started);
    await picker(page).getByRole("button", { name: "Done" }).click();
    await page.keyboard.press("ControlOrMeta+Shift+H");
    await page.getByRole("button", { name: "Actions for Tax documents" }).click();
    await page.getByRole("menuitem", { name: "Change icon…" }).click();

    await expect(picker(page).locator(".b-icon-picker__preview").locator(".b-space-icon")).toHaveText("T");
    await picker(page).getByRole("button", { name: "Chef hat" }).click();
    await expect.poll(() => withFake(app, async (fake) =>
      (await fake.snapshot()).spaces.find(({ id }) => id === "thread-taxes")?.icon?.origin)).toBe("chosen");
  } finally {
    await pending.evaluate(({ release }) => release());
    await pending.dispose();
  }
});
