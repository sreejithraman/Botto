// "Always" choices on the fake, by keyboard alone: a choice that can let the
// bot run matching actions again without asking is confirmed first, as on
// BottoMac and the iPhone, and is sent only while the card still shows the
// same request through the same access. The fake's mutation log is the proof.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";

import type { PendingRequest } from "@botto/core/contract";
import { expect, test, withFake } from "./fixtures.ts";

const always: PendingRequest = {
  id: "request-folder",
  kind: "approval",
  title: "Edit files in Garden plan",
  detail: "Write to ~/Garden/plan.md",
  choices: [
    { id: "accept", label: "Allow once" },
    { id: "acceptForSession", label: "Always allow in this folder" },
    { id: "decline", label: "Decline" },
  ],
};

const warning =
  "This choice can let your bot run matching actions again without asking you. Only continue if you trust the scope described in this request.";

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(150);
    await page.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

const answers = (app: ElectronApplication) =>
  withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest").map((call) => call.args[0]));

/** Opens Garden plan from Home with the keyboard, and has Pip ask for lasting access there. */
async function openGarden(app: ElectronApplication, page: Page): Promise<Locator> {
  await tabTo(page, page.getByRole("main", { name: "Home" }).getByRole("button", { name: /^Garden plan/u }).first());
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Garden plan" });
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeVisible();
  await withFake(app, (fake, request) => fake.ask("thread-garden", request), always);
  const card = room.getByRole("article", { name: always.title });
  await expect(card.getByRole("button", { name: "Always allow in this folder" })).toBeVisible();
  return card;
}

test("an always choice asks first; Cancel sends nothing, and confirming sends it once", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const card = await openGarden(app, page);
  const choice = card.getByRole("button", { name: "Always allow in this folder" });
  await tabTo(page, choice);
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("alertdialog", { name: "Allow future actions?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(warning);
  // A risky action: the safe choice has focus, so Enter alone never allows it.
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toBeVisible();
  await shoot(page, testInfo, "always-confirm");

  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(choice).toBeFocused();
  expect(await answers(app)).toEqual([]);

  // Escape cancels too.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(choice).toBeFocused();
  expect(await answers(app)).toEqual([]);

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toBeHidden();
  await page.waitForTimeout(300);
  expect(await answers(app)).toEqual([
    // The window passes the request as the person read it, so the service can refuse a newer one.
    expect.objectContaining({ spaceId: "thread-garden", requestId: "request-folder", response: { kind: "choice", choiceId: "acceptForSession" }, revision: always }),
  ]);
});

test("a one-time choice on the same card sends without asking", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const card = await openGarden(app, page);
  await tabTo(page, card.getByRole("button", { name: "Allow once" }));
  await page.keyboard.press("Enter");
  await expect(card).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await answers(app)).toEqual([expect.objectContaining({ requestId: "request-folder", response: { kind: "choice", choiceId: "accept" }, revision: always })]);
});

test("a request asked again in new words mid-confirm sends nothing, and the dialog says so", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const card = await openGarden(app, page);
  await tabTo(page, card.getByRole("button", { name: "Always allow in this folder" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveAccessibleName("Allow future actions?");
  // The person moves to the confirm button; then the request changes under them.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toBeFocused();

  const wider = { ...always, detail: "Write anywhere in ~/" };
  await withFake(app, (fake, request) => fake.changeRequest("thread-garden", request), wider);
  await expect(card).toContainText("Write anywhere in ~/");
  await expect(dialog).toHaveAccessibleName("This request changed");
  await expect(dialog.getByRole("alert")).toHaveText("Nothing was sent. Read the request again before you answer it.");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await shoot(page, testInfo, "always-changed");

  // Asked again in the words the person first read: still nothing to confirm from here.
  await withFake(app, (fake, request) => fake.changeRequest("thread-garden", request), always);
  await expect(card).toContainText("Write to ~/Garden/plan.md");
  await expect(dialog).toHaveAccessibleName("This request changed");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toHaveCount(0);

  // Enter on the focused button closes; nothing reached the engine.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(300);
  expect(await answers(app)).toEqual([]);
});

test("a dropped connection mid-confirm sends nothing", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const card = await openGarden(app, page);
  await tabTo(page, card.getByRole("button", { name: "Always allow in this folder" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveAccessibleName("Allow future actions?");
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await expect(dialog).toHaveAccessibleName("The connection changed");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toHaveCount(0);
  const paused = card.getByText(/^You can answer once/u);
  await expect(paused).toHaveCount(1);
  // Back again under a new selection (ADR 0003): once the card can answer again, the confirmation still doesn't hold.
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect(paused).toHaveCount(0);
  await expect(dialog).toHaveAccessibleName("The connection changed");
  await expect(dialog.getByRole("button", { name: "Always allow in this folder" })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  expect(await answers(app)).toEqual([]);

  // Choosing again on the new opening asks again, and confirming sends once.
  await expect(card.getByRole("button", { name: "Always allow in this folder" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveAccessibleName("Allow future actions?");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(card).toBeHidden();
  expect(await answers(app)).toEqual([
    expect.objectContaining({ requestId: "request-folder", response: { kind: "choice", choiceId: "acceptForSession" }, revision: always }),
  ]);
});

test("Home's Needs you confirms an always choice answered in place", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake, request) => fake.ask("thread-taxes", request), { ...always, title: "Edit files in Tax documents" });
  const needs = page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Needs you" });
  const card = needs.getByRole("article", { name: "Edit files in Tax documents" });
  await tabTo(page, card.getByRole("button", { name: "Answer here: Edit files in Tax documents, in Tax documents" }));
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: "Allow once" })).toBeFocused();

  await tabTo(page, card.getByRole("button", { name: "Always allow in this folder" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog", { name: "Allow future actions?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await answers(app)).toEqual([]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Answer sent. Pip’s on it in Tax documents." })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await answers(app)).toEqual([
    expect.objectContaining({
      spaceId: "thread-taxes",
      requestId: "request-folder",
      response: { kind: "choice", choiceId: "acceptForSession" },
      revision: { ...always, title: "Edit files in Tax documents" },
    }),
  ]);
});

test("Home's Needs you withdraws the answers of a request whose ID shows twice, as the Space does", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const plain: PendingRequest = { id: "rename", kind: "approval", title: "Rename the receipts", detail: "mv receipts/*", choices: [{ id: "accept", label: "Allow" }] };
  const twice: PendingRequest = { ...always, id: "twice", title: "Delete old drafts in Tax documents" };
  await withFake(app, (fake, [first, repeated]: readonly [PendingRequest, PendingRequest]) => {
    fake.ask("thread-taxes", first);
    fake.ask("thread-taxes", repeated);
    fake.ask("thread-taxes", repeated);
  }, [plain, twice] as const);
  const needs = page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Needs you" });
  const cards = needs.getByRole("article", { name: twice.title });
  await expect(cards).toHaveCount(2);

  // Answer here on the second copy opens the Space in place; both copies then show what they ask, with no answers,
  // and focus stays with the copy that was pressed.
  await tabTo(page, cards.nth(1).getByRole("button", { name: `Answer here: ${twice.title}, in Tax documents` }));
  await page.keyboard.press("Enter");
  await expect(cards.nth(1)).toBeFocused();
  for (const card of await cards.all()) {
    await expect(card).toContainText("This request shows up more than once, so Pip can’t tell which one an answer is for.");
    await expect(card.getByRole("group", { name: "Answers" })).toHaveCount(0);
  }
  await cards.first().scrollIntoViewIfNeeded();
  await shoot(page, testInfo, "home-request-twice");
  expect(await answers(app)).toEqual([]);

  // Answering the card before them moves focus on to the first copy, though it has no answers.
  const rename = needs.getByRole("article", { name: plain.title });
  await tabTo(page, rename.getByRole("button", { name: "Allow" }));
  await page.keyboard.press("Enter");
  await expect(rename).toBeHidden();
  await expect(cards.first()).toBeFocused();
  expect(await answers(app)).toEqual([expect.objectContaining({ requestId: "rename" })]);
});

test("a Space off the list for a moment closes its open sheet, and an open that failed meanwhile doesn't keep it shut", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const card = await openGarden(app, page);
  await tabTo(page, card.getByRole("button", { name: "Always allow in this folder" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog", { name: "Allow future actions?" })).toBeVisible();
  // Anything that says the Space didn't open counts, however briefly.
  await page.evaluate(() => {
    const seen = window as unknown as { didntOpen?: boolean };
    new MutationObserver(() => {
      if (document.body.textContent?.includes("didn’t open")) seen.didntOpen = true;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  // Off the list, the room is held as last seen, and a sheet open in it closes rather than trapping the window.
  await withFake(app, (fake) => fake.setSpaceAway("thread-garden", true));
  // An inert dialog leaves the accessibility tree whether or not it closed, so look at the element,
  // and well within the two seconds after which a Space that stays away is gone anyway.
  await expect(page.locator("dialog[open]")).toHaveCount(0, { timeout: 1_000 });
  // A reconnect meanwhile tries to open it again, which fails while it's away.
  const opens = async () =>
    (await withFake(app, (fake) => fake.mutationLog())).filter((call) => call.method === "selectSpace" && call.args[0] === "thread-garden").length;
  const before = await opens();
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await expect(page.getByText("Lost connection to Pip. Your draft is safe.")).toBeVisible();
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect.poll(opens).toBeGreaterThan(before);

  // Back on the list, it opens again: no error, and the keyboard is back in the composer.
  await withFake(app, (fake) => fake.setSpaceAway("thread-garden", false));
  const room = page.getByRole("main", { name: "Garden plan" });
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeFocused();
  await expect(card.getByRole("button", { name: "Always allow in this folder" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { didntOpen?: boolean }).didntOpen ?? false)).toBe(false);
  expect(await answers(app)).toEqual([]);
});
