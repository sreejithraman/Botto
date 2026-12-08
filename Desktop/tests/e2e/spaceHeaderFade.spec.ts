// The conversation fades under a Space's floating header (W134): text that
// scrolls up under the face and name pill softens into the page instead of
// being cut at the Space's top edge. At the top of a Space the fade lies over
// nothing, so it never touches the first message. It never takes the
// pointer, so text under it stays selectable, and what the keyboard brings
// into view lands below it.
import type { Page } from "@playwright/test";

import { expect, shootThemes, test } from "./fixtures.ts";

test.use({ fakeSeed: "rich", fakeReplyMs: 60_000 });

const themes = ["light", "dark"] as const;

async function open(page: Page, title: string): Promise<void> {
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: new RegExp(`^${title}`, "u") }).first().click();
  await expect(page.getByRole("main", { name: title }).getByRole("list", { name: "Messages" })).toBeVisible();
}

/**
 * Scrolls mid-thread so a paragraph's first line straddles the top of the
 * Space, under the header, and returns where that line and the header are.
 */
async function lineUnderHeader(page: Page) {
  return page.evaluate(async () => {
    const frames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const scroller = document.querySelector<HTMLElement>(".b-shell__main--space")!;
    const paragraphs = [...document.querySelectorAll<HTMLElement>(".room__messages p")].filter((p) => p.offsetHeight > 0);
    const top = () => scroller.getBoundingClientRect().top;
    for (let index = Math.floor(paragraphs.length / 2); index >= 0; index--) {
      const paragraph = paragraphs[index]!;
      scroller.scrollTop += paragraph.getBoundingClientRect().top - (top() - 4);
      await frames();
      const line = paragraph.getBoundingClientRect();
      if (Math.abs(line.top - (top() - 4)) > 1) continue;
      const header = document.querySelector(".b-space-header")!.getBoundingClientRect();
      return { top: top(), line: { left: line.left, right: line.right, top: line.top }, header: { top: header.top, bottom: header.bottom } };
    }
    throw new Error("No paragraph could sit under the header.");
  });
}

/** How far the most inked pixel in a strip of the window strays from the page's own colour, 0 to 765. */
async function inkIn(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number> {
  const png = (await page.screenshot({ clip, animations: "disabled" })).toString("base64");
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const paper = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
    let most = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      most = Math.max(most, Math.abs(pixels[i]! - paper[0]!) + Math.abs(pixels[i + 1]! - paper[1]!) + Math.abs(pixels[i + 2]! - paper[2]!));
    }
    return most;
  }, png);
}

for (const [width, height] of [[720, 480], [1280, 820]] as const) {
  test(`mid-thread, text under the header fades into the page (${width}×${height})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await open(page, "Kitchen redo");
    const at = await lineUnderHeader(page);
    await shootThemes(page, testInfo, `mid-thread-${width}x${height}`);

    // The header, its fade with it, still floats at the top while the line passes under.
    expect(at.header.top).toBeCloseTo(at.top, 0);
    // A fade, not a wall: it runs out to nothing at the header's bottom, where text reads in full.
    const fade = await page.locator(".b-space-header").evaluate((header) => getComputedStyle(header).backgroundImage);
    expect(fade).toMatch(/^linear-gradient\(/u);
    expect(fade).toMatch(/rgba\(0, 0, 0, 0\)\)$|transparent\)$/u);
    // The topmost rows of the Space, beside the face, show only the page: no sliced line of text.
    const edge = { x: Math.ceil(at.line.left), y: Math.ceil(at.top), width: Math.floor(Math.min(at.line.right - at.line.left, 120)), height: 6 };
    for (const theme of themes) {
      await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      expect(await inkIn(page, edge), `${theme}: no text cut at the top edge`).toBeLessThan(24);
    }
    await page.evaluate(() => delete document.documentElement.dataset["theme"]);

    // The fade never takes the pointer: text under it is still what a click or drag reaches.
    const hit = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".room__messages")), { x: at.line.left + 4, y: at.top + 20 });
    expect(hit).toBe(true);
  });
}

test("at the top of a Space the fade lies over nothing, idle or working", async ({ page }, testInfo) => {
  await open(page, "Kitchen redo");
  const room = page.getByRole("main", { name: "Kitchen redo" });
  const measure = () =>
    page.evaluate(async () => {
      document.querySelector<HTMLElement>(".b-shell__main--space")!.scrollTop = 0;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const header = document.querySelector<HTMLElement>(".b-space-header")!;
      const first = document.querySelector(".room__column > :first-child")!.getBoundingClientRect();
      return { fade: getComputedStyle(header).backgroundImage, headerBottom: header.getBoundingClientRect().bottom, firstTop: first.top };
    });

  const idle = await measure();
  await shootThemes(page, testInfo, "top-idle");
  await room.getByRole("textbox", { name: "Message Pip" }).fill("And a backsplash?");
  await room.getByRole("textbox", { name: "Message Pip" }).press("Enter");
  await expect(page.locator(".b-space-header__status")).toBeVisible();
  const working = await measure();
  await shootThemes(page, testInfo, "top-working");

  for (const [where, measured] of [["idle", idle], ["working", working]] as const) {
    expect(measured.fade, `${where}: the header carries the fade`).toContain("linear-gradient");
    // The fade is the header's own box, which ends where the first message begins (W132).
    expect(measured.firstTop, `${where}: the fade ends above the first message`).toBeGreaterThanOrEqual(measured.headerBottom - 0.5);
  }
});

test("a control focused under the header's fade scrolls out below it", async ({ page }) => {
  await open(page, "Kitchen redo");
  // Scroll until the first message's file sits under the header's fade, in the scroll area but out of sight.
  const control = page.locator(".room__messages button").first();
  await control.evaluate((element) => {
    const scroller = document.querySelector<HTMLElement>(".b-shell__main--space")!;
    scroller.scrollTop += element.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 10;
  });
  await control.focus();
  await expect(control).toBeFocused();
  const [top, headerBottom] = await control.evaluate(async (element) => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return [element.getBoundingClientRect().top, document.querySelector(".b-space-header")!.getBoundingClientRect().bottom];
  });
  expect(top).toBeGreaterThanOrEqual(headerBottom! - 0.5);
});
