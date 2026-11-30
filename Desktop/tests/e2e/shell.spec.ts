// The app shell on the fake: Home and a Space as routes, keyboard navigation
// between them through the switcher slot, and the window-wide states.
import type { ElectronApplication, Page } from "@playwright/test";

import type { FakeBottoService } from "../../src/fake/fakeService.ts";
import { expect, test, withFake } from "./fixtures.ts";

const shoot = (page: Page, path: string) => page.screenshot({ path, animations: "disabled" });

/** One open stays in flight while the window navigates or the host disconnects. */
function holdOpen(app: ElectronApplication) {
  return app.evaluateHandle(() => {
    const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
    const select = fake.selectSpace;
    const opened = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    fake.selectSpace = async (id) => {
      fake.selectSpace = select;
      opened.resolve();
      try {
        await resume.promise;
        fake.failNext("selectSpace", { code: "disconnected", message: "The engine stopped answering." });
        return await select(id);
      } finally {
        finished.resolve();
      }
    };
    return { opened: opened.promise, release: () => resume.resolve(), finished: finished.promise };
  });
}

test("opens on Home with the bot's greeting and every live Space", async ({ page }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  const places = page.getByRole("navigation", { name: "Places" });
  await expect(places.getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page");
  const main = page.getByRole("main", { name: "Home" });
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/u);
  await expect(main).toContainText("Garden plan needs a decision from you.");
  const tiles = main.getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 }).getByRole("button");
  const names = ["Pip", "Lisbon trip", "Garden plan, unread", "Tax documents"];
  await expect(tiles).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(tiles.nth(index)).toHaveAccessibleName(name);
  await expect(main).toContainText("Archived · 1");
  await shoot(page, testInfo.outputPath("shell-home.png"));
});

test("moves between Home and a Space with the keyboard alone", async ({ page }, testInfo) => {
  const places = page.getByRole("navigation", { name: "Places" });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Tab reaches Home, then the switcher.
  await page.keyboard.press("Tab");
  await expect(places.getByRole("button", { name: "Home" })).toBeFocused();
  await page.keyboard.press("Tab");
  const switcher = places.getByRole("button", { name: "Spaces" });
  await expect(switcher).toBeFocused();

  // The switcher opens with Enter and lists Home and every live Space.
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Switch Space" });
  await expect(menu.getByRole("menuitemradio")).toHaveText([
    "Home⇧⌘H",
    "Pip (Main Space)",
    "Lisbon trip",
    "Garden plan, needs you",
    "Tax documents",
  ]);
  await expect(menu.getByRole("menuitemradio", { name: /^Home/u })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitemradio", { name: "Lisbon trip" })).toBeFocused();
  await page.keyboard.press("Enter");

  // The Space opens: its title in the toolbar and the window, its history in the content.
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room).toBeFocused();
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveText([
    "Plan three days in Lisbon.",
    // The reply shows the plan it delivered as a file card (W11).
    /^Here is a first plan\. Day 2 could start at the Alfama viewpoints\.lisbon-plan\.md/u,
  ]);
  await expect(places.getByRole("button", { name: /^Home/u })).not.toHaveAttribute("aria-current");
  await shoot(page, testInfo.outputPath("shell-space.png"));

  // The switcher marks the open Space.
  await switcher.focus();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitemradio", { name: "Lisbon trip" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(switcher).toBeFocused();

  // ⇧⌘H goes Home; ⌘[ and ⌘] go back and forward.
  await page.keyboard.press("Meta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeFocused();
  await page.keyboard.press("Meta+BracketLeft");
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  await page.keyboard.press("Meta+BracketRight");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();

  // A Space's card on Home opens it with Enter.
  await page.getByRole("button", { name: "Garden plan, unread" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Garden plan" })).toBeVisible();
});

test("selects the open Space in the service and follows its live changes", async ({ app, page }) => {
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  expect(await withFake(app, (fake) => fake.snapshot().then((value) => value.selectedSpaceId))).toBe("thread-lisbon");

  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "Porto has great tiles too."));
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li").last()).toHaveText("Porto has great tiles too.");

  await withFake(app, (fake) => fake.renameSpace("thread-lisbon", "Porto trip"));
  await expect(page.getByRole("heading", { level: 1, name: "Porto trip" })).toBeVisible();
  await expect(page).toHaveTitle("Porto trip – Botto");
});

test("speaks a lost connection over the content and reconnects", async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The engine stopped." }));
  const banner = page.getByRole("status").filter({ hasText: "Lost connection to Pip. Your draft is safe." });
  await expect(banner).toBeVisible();
  // The Spaces stay readable while offline.
  await expect(page.getByRole("button", { name: "Lisbon trip", exact: true })).toBeVisible();
  await shoot(page, testInfo.outputPath("shell-offline.png"));
  await banner.getByRole("button", { name: "Reconnect" }).click();
  await expect(banner).toBeHidden();
});

test("offers Start when the engine stops under content, and keeps the screen mounted", async ({ app, page }, testInfo) => {
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await withFake(app, (fake) => fake.setEngine("stopped"));
  const banner = page.getByRole("status").filter({ hasText: "Pip isn’t running. Your draft is safe." });
  await expect(banner).toBeVisible();
  await expect(page.getByRole("main", { name: "Lisbon trip" }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await shoot(page, testInfo.outputPath("shell-engine-stopped.png"));
  await banner.getByRole("button", { name: "Start" }).click();
  await expect(banner).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
});

test("says why a reconnect failed", async ({ app, page }) => {
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await withFake(app, (fake) =>
    fake.failNext("connect", { code: "disconnected", message: "The engine refused the pairing." }),
  );
  const banner = page.getByRole("status").filter({ hasText: "Lost connection to Pip." });
  await banner.getByRole("button", { name: "Reconnect" }).click();
  await expect(banner).toContainText("The engine refused the pairing.");
});

test("says a Space didn't open, and opens it on Try again", async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await page.getByRole("button", { name: "Garden plan, unread" }).click();
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "Garden plan didn’t open" })).toBeVisible();
  await expect(alert).toContainText("The engine didn’t answer.");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("keeps an uncached Space's open error visible after disconnecting", async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await page.getByRole("button", { name: "Garden plan, unread" }).click();
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "Garden plan didn’t open" })).toBeVisible();

  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await expect(alert).toContainText("The engine didn’t answer.");
  await expect(alert.getByRole("button", { name: "Try again" })).toBeDisabled();

  await reconnect.click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("keeps a conversation and its draft when a reopen fails offline", async ({ app, page }, testInfo) => {
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  const messages = room.getByRole("list", { name: "Messages" });
  const draft = room.getByRole("textbox", { name: "Message Pip" });
  await expect(messages).toContainText("Plan three days in Lisbon.");
  await draft.fill("Keep this draft.");

  await withFake(app, (fake) => fake.selectSpace(null));
  const pending = await holdOpen(app);
  await room.getByRole("button", { name: "Open again" }).click();
  await pending.evaluate((open) => open.opened);
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await pending.evaluate(async (open) => {
    open.release();
    await open.finished;
  });
  await shoot(page, testInfo.outputPath("open-interrupted-offline.png"));

  await expect(messages).toContainText("Plan three days in Lisbon.");
  await expect(draft).toHaveValue("Keep this draft.");
  await reconnect.click();
  await expect(reconnect).toBeHidden();
  await expect(draft).toHaveValue("Keep this draft.");
});

for (const interruption of ["leaving", "disconnecting"] as const) {
  test(`can open the same Space after ${interruption} while the first open is pending`, async ({ app, page }) => {
    const card = page.getByRole("button", { name: "Lisbon trip", exact: true });
    const room = page.getByRole("main", { name: "Lisbon trip" });
    const pending = await holdOpen(app);
    await card.click();
    await pending.evaluate((open) => open.opened);

    if (interruption === "leaving") {
      await page.keyboard.press("Meta+Shift+H");
      await card.click();
    } else {
      await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
      await page.getByRole("button", { name: "Reconnect" }).click();
    }

    const messages = room.getByRole("list", { name: "Messages" });
    await expect(messages).toContainText("Plan three days in Lisbon.");
    await pending.evaluate(async (open) => {
      open.release();
      await open.finished;
    });
    await withFake(app, (fake) => fake.selectSpace(null));
    await expect(room.getByRole("button", { name: "Open again" })).toBeVisible();
  });
}

test("forgets a failed open after the Space opens another way", async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room.getByRole("heading", { name: "Lisbon trip didn’t open" })).toBeVisible();

  await withFake(app, (fake) => fake.selectSpace("thread-lisbon"));
  const messages = room.getByRole("list", { name: "Messages" });
  await expect(messages).toContainText("Plan three days in Lisbon.");
  await withFake(app, (fake) => fake.selectSpace(null));
  await expect(room.getByRole("button", { name: "Open again" })).toBeVisible();
  await expect(messages).toContainText("Plan three days in Lisbon.");
});

test("selects a Space again on every visit, so the service marks it seen", async ({ app, page }) => {
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await page.keyboard.press("Meta+Shift+H");
  // The next selection fails; if the revisit didn't select, opening Garden plan would.
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "Refused." }));
  await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await page.keyboard.press("Meta+Shift+H");
  await page.getByRole("button", { name: "Garden plan, unread" }).click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("takes the window when the engine fails, and starts it again", async ({ app, page }, testInfo) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await withFake(app, (fake) => fake.setEngine("failed", "Another app is using port 3774."));
  const problem = page.getByRole("alert");
  await expect(problem.getByRole("heading", { level: 1, name: "Pip couldn’t start" })).toBeVisible();
  await expect(problem).toContainText("Another app is using port 3774.");
  await problem.getByRole("button", { name: "Show details" }).click();
  await expect(problem.getByLabel("Server log")).toContainText("T3 Code server is ready.");
  await shoot(page, testInfo.outputPath("shell-engine-failed.png"));
  await problem.getByRole("button", { name: "Try again" }).click();
  // The screen under the problem comes back with keyboard focus.
  await expect(page.getByRole("main", { name: "Home" })).toBeFocused();
});

test("says a Space is gone, and goes Home", async ({ page }) => {
  await page.evaluate(() => (window.location.hash = "/space/thread-nowhere"));
  await expect(page.getByRole("heading", { name: "This Space isn’t here" })).toBeVisible();
  await page.getByRole("button", { name: "Go Home" }).click();
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
});

test("sends an unknown place Home", async ({ page }) => {
  await page.evaluate(() => (window.location.hash = "/nowhere"));
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe("#/");
});

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("opens on first run, before any place", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Meet your new bot" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Places" })).toHaveCount(0);
  });
});
