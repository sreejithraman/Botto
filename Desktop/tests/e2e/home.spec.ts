// Home and Spaces on the fake, by keyboard alone: what needs you, answered in
// place; unread; a new Space; rename, pin, archive and restore; and the Main
// Space recovery error (ADR 0014). The find-or-start field: findOrStart.spec.ts.
import type { Locator, Page, TestInfo } from "@playwright/test";

import { captureEvidence, expect, test, withFake } from "./fixtures.ts";

/** Screenshots in light and dark. */
async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
    await page.waitForTimeout(150);
    await captureEvidence(page, { path: testInfo.outputPath(`${name}-${theme}.png`), animations: "disabled" });
  }
  await page.evaluate(() => delete document.documentElement.dataset["theme"]);
}

/** Presses Tab until `target` has focus, as a keyboard user would. */
async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Opens a card's menu from its ⋯ button and chooses an item with the arrow keys. */
async function chooseFromMenu(page: Page, spaceName: string, item: string): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: `Actions for ${spaceName}` }));
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: `Actions for ${spaceName}` });
  const wanted = menu.getByRole("menuitem", { name: item, exact: true });
  for (let i = 0; i < 8 && !(await wanted.evaluate((element) => element === document.activeElement)); i++) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(wanted).toBeFocused();
  await page.keyboard.press("Enter");
}

const home = (page: Page) => page.getByRole("main", { name: "Home" });
const cardNames = (page: Page) =>
  home(page).getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 }).getByRole("button");
/** Home's cards, by accessible name, which says "unread". */
async function expectCards(page: Page, names: readonly string[]): Promise<void> {
  await expect(cardNames(page)).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(cardNames(page).nth(index)).toHaveAccessibleName(name);
}

test("Needs you shows every Space's requests, answered in place, and never reorders the cards", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const needs = home(page).getByRole("region", { name: "Needs you" });
  const garden = needs.getByRole("article", { name: "Order seed trays" });
  await expect(garden).toContainText("Garden plan");
  // Not open yet: the card names the request, and offers its choices here.
  await expect(garden.getByRole("button", { name: "Allow" })).toHaveCount(0);

  // Botto asks something in a Space made after Garden plan: it needs you, and its card stays where it was.
  await withFake(app, (fake) =>
    fake.ask("thread-taxes", {
      id: "request-year",
      kind: "question",
      title: "Which year should I file next?",
      detail: "I found receipts from two years.",
      choices: [
        { id: "2025", label: "2025" },
        { id: "2024", label: "2024" },
      ],
    }),
  );
  await expect(needs.getByRole("article")).toHaveCount(2);
  await expectCards(page, ["Pip", "Lisbon trip", "Garden plan, unread", "Tax documents, unread"]);
  await expect(home(page).getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/u);
  await expect(home(page)).toContainText("Garden plan and Tax documents need a decision from you.");
  await shoot(page, testInfo, "home-needs-you");

  // "Answer here" opens the request in place: its detail and choices, with focus on the first answer.
  await tabTo(page, garden.getByRole("button", { name: "Answer here: Order seed trays, in Garden plan" }));
  await page.keyboard.press("Enter");
  const allow = garden.getByRole("button", { name: "Allow" });
  await expect(allow).toBeFocused();
  await expect(garden).toContainText("Spend $18 at the garden store.");
  await expect(home(page)).toBeVisible();
  await shoot(page, testInfo, "home-needs-you-open");

  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Answer sent. Pip’s on it in Garden plan." })).toBeVisible();
  await expect(garden).toHaveCount(0);
  // Focus moves to the card that took its place.
  await expect(needs.getByRole("button", { name: "Answer here: Which year should I file next?, in Tax documents" })).toBeFocused();
  await expectCards(page, ["Pip", "Lisbon trip", "Garden plan", "Tax documents, unread"]);
});

test("Needs you moves focus to the first answer in a grouped question", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.ask("thread-lisbon", {
    id: "question-group", kind: "question", title: "Questions", detail: "", choices: [],
    questions: [
      { id: "note", header: "Travel notes", prompt: "Any notes?", choices: [], allowsTextAnswer: true, multiSelect: false, required: true },
      { id: "day", header: "Travel day", prompt: "Which day?", choices: [{ id: "friday", label: "Friday" }], allowsTextAnswer: false, multiSelect: false, required: true },
    ],
  }));
  const needs = home(page).getByRole("region", { name: "Needs you" });
  await tabTo(page, needs.getByRole("button", { name: "Answer here: Questions, in Lisbon trip" }));
  await page.keyboard.press("Enter");
  const card = needs.getByRole("article", { name: "Questions" });
  await expect(card.getByText("Travel notes", { exact: true })).toBeVisible();
  await expect(card.getByRole("textbox", { name: "Your answer to: Any notes?" })).toBeFocused();
});

test("unread Spaces say so, and reading one clears it", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "Porto has great tiles too."));
  await expectCards(page, ["Pip", "Lisbon trip, unread", "Garden plan, unread", "Tax documents"]);
  const away = home(page).getByRole("region", { name: "While you were away" });
  await expect(away.getByRole("button", { name: "Lisbon trip, unread" })).toBeVisible();
  await expect(away).toContainText("Porto has great tiles too.");
  await expect(home(page)).toContainText("There’s news in Lisbon trip.");
  await shoot(page, testInfo, "home-unread");

  // Mark as read from the card's menu.
  await chooseFromMenu(page, "Lisbon trip", "Mark as read");
  await expect(cardNames(page).nth(1)).toHaveAccessibleName("Lisbon trip");
  await expect(away).toContainText("Nothing new since you looked.");

  // Opening a Space is a visit, which marks it read (W7-F2).
  await tabTo(page, page.getByRole("button", { name: "Garden plan, unread" }).first());
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Garden plan – Botto");
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expectCards(page, ["Pip", "Lisbon trip", "Garden plan", "Tax documents"]);
});

test("the Start a Space card starts a Space and opens it; its card joins the end", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await tabTo(page, page.getByRole("button", { name: "Start a Space" }));
  await page.keyboard.press("Enter");
  // T3 names an unnamed Space from its first message; until then it reads "New space".
  await expect(page).toHaveTitle("New space – Botto");
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expectCards(page, ["Pip", "Lisbon trip", "Garden plan, unread", "Tax documents", "New space"]);
  await shoot(page, testInfo, "home-new-space-card");

  // A start whose outcome is unknown is never tried again for the person (ADR 0005).
  await withFake(app, (fake) => fake.failNext("createSpace", { code: "uncertain", message: "The reply was lost." }));
  await tabTo(page, page.getByRole("button", { name: "Start a Space" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "A new Space may have started. Check your Spaces before starting another." })).toBeVisible();
  await expect(home(page)).toBeVisible();
  await expectCards(page, ["Pip", "Lisbon trip", "Garden plan, unread", "Tax documents", "New space"]);
});

test("renames, pins, archives and restores Spaces from their menus", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  // Rename: Return saves the new name.
  await chooseFromMenu(page, "Tax documents", "Rename…");
  const rename = page.getByRole("textbox", { name: "Rename Tax documents" });
  await expect(rename).toBeFocused();
  await expect(rename).toHaveValue("Tax documents");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("Taxes 2026");
  await shoot(page, testInfo, "home-rename");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Taxes 2026", exact: true })).toBeFocused();

  // A rename that fails after Tab moved on leaves focus where Tab took it (W9-F9).
  await withFake(app, (fake) => fake.failNext("renameSpace", { code: "failed", message: "The engine said no." }));
  await chooseFromMenu(page, "Taxes 2026", "Rename…");
  await page.keyboard.type("Nope");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("status").filter({ hasText: "wasn’t renamed" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start a Space" })).toBeFocused();
  await tabTo(page, page.getByRole("textbox", { name: "Rename Taxes 2026" }));
  await page.keyboard.press("Escape");

  // Escape keeps the old name.
  await chooseFromMenu(page, "Taxes 2026", "Rename…");
  await page.keyboard.type("Nope");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Taxes 2026", exact: true })).toBeFocused();

  // Tab saves and moves on; focus stays where Tab took it.
  await chooseFromMenu(page, "Taxes 2026", "Rename…");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Start a Space" })).toBeFocused();
  await expect(page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Taxes 2026", exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole("button", { name: "Start a Space" })).toBeFocused();

  // Pin: the card moves up with the pinned Spaces, in the order they were made.
  await chooseFromMenu(page, "Taxes 2026", "Pin");
  await expectCards(page, ["Pip", "Lisbon trip", "Taxes 2026", "Garden plan, unread"]);
  await expect(home(page).getByRole("img", { name: "Pinned" })).toHaveCount(2);
  await shoot(page, testInfo, "home-pinned");

  // The Main Space can be renamed, but not pinned or archived.
  await tabTo(page, page.getByRole("button", { name: "Actions for Pip" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "Actions for Pip" }).getByRole("menuitem")).toHaveText(["Open", "Rename…"]);
  await page.keyboard.press("Escape");

  // Archive: the card leaves, focus moves to its neighbour, and Undo is offered.
  await chooseFromMenu(page, "Garden plan", "Archive");
  await expectCards(page, ["Pip", "Lisbon trip", "Taxes 2026"]);
  await expect(page.getByRole("status").filter({ hasText: "Archived Garden plan." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start a Space" })).toBeFocused();
  const archived = page.getByRole("button", { name: "Archived · 2" });
  await tabTo(page, archived);
  await page.keyboard.press("Enter");
  await expect(archived).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("list", { name: "Archived Spaces" }).getByRole("listitem")).toHaveCount(2);
  await shoot(page, testInfo, "home-archived");

  // Restore: the Space comes back to its place, and focus follows it.
  await tabTo(page, page.getByRole("button", { name: "Restore Garden plan" }));
  await page.keyboard.press("Enter");
  await expectCards(page, ["Pip", "Lisbon trip", "Taxes 2026", "Garden plan, unread"]);
  await expect(page.getByRole("button", { name: "Garden plan, unread" }).last()).toBeFocused();

  // The context-menu key opens the same menu.
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu", { name: "Actions for Garden plan" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a bare open that can't restore the Main Space says how to recover (ADR 0014)", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await expect(cardNames(page).first()).toHaveText("Pip");
  await withFake(app, (fake) => fake.reserveMainSpace());
  const problem = home(page).getByRole("alert");
  await expect(problem).toContainText("I can’t find my Main Space");
  await expect(problem).toContainText("Set mainThreadID in the bot's bot.json to an active Space's ID, then reopen Botto.");
  await expectCards(page, ["Lisbon trip", "Garden plan, unread", "Tax documents"]);
  await tabTo(page, problem.getByRole("button", { name: "Try again" }));
  await shoot(page, testInfo, "home-reserved-main");
  // Trying again asks again, and the steps stay until the Main Space is back.
  await page.keyboard.press("Enter");
  await expect(problem).toContainText("mainThreadID");
});

test("Home offers Main Space recovery again after visiting another Space", { tag: "@macos" }, async ({ app, page }) => {
  await expect(cardNames(page).first()).toHaveText("Pip");
  await withFake(app, (fake) => fake.reserveMainSpace());
  const recovery = home(page).getByRole("alert").filter({ hasText: "I can’t find my Main Space" });
  await expect(recovery).toBeVisible();

  await cardNames(page).filter({ hasText: "Lisbon trip" }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(recovery).toBeVisible();
});

test("Home keeps an in-place answer open through reconnect when Main is missing", { tag: "@macos" }, async ({ app, page }) => {
  await expect(cardNames(page).first()).toHaveText("Pip");
  await withFake(app, (fake) => fake.reserveMainSpace());
  const retry = home(page).getByRole("button", { name: "Try again" });
  await expect(retry).toBeEnabled();
  const request = home(page).getByRole("article", { name: "Order seed trays" });
  await request.getByRole("button", { name: /^Answer here/u }).click();
  const allow = request.getByRole("button", { name: "Allow" });
  await expect(allow).toBeVisible();

  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await expect(retry).toBeDisabled();
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect(retry).toBeEnabled();
  await expect(allow).toBeVisible();
  await allow.click();
  await expect(page.getByRole("status").filter({ hasText: "Answer sent. Pip’s on it in Garden plan." })).toBeVisible();
  await expect(request).toHaveCount(0);
});

test("Home shows a new reply as unread even when the Space is open for an in-place answer", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const request = home(page).getByRole("article", { name: "Order seed trays" });
  await request.getByRole("button", { name: /^Answer here/u }).click();
  await expect(request.getByRole("button", { name: "Allow" })).toBeVisible();
  const garden = cardNames(page).filter({ hasText: "Garden plan" });
  await expect(garden).toHaveAccessibleName("Garden plan");

  await withFake(app, (fake) => fake.receiveReply("thread-garden", "The tomato seedlings are ready."));
  await expect(garden).toHaveAccessibleName("Garden plan, unread");
});

test("Take Pip with you opens pairing, and leaves once a phone is paired (W13-F3)", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const take = home(page).getByRole("button", { name: /^Take Pip with you/u });
  await expect(take).toBeVisible();
  await expect(take).toHaveAccessibleName("Take Pip with you Pair your iPhone in a few seconds.");
  await shoot(page, testInfo, "home-take-along");
  await tabTo(page, take);
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Pair a phone – Botto");
  await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  // The phone scans the code.
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(home(page).getByRole("heading", { level: 1 })).toBeVisible();
  await expect(take).toHaveCount(0);
  await shoot(page, testInfo, "home-phone-paired");
});
