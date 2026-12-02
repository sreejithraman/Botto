// Redraw in Change icon (W49) on the fake: Redraw and Describe it… ask
// `redrawSpaceIcon` for a new drawing, Use first letter saves `setSpaceIcon(id,
// null)`, and one change runs at a time. While Pip draws, the tile keeps the
// current icon; a failure keeps the unsent words and offers Try again.
import type { ElectronApplication, JSHandle, Page } from "@playwright/test";

import type { Space, SpaceIcon } from "@botto/core/contract";
import type { FakeBottoService } from "@botto/core/fake";
import { expect, shootThemes, test, withFake } from "./fixtures.ts";

// Pip's torii gate for Lisbon trip, as the drawing layer would store it.
const torii: SpaceIcon = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5Q12 7 21 4.5V7.5Q19.5 8 18 8.5L19.5 21H15.5L14.5 13H9.5L8.5 21H4.5L6 8.5Q4.5 8 3 7.5Z"/></svg>',
  color: "#C24F76",
  origin: "auto",
};

const picker = (page: Page) => page.getByRole("dialog", { name: "Change icon" });
const preview = (page: Page) => picker(page).locator(".b-icon-picker__preview");
const tile = (page: Page) => preview(page).locator(".b-space-icon");
const header = (page: Page) => page.locator(".b-space-header");
const icon = (app: ElectronApplication, spaceId: string) =>
  withFake(app, async (fake, id: string) => (await fake.snapshot()).spaces.find((space) => space.id === id)?.icon, spaceId);
const mutations = (app: ElectronApplication) => withFake(app, (fake) => fake.mutationLog().length);

interface RedrawGate {
  /** Every `redrawSpaceIcon` call's Space and description, in order. */
  calls(): [string, string | undefined][];
  /** Holds the next call until `release`; `started` settles when it arrives. */
  hold(): void;
  started: Promise<void>;
  release(): void;
}

/** Records each redraw the window asks for, and can hold one open so the drawing state stays on screen. */
function gateRedraws(app: ElectronApplication): Promise<JSHandle<RedrawGate>> {
  return app.evaluateHandle(() => {
    const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
    const redraw = fake.redrawSpaceIcon.bind(fake);
    const calls: [string, string | undefined][] = [];
    // `armed` waits for the next call; `held` is the one to release.
    let armed: { started: PromiseWithResolvers<void>; released: PromiseWithResolvers<void> } | undefined;
    let held = armed;
    const gate = {
      calls: () => calls,
      started: Promise.resolve(),
      hold() {
        armed = { started: Promise.withResolvers<void>(), released: Promise.withResolvers<void>() };
        held = armed;
        gate.started = armed.started.promise;
      },
      release: () => held?.released.resolve(),
    };
    fake.redrawSpaceIcon = async (id, description) => {
      calls.push([id, description]);
      const hold = armed;
      if (hold) {
        armed = undefined;
        hold.started.resolve();
        await hold.released.promise;
      }
      await redraw(id, description);
    };
    return gate;
  });
}

/** Opens Change icon from the Space's card menu on Home. */
async function openPicker(page: Page, title: string): Promise<void> {
  await page.keyboard.press("Meta+Shift+H");
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: "Change icon…" }).click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByText(title, { exact: true })).toBeVisible();
}

test("Redraw, Describe it… and Use first letter change a Space's icon", async ({ app, page }, testInfo) => {
  await withFake(app, (fake, value: SpaceIcon) =>
    (fake as unknown as { updateSpace(id: string, fields: Partial<Space>): void }).updateSpace("thread-lisbon", { icon: value }), torii);
  const gate = await gateRedraws(app);
  // From the Space's header badge, so Done can be shown returning focus to it.
  await page.getByRole("navigation", { name: "Spaces" }).getByRole("button", { name: "Lisbon trip" }).click();
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await header(page).getByRole("button", { name: "Change icon for Lisbon trip" }).click();
  await expect(picker(page)).toBeVisible();
  const redraw = picker(page).getByRole("button", { name: "Redraw" });
  const describe = picker(page).getByRole("button", { name: "Describe it…" });
  const firstLetter = picker(page).getByRole("button", { name: "Use first letter" });
  await expect(picker(page).getByText("Drawn by Pip")).toBeVisible();
  await expect(describe).toHaveAttribute("aria-expanded", "false");
  await shootThemes(page, testInfo, "01-picker-redraw", picker(page));

  // Keyboard: the three actions are Tab stops in order.
  await redraw.focus();
  await page.keyboard.press("Tab");
  await expect(describe).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(firstLetter).toBeFocused();

  // Redraw: while Pip draws, the tile keeps the torii, the status says so, and nothing else can start.
  await gate.evaluate((g) => g.hold());
  await redraw.click();
  await gate.evaluate((g) => g.started);
  await expect(picker(page).getByRole("status")).toHaveText("Pip is drawing a new icon…");
  await expect(redraw).toHaveAttribute("aria-disabled", "true");
  await expect(tile(page)).toHaveAttribute("data-space-icon", "drawn");
  await expect(tile(page)).toHaveCSS("background-color", "rgb(194, 79, 118)");
  await expect(preview(page).locator(".b-icon-picker__progress")).toBeVisible();
  await expect(firstLetter).toHaveAttribute("aria-disabled", "true");
  const before = await mutations(app);
  // Forced: the controls read as disabled, so only a press that skips that check reaches them.
  await firstLetter.click({ force: true });
  await picker(page).getByRole("button", { name: "House" }).click({ force: true });
  await picker(page).getByRole("button", { name: "Teal" }).click({ force: true });
  await describe.click({ force: true });
  await expect(describe).toHaveAttribute("aria-expanded", "false");
  expect(await mutations(app)).toBe(before);
  await shootThemes(page, testInfo, "02-picker-drawing", picker(page));
  await gate.evaluate((g) => g.release());
  await expect(picker(page).getByRole("status")).toHaveText("Drawn by Pip");
  await expect.poll(() => icon(app, "thread-lisbon")).toMatchObject({ origin: "auto", color: "#C24F76" });
  await expect.poll(() => icon(app, "thread-lisbon").then((value) => value?.svg)).not.toBe(torii.svg);
  expect(await gate.evaluate((g) => g.calls())).toEqual([["thread-lisbon", undefined]]);

  // Describe it…: the field opens focused; the words go trimmed, and at most 200 characters.
  await describe.click();
  await expect(describe).toHaveAttribute("aria-expanded", "true");
  const words = picker(page).getByRole("textbox", { name: "Describe the icon" });
  await expect(words).toBeFocused();
  await words.fill(`   a seed tray ${"x".repeat(300)}`);
  await expect(words).toHaveValue(`   a seed tray ${"x".repeat(185)}`);
  await words.fill("   a seed tray   ");

  // A failure keeps the words and says what to do; nothing is redrawn.
  await withFake(app, (fake) => fake.failNext("redrawSpaceIcon", { code: "unavailable", message: "Choose a model in Settings." }));
  await page.keyboard.press("Enter");
  const alert = picker(page).getByRole("alert");
  await expect(alert).toHaveText(/Pip couldn’t draw a new icon\. Choose a model in Settings\./u);
  await expect(words).toHaveValue("   a seed tray   ");
  await expect(picker(page).getByRole("status")).toHaveText("Drawn by Pip");
  await shootThemes(page, testInfo, "03-picker-describe-failed", picker(page));

  // Try again uses the edited draft and returns focus to Describe it… after drawing.
  await words.fill("   a plant pot   ");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toBeHidden();
  await expect(words).toBeHidden();
  await expect(describe).toHaveAttribute("aria-expanded", "false");
  await expect(picker(page).getByRole("status")).toHaveText("Drawn by Pip");
  expect((await gate.evaluate((g) => g.calls())).slice(1)).toEqual([["thread-lisbon", "a seed tray"], ["thread-lisbon", "a plant pot"]]);
  await expect.poll(() => icon(app, "thread-lisbon")).toMatchObject({ origin: "auto", prompt: "a plant pot" });

  // Draw from the keyboard, then the field is empty next time.
  await describe.click();
  await expect(words).toHaveValue("");
  await words.fill("a lantern");
  await page.keyboard.press("Enter");
  await expect(words).toBeHidden();
  await expect(describe).toBeFocused();
  expect((await gate.evaluate((g) => g.calls())).at(-1)).toEqual(["thread-lisbon", "a lantern"]);

  // Use first letter saves the letter as the person's choice.
  await firstLetter.click();
  await expect.poll(() => icon(app, "thread-lisbon")).toBeUndefined();
  await expect(tile(page)).toHaveAttribute("data-space-icon", "letter");
  await expect(tile(page)).toHaveText("L");
  await expect(picker(page).getByRole("status")).toHaveText("Shows its first letter");
  expect((await withFake(app, (fake) => fake.mutationLog())).at(-1)).toEqual({ method: "setSpaceIcon", args: ["thread-lisbon", null] });

  // Done returns focus to the header badge.
  await picker(page).getByRole("button", { name: "Done" }).click();
  await expect(picker(page)).toBeHidden();
  await expect(header(page).getByRole("button", { name: "Change icon for Lisbon trip" })).toBeFocused();
});

test("an uncertain drawing keeps the icon and draft without offering a retry", async ({ app, page }) => {
  await withFake(app, (fake, value: SpaceIcon) =>
    (fake as unknown as { updateSpace(id: string, fields: Partial<Space>): void }).updateSpace("thread-lisbon", { icon: value }), torii);
  await openPicker(page, "Lisbon trip");
  await picker(page).getByRole("button", { name: "Describe it…" }).click();
  const words = picker(page).getByRole("textbox", { name: "Describe the icon" });
  await words.fill("a bicycle");
  await withFake(app, (fake) => fake.failNext("redrawSpaceIcon", { code: "uncertain", message: "The connection closed." }));
  await page.keyboard.press("Enter");
  const alert = picker(page).getByRole("alert");
  await expect(alert).toHaveText("Pip’s drawing may still arrive. Check the icon before redrawing.");
  await expect(alert.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(words).toHaveValue("a bicycle");
  await expect(picker(page).getByRole("status")).toHaveText("Drawn by Pip");
  expect(await icon(app, "thread-lisbon")).toEqual(torii);
});

test("the description field limits whole characters", async ({ page }) => {
  await openPicker(page, "Lisbon trip");
  await picker(page).getByRole("button", { name: "Describe it…" }).click();
  const words = picker(page).getByRole("textbox", { name: "Describe the icon" });
  await words.fill("🇯🇵".repeat(201));
  await expect(words).toHaveValue("🇯🇵".repeat(200));
});

test("retrying a colour save returns focus to the colour choice", async ({ app, page }) => {
  await withFake(app, (fake, value: SpaceIcon) =>
    (fake as unknown as { updateSpace(id: string, fields: Partial<Space>): void }).updateSpace("thread-lisbon", { icon: value }), torii);
  await openPicker(page, "Lisbon trip");
  const teal = picker(page).getByRole("button", { name: "Teal" });
  await withFake(app, (fake) => fake.failNext("setSpaceIcon", { code: "unavailable", message: "The colour could not be saved." }));
  await teal.focus();
  await teal.press("Space");
  await picker(page).getByRole("button", { name: "Try again" }).click();
  await expect(teal).toHaveAttribute("aria-pressed", "true");
  await expect(teal).toBeFocused();
});

test("a drawing that finishes after its picker closed leaves another Space's picker alone", async ({ app, page }) => {
  const gate = await gateRedraws(app);
  await gate.evaluate((g) => g.hold());
  await openPicker(page, "Lisbon trip");
  await picker(page).getByRole("button", { name: "Describe it…" }).click();
  await picker(page).getByRole("textbox", { name: "Describe the icon" }).fill("a tram");
  await page.keyboard.press("Enter");
  await gate.evaluate((g) => g.started);
  await picker(page).getByRole("button", { name: "Done" }).click();

  await openPicker(page, "Tax documents");
  await expect(picker(page).getByRole("status")).toHaveText("Shows its first letter");
  await expect(picker(page).getByRole("button", { name: "Redraw" })).not.toHaveAttribute("aria-disabled", "true");
  await picker(page).getByRole("button", { name: "Describe it…" }).click();
  const words = picker(page).getByRole("textbox", { name: "Describe the icon" });
  await words.fill("a folder");

  await gate.evaluate((g) => g.release());
  await expect.poll(() => icon(app, "thread-lisbon")).toMatchObject({ origin: "auto", prompt: "a tram" });
  // Tax documents keeps its letter, its open field and its unsent words.
  await expect(picker(page).getByRole("status")).toHaveText("Shows its first letter");
  await expect(words).toHaveValue("a folder");
  await expect(tile(page)).toHaveText("T");
  expect(await icon(app, "thread-taxes")).toBeUndefined();
});
