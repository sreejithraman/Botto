// File actions on the fake, by keyboard alone (W35): a file sent in a message
// opens in its isolated preview and saves; the bot's outputs on its page,
// with See all, preview, Open with Default App, Show in Finder and Share; and
// the bot's folder in Finder. Finder and the default app can't be watched, so
// `shell` is stubbed and the exact path checked; nothing a page types reaches it.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test, withFake } from "./fixtures.ts";

test.use({ fakeSeed: "bot" });

type ShellCall = readonly [action: "show" | "open" | "share", detail: string];

/** Screenshots of `target` (or the window) in light and dark. */
async function shoot(page: Page, testInfo: TestInfo, name: string, target?: Locator): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
    await page.waitForTimeout(150);
    const path = testInfo.outputPath(`${name}-${theme}.png`);
    if (target) await target.screenshot({ path, animations: "disabled" });
    else await page.screenshot({ path, animations: "disabled" });
  }
  await page.evaluate(() => delete document.documentElement.dataset["theme"]);
}

/** Presses Tab until `target` has focus, as a keyboard user would. */
async function tabTo(page: Page, target: Locator, limit = 120): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Opens a card's menu by keyboard and returns it. */
async function openMenu(page: Page, name: string): Promise<Locator> {
  await tabTo(page, page.getByRole("button", { name: `More for ${name}` }).first());
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: `More for ${name}` });
  await expect(menu).toBeVisible();
  return menu;
}

/** Chooses a menu item by arrowing to it, then Enter. */
async function choose(page: Page, menu: Locator, label: string): Promise<void> {
  const item = menu.getByRole("menuitem", { name: label, exact: true });
  for (let i = 0; i < 8 && !(await item.evaluate((element) => element === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
}

/** The preview a keypress opens, once its viewer has drawn. */
async function previewFrom(app: ElectronApplication, press: () => Promise<void>): Promise<Page> {
  const opened = app.waitForEvent("window");
  await press();
  const preview = await opened;
  await preview.waitForLoadState("domcontentloaded");
  await expect(preview.locator(".viewer__head h1")).toBeVisible();
  return preview;
}

async function shootPreview(preview: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await preview.emulateMedia({ colorScheme });
    await preview.waitForTimeout(150);
    await preview.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
}

/** Finder, the default app and the share menu, stubbed in the main process to record what they were given. */
async function stubShell(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell, ShareMenu, BrowserWindow }) => {
    const calls: [string, string][] = [];
    (globalThis as { shellCalls?: [string, string][] }).shellCalls = calls;
    shell.showItemInFolder = (path: string) => void calls.push(["show", path]);
    shell.openPath = async (path: string) => {
      calls.push(["open", path]);
      return "";
    };
    ShareMenu.prototype.popup = function (options) {
      const window = options?.window;
      calls.push(["share", `${window === BrowserWindow.getAllWindows()[0] ? "main window" : "elsewhere"} at ${options?.x},${options?.y}`]);
    };
  });
}

const shellCalls = (app: ElectronApplication) =>
  app.evaluate(() => ((globalThis as { shellCalls?: ShellCall[] }).shellCalls ?? []).splice(0));

const outputs = [
  { name: "lisbon-plan.md", relativePath: "outputs/lisbon-plan.md", mimeType: "text/markdown", text: "# Lisbon\n\n- Day 1: Baixa\n- Day 2: Alfama\n" },
  { name: "rainfall.csv", relativePath: "outputs/rainfall.csv", mimeType: "text/csv", text: "Month,mm\nJan,99\nFeb,85\n" },
  { name: "chart.html", relativePath: "outputs/chart.html", mimeType: "text/html", text: "<!doctype html><title>Chart</title><p>Rainfall by month</p>" },
  { name: "packing.txt", relativePath: "outputs/trip/packing.txt", mimeType: "text/plain", text: "Sunscreen\nWalking shoes\n" },
  { name: "budget.py", relativePath: "outputs/budget.py", mimeType: "text/x-python", text: "def total(items):\n    return sum(items)\n" },
  { name: "itinerary.pdf", relativePath: "outputs/itinerary.pdf", mimeType: "application/pdf", text: "%PDF-1.1\n%%EOF\n" },
] as const;

/** A real bot folder with the outputs on disk, given to the fake. Returns its real path. */
async function realFolder(app: ElectronApplication, testInfo: TestInfo): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "botto-w35-")));
  testInfo.attach("bot folder", { body: root });
  for (const output of outputs) {
    mkdirSync(join(root, output.relativePath, ".."), { recursive: true });
    writeFileSync(join(root, output.relativePath), output.text);
  }
  writeFileSync(join(root, "SOUL.md"), "Gentle.");
  await withFake(app, (fake, arg: { root: string; outputs: typeof outputs }) => {
    fake.setWorkspaceRoot(arg.root);
    fake.setOutputs(arg.outputs);
  }, { root, outputs });
  return root;
}

async function openBotPage(page: Page): Promise<Locator> {
  await page.setViewportSize({ width: 1180, height: 860 });
  await page.evaluate(() => (window.location.hash = "/bot"));
  await expect(page.getByRole("main", { name: "Pip’s page" })).toBeVisible();
  const made = page.getByRole("region", { name: "Made by Pip", exact: true });
  await expect(made.getByRole("list", { name: "Made by Pip" })).toBeVisible();
  return made;
}

test("a file sent in a message opens in its preview, and saves", async ({ app, page }, testInfo) => {
  await page.setViewportSize({ width: 1180, height: 860 });
  const tile = page.getByRole("main", { name: "Home" }).getByRole("button", { name: /^Lisbon trip/u }).first();
  await tabTo(page, tile);
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Lisbon trip" });
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await expect(field).toBeVisible();

  // The system's file chooser stands in for the person picking a file.
  await room.locator('input[type="file"]').setInputFiles({ name: "receipts.csv", mimeType: "text/csv", buffer: Buffer.from("Shop,Total\nPadaria,4.20\nTram,3.00\n") });
  await expect(room.getByRole("list", { name: "Files to send" }).getByRole("listitem")).toHaveText(["receipts.csv"]);
  await field.focus();
  await page.keyboard.type("Here are today's receipts.");
  await page.keyboard.press("Enter");

  // The sent file is a card, not just its name: one press previews it.
  const sent = room.getByRole("list", { name: "Messages" }).getByRole("list", { name: "Attached files" }).last();
  const card = sent.getByRole("button", { name: "Preview receipts.csv" });
  await expect(card).toContainText("Text · 34 bytes");
  await tabTo(page, card);
  const sentMessage = room.getByRole("list", { name: "Messages" }).locator(":scope > li").filter({ hasText: "Here are today's receipts." });
  await expect(sentMessage.getByRole("button", { name: "Preview receipts.csv" })).toBeVisible();
  await shoot(page, testInfo, "message-attachment", room.getByRole("list", { name: "Messages" }));

  const preview = await previewFrom(app, () => page.keyboard.press("Enter"));
  await expect(preview.getByRole("table")).toContainText("Padaria");
  await shootPreview(preview, testInfo, "message-attachment-preview");
  await Promise.all([preview.waitForEvent("close"), preview.keyboard.press("Escape").catch(() => undefined)]);

  // Its menu saves it, and shares it; a message's file isn't in the bot's folder, so Finder isn't offered.
  const menu = await openMenu(page, "receipts.csv");
  await expect(menu.getByRole("menuitem")).toHaveText(["Preview", "Share…", "Save…"]);
  await shoot(page, testInfo, "message-attachment-menu");
  const target = testInfo.outputPath("saved-receipts.csv");
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog;
  }, target);
  await choose(page, menu, "Save…");
  await expect(page.getByText("Saved receipts.csv")).toBeVisible();
  expect(readFileSync(target, "utf8")).toBe("Shop,Total\nPadaria,4.20\nTram,3.00\n");

  // A file the host has lost says so, and offers Try again.
  await withFake(app, (fake) => fake.failNext("downloadAttachment", { code: "notFound", message: "That file is gone." }));
  await tabTo(page, card);
  await page.keyboard.press("Enter");
  await expect(sent.locator("..").getByRole("alert")).toHaveText("receipts.csv didn’t open. That file is gone. Try again");
});

test("the bot's page lists what it made, with See all, and each file previews", async ({ app, page }, testInfo) => {
  await realFolder(app, testInfo);
  const made = await openBotPage(page);
  const strip = made.getByRole("list", { name: "Made by Pip" });
  // The first four, in the host's order, then See all for every one.
  await expect(strip.getByRole("button", { name: /^(Preview|Save) / })).toHaveText([/lisbon-plan\.md/u, /rainfall\.csv/u, /chart\.html/u, /packing\.txt/u]);
  await expect(made.getByText("Pip’s folder")).toBeVisible();
  await made.scrollIntoViewIfNeeded();
  await shoot(page, testInfo, "made-by-botto", made);

  const seeAll = made.getByRole("button", { name: "See all 6 files made by Pip" });
  await tabTo(page, seeAll);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Made by Pip" });
  await expect(sheet.getByRole("list", { name: "Every file made by Pip" }).getByRole("listitem")).toHaveCount(6);
  await expect(sheet).toContainText("6 files");
  await shoot(page, testInfo, "made-by-botto-see-all");

  // A file previews from the sheet, as from the strip.
  const plan = sheet.getByRole("button", { name: "Preview rainfall.csv" });
  await tabTo(page, plan);
  const preview = await previewFrom(app, () => page.keyboard.press("Enter"));
  await expect(preview.getByRole("table")).toContainText("Jan");
  await shootPreview(preview, testInfo, "made-by-botto-preview");
  await Promise.all([preview.waitForEvent("close"), preview.keyboard.press("Escape").catch(() => undefined)]);

  await sheet.focus().catch(() => undefined);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(seeAll).toBeFocused();
});

test("a file the bot made shows in Finder, opens in its default app, and shares, from its own path only", async ({ app, page }, testInfo) => {
  const root = await realFolder(app, testInfo);
  await stubShell(app);
  const made = await openBotPage(page);

  const menu = await openMenu(page, "lisbon-plan.md");
  await expect(menu.getByRole("menuitem")).toHaveText(["Preview", "Open with Default App", "Show in Finder", "Share…", "Save…"]);
  await shoot(page, testInfo, "file-actions-menu");

  await choose(page, menu, "Show in Finder");
  await expect.poll(() => shellCalls(app)).toEqual([["show", join(root, "outputs", "lisbon-plan.md")]]);

  await choose(page, await openMenu(page, "lisbon-plan.md"), "Open with Default App");
  await expect.poll(() => shellCalls(app)).toEqual([["open", join(root, "outputs", "lisbon-plan.md")]]);

  // Share offers a private copy, under the card's menu button.
  const temp = await app.evaluate(({ app: electronApp }) => electronApp.getPath("temp"));
  const before = new Set(readdirSync(temp).filter((name) => name.startsWith("botto-share-")));
  await choose(page, await openMenu(page, "lisbon-plan.md"), "Share…");
  await expect.poll(async () => (await shellCalls(app)).map(([action, detail]) => `${action} ${detail.replace(/\d+,\d+$/u, "x,y")}`)).toEqual(["share main window at x,y"]);
  const copies = readdirSync(temp).filter((name) => name.startsWith("botto-share-") && !before.has(name));
  expect(copies).toHaveLength(1);
  const copy = join(temp, copies[0] ?? "", "lisbon-plan.md");
  expect(readFileSync(copy, "utf8")).toBe(outputs[0].text);

  // The bot's folder, from its own row.
  const folder = made.getByRole("button", { name: "Show in Finder: Pip’s folder" });
  await tabTo(page, folder);
  await page.keyboard.press("Enter");
  await expect.poll(() => shellCalls(app)).toEqual([["show", root]]);

  // A listed file whose link leads out of the folder is refused, and nothing reaches Finder.
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "botto-w35-outside-")));
  writeFileSync(join(outside, "secret.txt"), "secret");
  symlinkSync(join(outside, "secret.txt"), join(root, "outputs", "notes.txt"));
  await withFake(app, (fake, arg: { outputs: typeof outputs }) =>
    fake.setOutputs([{ name: "notes.txt", relativePath: "outputs/notes.txt", mimeType: "text/plain", text: "secret" }, ...arg.outputs]), { outputs });
  await page.evaluate(() => (window.location.hash = "/"));
  await openBotPage(page);
  await choose(page, await openMenu(page, "notes.txt"), "Show in Finder");
  await expect(made.getByRole("alert")).toHaveText("notes.txt didn’t show in Finder. That file isn’t in Botto’s folder. Try again");
  expect(await shellCalls(app)).toEqual([]);

  // Nor does a path the page itself makes up: the bridge sends the main process only an output's name.
  const refused = await page.evaluate(async (secret) => [
    await window.botto.showInFolder(secret as never),
    await window.botto.openWithDefaultApp({ kind: "output", relativePath: "outputs/../SOUL.md" }),
    await window.botto.openWithDefaultApp({ kind: "botFolder" }),
    await window.botto.showInFolder({ kind: "output", relativePath: "outputs/unlisted.md" }),
  ], join(outside, "secret.txt"));
  expect(refused.map((result) => (result.ok ? "ok" : `${result.error.code}: ${result.error.message}`))).toEqual([
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: That file isn’t in Botto’s folder.",
    "notFound: That file isn’t in Botto’s folder anymore.",
  ]);
  expect(await shellCalls(app)).toEqual([]);

  // Quitting takes the shared copies with it.
  await app.close();
  expect(existsSync(copy)).toBe(false);
  rmSync(outside, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});
