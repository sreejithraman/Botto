// W1's foundation smoke on Botto's engine service: the app's own supervisor runs
// the pinned T3 engine on a free port with temporary data, and the T3 client
// connects when it runs. Run with `npm run test:e2e:engine`; it needs the pinned
// engine archive (scripts/bundle-t3-engine.sh), so CI's fake run skips it.
import type { Space } from "../../src/contract/model.ts";
import { EngineBottoService } from "../../src/core/engineService.ts";
import { type EngineSandbox, MemoryCredentials } from "../engine/disposableEngine.ts";
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures.ts";

/** Home is showing with nothing between the window and the engine. */
async function connected(page: Page, timeout = 20_000): Promise<void> {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout });
  await expect(page.getByRole("status").filter({ hasText: /connection|Reconnecting/u })).toHaveCount(0, { timeout });
}

const spaceTiles = (page: Page) =>
  page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 });

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });
// Restart and other-client checks have their own readiness waits. Leave room for each to finish.
test.describe.configure({ timeout: 90_000 });

/** Another Botto client on the same engine, as a phone would be. */
async function otherClient(engine: EngineSandbox): Promise<EngineBottoService> {
  const client = new EngineBottoService({
    access: { origin: engine.origin, pair: engine.pair },
    credentials: new MemoryCredentials(),
    workspaceRoot: engine.workspaceRoot,
  });
  await client.connect();
  return client;
}

test("opens a Botto window on the engine's Main Space and Spaces", async ({ page, engine }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  await connected(page);
  await expect(spaceTiles(page)).toHaveText(["Botto"]);

  const phone = await otherClient(engine!);
  try {
    const created: Space[] = [];
    for (const title of ["Tax documents", "Garden plan", "Lisbon trip"]) created.push(await phone.createSpace({ title }));
    await phone.setSpacePinned(created[2]!.id, true);
    const archived = await phone.createSpace({ title: "Old errands" });
    await phone.setSpaceArchived(archived.id, true);
    // Main, then pinned, then the order they were made (W9); archived Spaces stay out of the list.
    await expect(spaceTiles(page)).toHaveText(["Botto", "Lisbon trip", "Tax documents", "Garden plan"]);

    // A second pin joins the end of the pinned Spaces; the window moves it up with the keyboard,
    // and the engine keeps that order for every client.
    await phone.setSpacePinned(created[1]!.id, true);
    const pinned = page.getByRole("navigation", { name: "Spaces" }).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
    await expect(pinned).toHaveText([/Main/u, /Lisbon trip/u, /Garden plan/u]);
    await pinned.nth(2).focus();
    await page.keyboard.press("Meta+Alt+ArrowUp");
    await expect(pinned).toHaveText([/Main/u, /Garden plan/u, /Lisbon trip/u]);
    await expect
      .poll(async () =>
        (await phone.snapshot()).spaces
          .filter((space) => space.isPinned && !space.isMain)
          .sort((lhs, rhs) => ((lhs.pinOrder ?? "") < (rhs.pinOrder ?? "") ? -1 : 1))
          .map((space) => space.title),
      )
      .toEqual(["Garden plan", "Lisbon trip"]);
  } finally {
    await phone.disconnect();
  }
  await page.screenshot({ path: testInfo.outputPath("engine-window.png"), animations: "disabled" });
});

test("opens a Space and follows live changes from the engine", async ({ page, engine }, testInfo) => {
  await connected(page);
  const phone = await otherClient(engine!);
  try {
    const space = await phone.createSpace({ title: "Lisbon trip" });
    // An unpinned Space is in the open sidebar.
    await page.getByRole("button", { name: /^Show sidebar/u }).click();
    await page.getByRole("navigation", { name: "Spaces" }).getByRole("button", { name: /^Lisbon trip/u }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
    const conversation = page.getByRole("main", { name: "Lisbon trip" });
    await expect(conversation.getByRole("list", { name: "Messages" }).getByRole("listitem")).toHaveCount(0);

    await phone.renameSpace(space.id, "Porto trip");
    await expect(page.getByRole("heading", { level: 1, name: "Porto trip" })).toBeVisible();

    const opened = await phone.selectSpace(space.id);
    await phone.send({ spaceId: space.id, selection: opened?.selection ?? "", text: "Plan three days in Porto.", attachments: [] });
    await expect(page.getByRole("main", { name: "Porto trip" }).getByRole("listitem").first()).toHaveText(
      "Plan three days in Porto.",
    );
    await page.screenshot({ path: testInfo.outputPath("engine-conversation.png"), animations: "disabled" });
  } finally {
    await phone.disconnect();
  }

  // A stopped engine keeps the Space readable and offers Start, which connects again.
  const call = (method: string) => page.evaluate((name) => window.botto.call(name as never, [] as never), method);
  expect(await call("stopEngine")).toEqual({ ok: true });
  const banner = page.getByRole("status").filter({ hasText: "Botto isn’t running. Your draft is safe." });
  await expect(banner).toBeVisible({ timeout: 20_000 });
  await banner.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status").filter({ hasText: /running|connection|Reconnecting/u })).toHaveCount(0, { timeout: 40_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Porto trip" })).toBeVisible();
});

test.describe("on an engine without a model", () => {
  test.use({ engineModel: false });

  test("shows the bot and no Spaces", async ({ page }) => {
    await connected(page);
    await expect(spaceTiles(page)).toHaveCount(0);
  });
});

/** Presses Tab until `target` has focus, so it's reachable by keyboard. */
async function tabTo(page: Page, target: Locator, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("an archived Space says so and unarchives in place, and Settings names the engine's port and data folder", async ({ app, page, engine }) => {
  await connected(page);
  const phone = await otherClient(engine!);
  try {
    const space = await phone.createSpace({ title: "Old errands" });
    await phone.setSpaceArchived(space.id, true);
  } finally {
    await phone.disconnect();
  }

  // Opened from Home's Archived list, by keyboard.
  const archivedList = page.getByRole("button", { name: "Archived · 1" });
  await tabTo(page, archivedList);
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("list", { name: "Archived Spaces" }).getByRole("button", { name: /^Old errands/u }));
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Old errands" });
  await expect(room.getByText("This Space is archived.")).toBeVisible({ timeout: 20_000 });
  await expect(room.getByRole("textbox", { name: "Message Botto" })).toHaveCount(0);

  // Unarchive: the engine keeps it, and the composer takes the bar's place with focus.
  await tabTo(page, room.getByRole("button", { name: "Unarchive" }));
  await page.keyboard.press("Enter");
  await expect(room.getByRole("textbox", { name: "Message Botto" })).toBeFocused({ timeout: 20_000 });
  // It opens again as it comes back, so it follows along, with nothing to fix.
  await page.waitForTimeout(3_000);
  await expect(room.getByText("Old errands isn’t following along right now.")).toHaveCount(0);
  await expect(room.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("main", { name: "Old errands" })).toBeVisible();
  const reader = await otherClient(engine!);
  try {
    const { spaces } = await reader.snapshot();
    expect(spaces.find((space) => space.title === "Old errands")?.isArchived).toBe(false);
  } finally {
    await reader.disconnect();
  }

  // Settings names the port and folder this engine was started with.
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("settings")?.click());
  const settings = page.getByRole("region", { name: "Engine" });
  await expect(settings.getByText(String(engine!.port), { exact: true })).toBeVisible();
  await expect(settings.getByText(engine!.baseDir, { exact: true })).toBeVisible();
});
