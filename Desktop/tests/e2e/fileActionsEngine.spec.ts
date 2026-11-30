// W35 on a real engine: the bot's page lists what the bot made from the
// engine's own bot folder, and Show in Finder and Open with Default App reach
// exactly that file. Run with `npm run test:e2e:engine`.
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "./fixtures.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });
// Seeding and starting a real engine takes most of the default budget.
test.describe.configure({ timeout: 120_000 });

test("the bot's page shows the engine's outputs, and Finder gets their real path", async ({ app, page, engine }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout: 30_000 });
  const root = engine!.workspaceRoot;
  mkdirSync(join(root, "outputs", "trip"), { recursive: true });
  writeFileSync(join(root, "outputs", "trip", "plan.md"), "# Plan\n");
  await app.evaluate(({ shell }) => {
    const calls: string[][] = [];
    (globalThis as { shellCalls?: string[][] }).shellCalls = calls;
    shell.showItemInFolder = (path: string) => void calls.push(["show", path]);
    shell.openPath = async (path: string) => {
      calls.push(["open", path]);
      return "";
    };
  });
  const calls = () => app.evaluate(() => ((globalThis as { shellCalls?: string[][] }).shellCalls ?? []).splice(0));

  await page.evaluate(() => (window.location.hash = "/bot"));
  const made = page.getByRole("region", { name: "Made by Botto", exact: true });
  const card = made.getByRole("button", { name: "Preview plan.md" });
  await expect(card).toBeVisible({ timeout: 20_000 });

  await made.getByRole("button", { name: "More for plan.md" }).click();
  await page.getByRole("menuitem", { name: "Show in Finder" }).click();
  const real = realpathSync(root);
  await expect.poll(calls).toEqual([["show", join(real, "outputs", "trip", "plan.md")]]);

  await made.getByRole("button", { name: "More for plan.md" }).click();
  await page.getByRole("menuitem", { name: "Open with Default App" }).click();
  await expect.poll(calls).toEqual([["open", join(real, "outputs", "trip", "plan.md")]]);

  await made.getByRole("button", { name: "Show in Finder: Botto’s folder" }).click();
  await expect.poll(calls).toEqual([["show", real]]);
  await expect(made.getByText(root)).toBeVisible();
});
