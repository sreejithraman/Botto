// A Space's floating header (W132): scrolled to the top, the conversation's
// first line clears the face and name pill in short and long conversations,
// narrow and wide windows, idle or working; scrolled down, the conversation
// still passes under the header.
import type { ElectronApplication, Page } from "@playwright/test";

import { expect, shootThemes, test } from "./fixtures.ts";

// The rich world has a short Space (Pip), one with an earlier-history note
// (Lisbon trip) and a long one (Kitchen redo). A slow reply keeps the bot working.
test.use({ fakeSeed: "rich", fakeReplyMs: 60_000 });

/**
 * The least room between the header's drawn bottom and the conversation's
 * first line: the pill's status line, while the bot works, takes most of it.
 */
const clearance = 8;

async function resize(app: ElectronApplication, page: Page, width: number, height: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]!.setContentSize(w!, h!), [width, height]);
  await page.waitForFunction(([w, h]) => window.innerWidth === w && window.innerHeight === h, [width, height]);
}

async function open(page: Page, title: string): Promise<void> {
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: new RegExp(`^${title}`, "u") }).first().click();
  await expect(page.getByRole("main", { name: title }).getByRole("list", { name: "Messages" })).toBeVisible();
}

/** Scrolls the Space to its top, as a person reading back would, and measures the header against what's first. */
async function atTop(page: Page) {
  return page.evaluate(async () => {
    const scroller = document.querySelector<HTMLElement>(".b-shell__main--space")!;
    scroller.scrollTop = 0;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const header = box(".b-space-header")!;
    const drawn = Math.max(box(".b-space-header__face")!.bottom, box(".b-space-header__pill")!.bottom);
    const first = box(".room__column > :first-child")!;
    const token = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--layout-space-header"));
    return { headerTop: header.top, headerHeight: header.height, headerBottom: header.bottom, drawn, firstTop: first.top, token };
  });
}

function expectClear(measured: Awaited<ReturnType<typeof atTop>>, where: string): void {
  expect(measured.headerHeight, `${where}: the header keeps its height`).toBeCloseTo(measured.token, 0);
  expect(measured.firstTop, `${where}: the first message starts below the header`).toBeGreaterThanOrEqual(measured.headerBottom - 0.5);
  expect(measured.firstTop - measured.drawn, `${where}: the first message clears the face and pill`).toBeGreaterThanOrEqual(clearance);
}

// The narrowest window, and a wide one that fits a MacBook's screen.
for (const [width, height] of [[720, 480], [1280, 820]] as const) {
  for (const title of ["Pip", "Lisbon trip", "Kitchen redo"]) {
    test(`at the top of ${title}, the first message clears the header (${width}×${height})`, async ({ app, page }) => {
      await resize(app, page, width, height);
      await open(page, title);
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
        expectClear(await atTop(page), theme);
      }
      await page.evaluate(() => delete document.documentElement.dataset["theme"]);
    });
  }
}

test("the header stays clear while the bot works, and the conversation still scrolls under it", async ({ page }, testInfo) => {
  await open(page, "Kitchen redo");
  const room = page.getByRole("main", { name: "Kitchen redo" });
  const idle = await atTop(page);
  await shootThemes(page, testInfo, "top-idle");
  await room.getByRole("textbox", { name: "Message Pip" }).fill("And a backsplash?");
  await room.getByRole("textbox", { name: "Message Pip" }).press("Enter");
  // The pill grows a status line while the bot works.
  await expect(page.locator(".b-space-header__status")).toBeVisible();
  const working = await atTop(page);
  await shootThemes(page, testInfo, "top-working");
  expectClear(idle, "idle");
  expectClear(working, "working");

  // Scrolled down, the first message passes under the header, which stays put.
  const under = await page.evaluate(async () => {
    document.querySelector<HTMLElement>(".b-shell__main--space")!.scrollTop = 120;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const header = document.querySelector(".b-space-header")!.getBoundingClientRect();
    const first = document.querySelector(".room__column > :first-child")!.getBoundingClientRect();
    return { headerTop: header.top, headerBottom: header.bottom, firstTop: first.top };
  });
  expect(under.headerTop).toBeCloseTo(working.headerTop, 0);
  expect(under.firstTop).toBeCloseTo(working.firstTop - 120, 0);
  expect(under.firstTop).toBeLessThan(working.drawn);
});
