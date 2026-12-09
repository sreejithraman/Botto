// The design system's gallery: every token and component, light and dark,
// screenshotted, with its accessibility tree held to a checked-in snapshot.
import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures.ts";

const gallery = (theme: "light" | "dark") => `botto-app://app/ui-gallery.html?theme=${theme}`;

async function open(page: Page, theme: "light" | "dark"): Promise<string[]> {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(gallery(theme));
  await expect(page.getByRole("heading", { level: 1, name: "Botto design system" })).toBeVisible();
  // Let the faces' textures land before a picture is taken.
  await page.waitForTimeout(800);
  return problems;
}

for (const theme of ["light", "dark"] as const) {
  test(`renders every component in ${theme}`, { tag: "@macos" }, async ({ page }, testInfo) => {
    // The full gallery, its sections, and its window examples take 21 captures.
    test.setTimeout(60_000);
    const problems = await open(page, theme);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(theme);
    await page.screenshot({ path: testInfo.outputPath(`gallery-${theme}.png`), fullPage: true, animations: "disabled" });
    for (const id of ["colors", "type", "buttons", "fields", "marks", "faces", "looks", "needs-you", "lists", "problems", "states", "composer", "overlays", "windows"]) {
      const section = page.locator(`#${id}`);
      await section.scrollIntoViewIfNeeded();
      await section.screenshot({ path: testInfo.outputPath(`${id}-${theme}.png`), animations: "disabled" });
    }
    for (const id of ["window-home", "window-sidebar", "window-space", "window-narrow", "window-offline", "window-engine"]) {
      await page.locator(`#${id} .gallery__frame`).screenshot({ path: testInfo.outputPath(`${id}-${theme}.png`), animations: "disabled" });
    }
    expect(problems).toEqual([]);
  });
}

test("holds its accessibility tree", { tag: "@macos" }, async ({ page }) => {
  await open(page, "light");
  // Exact text snapshots; `npx playwright test --update-snapshots` rewrites them after a deliberate change.
  for (const id of ["buttons", "fields", "marks", "faces", "looks", "needs-you", "lists", "problems", "states", "composer", "overlays", "windows"]) {
    expect(await page.locator(`#${id}`).ariaSnapshot()).toMatchSnapshot(`gallery-${id}.aria.yml`);
  }
});

test("opens menus, sheets and dialogs from the keyboard, and closes them with Escape", { tag: "@macos" }, async ({ page }, testInfo) => {
  await open(page, "light");
  const overlays = page.locator("#overlays");

  const more = overlays.getByRole("button", { name: "Actions for Japan trip" });
  await more.focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menu", { name: "Actions for Japan trip" }).getByRole("menuitem", { name: "Archive" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions for Japan trip" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Rename", "Pin", "Mark as read", "Archive"]);
  await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(menu.getByRole("menuitem", { name: "Archive" })).toBeFocused();
  await overlays.screenshot({ path: testInfo.outputPath("menu-light.png") });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();

  await overlays.getByRole("button", { name: "Open a sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "Rename Space" });
  await expect(sheet).toBeVisible();
  // App shortcuts stay quiet behind a modal: the gallery's Space window doesn't go Home.
  const spaceWindow = page.locator("#window-space");
  await page.keyboard.press("Meta+Shift+H");
  await expect(spaceWindow.getByRole("heading", { level: 1, name: "Kitchen renovation" })).toBeAttached();
  await expect(sheet.getByRole("textbox", { name: "Name" })).toHaveValue("Kitchen renovation");
  await page.screenshot({ path: testInfo.outputPath("sheet-light.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await page.keyboard.press("Meta+Shift+H");
  await expect(spaceWindow.getByRole("heading", { level: 1, name: "Kitchen renovation" })).toHaveCount(0);

  await overlays.getByRole("button", { name: "Open a dialog" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Archive Japan trip?" });
  await expect(dialog).toContainText("You can bring it back from Archived.");
  await page.screenshot({ path: testInfo.outputPath("dialog-light.png"), animations: "disabled" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // A toast with Undo stays until it's used or closed, so the keyboard can reach it.
  await overlays.getByRole("button", { name: "Show a toast" }).click();
  const live = page.getByRole("status").filter({ has: page.getByRole("button", { name: "Dismiss" }) });
  await expect(live).toBeVisible();
  await page.waitForTimeout(4_500);
  await expect(live.getByRole("button", { name: "Undo" })).toBeVisible();
  await live.getByRole("button", { name: "Dismiss" }).click();
  await expect(live).toHaveCount(0);

});

test("answers a Needs-you card once, and keeps a typed answer that may not have arrived", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
  await open(page, "light");
  const cards = page.locator("#needs-you");
  const approval = cards.getByRole("article", { name: "Run a script to compare the quotes?" });
  const allow = approval.getByRole("button", { name: "Allow once" });
  await allow.click();
  // While the answer is on its way, no second answer can start.
  await expect(allow).toHaveAttribute("aria-busy", "true");
  await expect(approval.getByRole("button", { name: "Don’t allow" })).toBeDisabled();
  // Once it goes through, the card stays closed: no second answer.
  await expect(approval.getByRole("status")).toHaveText("Answer sent.");
  await expect(approval.getByRole("status")).toBeFocused();
  await expect(allow).not.toHaveAttribute("aria-busy");
  await expect(approval.getByRole("button", { name: "Allow once" })).toBeDisabled();
  await expect(approval.getByRole("button", { name: "Don’t allow" })).toBeDisabled();

  const question = cards.getByRole("article", { name: "Which budget should I plan around?" });
  const field = question.getByRole("textbox", { name: "Your answer to: Which budget should I plan around?" });
  await field.fill("Keep it under $20k");
  await field.press("Enter");
  await expect(question.getByRole("alert")).toHaveText(
    "Your answer may not have arrived. Open the Space to check before answering again.",
  );
  await expect(field).toHaveValue("Keep it under $20k");
  // Focus returns to the field once it's enabled again.
  await expect(field).toBeFocused();
});

test("keeps keyboard focus visible", async ({ page }) => {
  await open(page, "light");
  await page.locator("#buttons").getByRole("button", { name: "Try again" }).focus();
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement;
    const style = getComputedStyle(active);
    return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), name: active.textContent };
  });
  // The ring is 2.5px; Chromium rounds it to whole device pixels, so a 1x display draws 2px.
  expect(outline).toMatchObject({ style: "solid", name: "Start" });
  expect(outline.width).toBeGreaterThanOrEqual(2);
});

test("draws its text in the bundled Allo, from the app itself", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fonts.push(request.url());
  });
  await open(page, "light");
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map((face) => `${face.family.replace(/"/gu, "")} ${face.status}`);
  });
  expect(faces).toEqual(expect.arrayContaining(["Allo Display loaded", "Allo Text loaded"]));
  expect(fonts.length).toBeGreaterThan(0);
  for (const url of fonts) expect(url).toMatch(/^botto-app:\/\/app\/assets\/AlloVariable-[\w-]+\.woff2$/u);
  const heading = await page
    .getByRole("heading", { level: 1, name: "Botto design system" })
    .evaluate((node) => getComputedStyle(node).fontFamily);
  expect(heading).toMatch(/^"Allo Display"/u);
  const body = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(body).toMatch(/^"Allo Text"/u);
  // The two families are the one file at two roundnesses, so they draw differently.
  const samples = page.locator("#type .gallery__face-sample");
  await samples.first().scrollIntoViewIfNeeded();
  const [display, text] = await Promise.all([samples.nth(0).screenshot(), samples.nth(1).screenshot()]);
  expect(display.equals(text)).toBe(false);
  // Counts, keyboard hints and row times line their figures up.
  for (const selector of [".b-count", ".b-kbd", ".b-row__trailing"]) {
    expect(await page.locator(selector).first().evaluate((node) => getComputedStyle(node).fontVariantNumeric)).toBe("tabular-nums");
  }
});

test("keeps the pill composer to one row, its field level with its buttons", async ({ page }) => {
  await open(page, "light");
  const pill = page.locator("#composer .b-composer--pill").first();
  const field = (await pill.locator(".b-composer__field").boundingBox())!;
  const send = (await pill.getByRole("button").last().boundingBox())!;
  expect(field.height).toBeLessThanOrEqual(send.height);
  expect(Math.abs(field.y + field.height / 2 - (send.y + send.height / 2))).toBeLessThanOrEqual(2);
});
