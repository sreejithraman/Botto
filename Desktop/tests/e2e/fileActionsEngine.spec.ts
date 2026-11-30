// W35 on a real engine: a file sent in a message opens from it; the bot's page
// lists what the bot made from the engine's own bot folder; Show in Finder gets
// exactly that file's path, and Open with Default App a private copy of it.
// Run with `npm run test:e2e:engine`.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { expect, previewFrom, shellCalls, stubShell, test } from "./fixtures.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });
// Seeding and starting a real engine takes most of the default budget.
test.describe.configure({ timeout: 120_000 });

test("a file sent in a message previews from it", async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Botto", exact: true }).click();
  const room = page.getByRole("main", { name: "Botto" });
  await expect(room.getByRole("textbox", { name: "Message Botto" })).toBeVisible();

  await room.locator('input[type="file"]').setInputFiles({ name: "receipts.csv", mimeType: "text/csv", buffer: Buffer.from("Shop,Total\nPadaria,4.20\n") });
  const staged = room.getByRole("list", { name: "Files to send" });
  await expect(staged.getByRole("listitem")).toHaveCount(1);
  await expect(staged).not.toContainText("Attaching…", { timeout: 30_000 });
  await room.getByRole("button", { name: "Send" }).click();

  // The engine holds the upload; the card downloads it back from the open Space.
  const card = room.getByRole("list", { name: "Attached files" }).last().getByRole("button", { name: "Preview receipts.csv" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const preview = await previewFrom(app, () => card.click());
  await expect(preview.getByRole("table")).toContainText("Padaria");
  await preview.close();
});

test("the bot's page shows the engine's outputs, and Finder and the default app get them", async ({ app, page, engine }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout: 30_000 });
  const root = engine!.workspaceRoot;
  mkdirSync(join(root, "outputs", "trip"), { recursive: true });
  writeFileSync(join(root, "outputs", "trip", "plan.md"), "# Plan\n");
  await stubShell(app);

  await page.evaluate(() => (window.location.hash = "/bot"));
  const made = page.getByRole("region", { name: "Made by Botto", exact: true });
  await expect(made.getByRole("button", { name: "Preview plan.md" })).toBeVisible({ timeout: 20_000 });
  const real = realpathSync(root);

  await made.getByRole("button", { name: "More for plan.md" }).click();
  await page.getByRole("menuitem", { name: "Show in Finder" }).click();
  await expect.poll(() => shellCalls(app)).toEqual([["show", join(real, "outputs", "trip", "plan.md")]]);

  await made.getByRole("button", { name: "More for plan.md" }).click();
  await page.getByRole("menuitem", { name: "Open with Default App" }).click();
  let opened = "";
  await expect.poll(async () => (opened = (await shellCalls(app))[0]?.[1] ?? opened)).not.toBe("");
  expect(basename(opened)).toBe("plan.md");
  expect(opened.startsWith(real)).toBe(false);
  expect(readFileSync(opened, "utf8")).toBe("# Plan\n");

  await made.getByRole("button", { name: "Show in Finder: Botto’s folder" }).click();
  await expect.poll(() => shellCalls(app)).toEqual([["show", real]]);
  await expect(made.getByText(root)).toBeVisible();
});
