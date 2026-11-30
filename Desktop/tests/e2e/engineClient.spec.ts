// W1's foundation smoke on Botto's engine service: the app's own supervisor runs
// the pinned T3 engine on a free port with temporary data, and the T3 client
// connects when it runs. Run with `npm run test:e2e:engine`; it needs the pinned
// engine archive (scripts/bundle-t3-engine.sh), so CI's fake run skips it.
import type { Space } from "../../src/contract/model.ts";
import { EngineBottoService } from "../../src/core/engineService.ts";
import { type EngineSandbox, MemoryCredentials } from "../engine/disposableEngine.ts";
import type { Page } from "@playwright/test";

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

/** Another Botto client on the same engine, as a phone would be. */
async function otherClient(engine: EngineSandbox): Promise<EngineBottoService> {
  const client = new EngineBottoService({
    access: { origin: engine.origin, pair: async () => engine.pair() },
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
  } finally {
    await phone.disconnect();
  }
  await page.screenshot({ path: testInfo.outputPath("engine-window.png") });
});

test("opens a Space and follows live changes from the engine", async ({ page, engine }, testInfo) => {
  await connected(page);
  const phone = await otherClient(engine!);
  try {
    const space = await phone.createSpace({ title: "Lisbon trip" });
    await page.getByRole("button", { name: "Lisbon trip", exact: true }).click();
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
    await page.screenshot({ path: testInfo.outputPath("engine-conversation.png") });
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
