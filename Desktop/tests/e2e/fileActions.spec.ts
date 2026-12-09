// File actions on the fake, by keyboard alone (W35): a file sent in a message
// opens in its isolated preview and saves; the bot's outputs on its page,
// with See all, preview, Open with Default App, Show in Finder and Share; and
// the bot's folder in Finder. Finder, the default app and the share menu can't
// be watched, so they're stubbed and what each was given is checked: the
// output's own path for Finder and the default app, a private copy for Share.
// Nothing a page makes up reaches them, and only a document opens.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { closeBotto, expect, previewFrom, shellCalls, shootThemes as shoot, stubShell, tabTo, test, withFake } from "./fixtures.ts";

test.use({ fakeSeed: "bot" });

/** Folders a test made outside its own output; removed after it, pass or fail. */
const madeFolders: string[] = [];
test.afterEach(() => {
  for (const folder of madeFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
const tempFolder = (prefix: string) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  madeFolders.push(folder);
  return folder;
};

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

async function shootPreview(preview: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await preview.emulateMedia({ colorScheme });
    await preview.waitForTimeout(150);
    await preview.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
}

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
  const root = tempFolder("botto-w35-");
  await testInfo.attach("bot folder", { body: root });
  for (const output of outputs) {
    mkdirSync(join(root, output.relativePath, ".."), { recursive: true });
    writeFileSync(join(root, output.relativePath), output.text);
  }
  writeFileSync(join(root, "SOUL.md"), "Gentle.");
  await withFake(app, (fake, arg: { root: string; outputs: typeof outputs }) => {
    fake.changeBrain({ workspaceRoot: arg.root });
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

test("a file sent in a message opens in its preview, and saves", { tag: "@macos" }, async ({ app, page }, testInfo) => {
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
  await expect(card).toContainText("Table · 34 bytes");
  await tabTo(page, card);
  const sentMessage = room.getByRole("list", { name: "Messages" }).locator(":scope > li").filter({ hasText: "Here are today's receipts." });
  await expect(sentMessage.getByRole("button", { name: "Preview receipts.csv" })).toBeVisible();
  await shoot(page, testInfo, "message-attachment", room.getByRole("list", { name: "Messages" }));

  const preview = await previewFrom(app, () => page.keyboard.press("Enter"));
  await expect(preview.getByRole("table")).toContainText("Padaria");
  await shootPreview(preview, testInfo, "message-attachment-preview");
  await Promise.all([preview.waitForEvent("close"), preview.keyboard.press("Escape").catch(() => undefined)]);

  // The menu saves the file and offers Share on macOS. Finder is only for the bot's outputs.
  const menu = await openMenu(page, "receipts.csv");
  await expect(menu.getByRole("menuitem")).toHaveText(process.platform === "darwin"
    ? ["Preview", "Share…", "Save…"]
    : ["Preview", "Save…"]);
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

test("the bot's page lists what it made, with See all, and each file previews", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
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

/** Waits for the stubbed shell to be given something, and returns all it was given. */
async function nextCalls(app: ElectronApplication) {
  let calls: Awaited<ReturnType<typeof shellCalls>> = [];
  await expect.poll(async () => (calls = [...calls, ...(await shellCalls(app))]).length).toBeGreaterThan(0);
  return calls;
}

test("a file the bot made shows in Finder, opens in its default app, and shares a copy, from its own path only", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const root = await realFolder(app, testInfo);
  await stubShell(app);
  const made = await openBotPage(page);
  const temp = realpathSync(await app.evaluate(({ app: electronApp }) => electronApp.getPath("temp")));

  const menu = await openMenu(page, "lisbon-plan.md");
  await expect(menu.getByRole("menuitem")).toHaveText(["Preview", "Open with Default App", "Show in Finder", "Share…", "Save…"]);
  await shoot(page, testInfo, "file-actions-menu");

  await choose(page, menu, "Show in Finder");
  expect(await nextCalls(app)).toEqual([["show", join(root, "outputs", "lisbon-plan.md")]]);

  // Open with Default App opens the document itself, so what the person changes in it stays.
  await choose(page, await openMenu(page, "lisbon-plan.md"), "Open with Default App");
  expect(await nextCalls(app)).toEqual([["open", join(root, "outputs", "lisbon-plan.md")]]);

  // A web page, which could run when opened, isn't offered to the default app at all.
  const script = await openMenu(page, "chart.html");
  await expect(script.getByRole("menuitem")).toHaveText(["Preview", "Show in Finder", "Share…", "Save…"]);
  await page.keyboard.press("Escape");

  // Share offers a private copy, under the card’s menu button.
  const before = new Set(readdirSync(temp));
  await choose(page, await openMenu(page, "lisbon-plan.md"), "Share…");
  expect((await nextCalls(app)).map(([action, detail]) => `${action} ${detail.replace(/-?\d+,-?\d+$/u, "x,y")}`)).toEqual(["share main window at x,y"]);
  const [shareFolder] = readdirSync(temp).filter((name) => name.startsWith("botto-file-") && !before.has(name));
  const shared = join(temp, shareFolder ?? "", "lisbon-plan.md");
  expect(readFileSync(shared, "utf8")).toBe(outputs[0].text);

  // The bot's folder, from its own row.
  const folder = made.getByRole("button", { name: "Show in Finder: Pip’s folder" });
  await tabTo(page, folder);
  await page.keyboard.press("Enter");
  expect(await nextCalls(app)).toEqual([["show", root]]);

  // A listed file whose link leads out of the folder isn't shown, and a program isn't opened.
  const outside = tempFolder("botto-w35-outside-");
  writeFileSync(join(outside, "secret.txt"), "secret");
  symlinkSync(join(outside, "secret.txt"), join(root, "outputs", "notes.txt"));
  writeFileSync(join(root, "outputs", "setup.command"), "echo hi\n");
  await withFake(app, (fake, arg: { outputs: typeof outputs }) =>
    fake.setOutputs([
      { name: "notes.txt", relativePath: "outputs/notes.txt", mimeType: "text/plain", text: "secret" },
      { name: "setup.command", relativePath: "outputs/setup.command", mimeType: "text/plain", text: "echo hi\n" },
      ...arg.outputs,
    ]), { outputs });
  await page.evaluate(() => (window.location.hash = "/"));
  await openBotPage(page);
  await choose(page, await openMenu(page, "notes.txt"), "Show in Finder");
  await expect(made.getByRole("alert")).toHaveText("notes.txt didn’t show in Finder. That file isn’t in Botto’s folder. Try again");
  const program = await openMenu(page, "setup.command");
  await expect(program.getByRole("menuitem")).toHaveText(["Preview", "Show in Finder", "Share…", "Save…"]);
  await page.keyboard.press("Escape");
  expect(await shellCalls(app)).toEqual([]);

  // Nor does a path the page itself makes up: the bridge passes on only an
  // output's name, and the main process opens only a document, whatever the page asks.
  const refused = await page.evaluate(async (secret) => [
    await window.botto.showInFolder(secret as never),
    await window.botto.showInFolder({ kind: "output", relativePath: "outputs/../SOUL.md" }),
    await window.botto.showInFolder({ kind: "output", relativePath: "outputs/unlisted.md" }),
    await window.botto.openWithDefaultApp(secret as never),
    await window.botto.openWithDefaultApp({ kind: "botFolder" }),
    await window.botto.openWithDefaultApp({ kind: "output", relativePath: "outputs/notes.txt" }),
    await window.botto.openWithDefaultApp({ kind: "output", relativePath: "outputs/setup.command" }),
  ], join(outside, "secret.txt"));
  expect(refused.map((result) => (result.ok ? "ok" : `${result.error.code}: ${result.error.message}`))).toEqual([
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: That file isn’t in Botto’s folder.",
    "notFound: That file isn’t in Botto’s folder anymore.",
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: That file isn’t in Botto’s folder.",
    "invalid: Botto opens documents, pictures and media this way. Save it to open it another way.",
  ]);
  expect(await shellCalls(app)).toEqual([]);

  // Quitting takes the share copy with it, and leaves the bot's own file be.
  await closeBotto(app);
  expect(existsSync(shared)).toBe(false);
  expect(existsSync(join(root, "outputs", "lisbon-plan.md"))).toBe(true);
});
