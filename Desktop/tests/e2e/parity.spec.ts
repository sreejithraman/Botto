// W16: the BottoMac parity checklist (docs/agents/verification/features/desktop.md)
// on a disposable real engine. Each test is titled with its assertion ID. A gap
// the checklist records is `test.fail` with its follow-up ID, so the suite passes
// while the gap is open and fails once it closes, as a prompt to update the
// record. Something that lands with a pending PR is skipped and names it, and so
// is a row left out on purpose, which names its decision.
//
// Run with `npm run test:e2e:parity`. Set BOTTO_PARITY_SHOTS to a folder to keep
// the screenshots. The W39 cases alone can opt into an approved Codex sign-in.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";

import { EngineBottoService } from "../../src/core/engineService.ts";
import { routePairingURL } from "@botto/core/pairing";
import type { MenuBarItem } from "../../src/main/menuBar/index.ts";
import { type EngineSandbox, MemoryCredentials, parityModel } from "../engine/disposableEngine.ts";
import { closeBotto, expect as baseExpect, chooseFromMenuBar, launchBotto, menuBarLabels, previewFrom, shootMenuBar, test } from "./fixtures.ts";
import { readQRCode } from "./qr.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:parity) to run against a real engine.");
test.use({ service: "engine" });
test.describe.configure({ timeout: 120_000 });
// A real engine on a shared Mac answers more slowly than the fake.
const expect = baseExpect.configure({ timeout: 15_000 });

/** The whole window in light and dark, with `mask` covered (pairing codes and this Mac's addresses stay out of proof). */
async function shoot(
  page: Page, testInfo: TestInfo, name: string, mask: Locator[] = [],
  inspect?: (theme: "light" | "dark") => Promise<void>,
): Promise<void> {
  const folder = process.env["BOTTO_PARITY_SHOTS"];
  if (folder) mkdirSync(folder, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
    await page.waitForTimeout(150);
    await inspect?.(theme);
    const file = `${name}-${theme}.png`;
    await page.screenshot({ path: folder ? join(folder, file) : testInfo.outputPath(file), animations: "disabled", mask });
  }
  await page.evaluate(() => delete document.documentElement.dataset["theme"]);
}

/** Home is showing with nothing between the window and the engine. */
async function connected(page: Page): Promise<void> {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole("status").filter({ hasText: /connection|Reconnecting/u })).toHaveCount(0, { timeout: 30_000 });
}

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

/** The sidebar's find-or-start field, which ⌘K opens the sidebar at. */
const findField = (page: Page) => page.getByRole("complementary", { name: "Sidebar" }).getByRole("combobox", { name: "Find or start a Space" });
const findResults = (page: Page) => page.getByRole("listbox", { name: "Spaces and files" });

/** Chooses an app-menu item by its id, as a click in the menu bar does. */
const fromAppMenu = (app: ElectronApplication, id: string) => app.evaluate(({ Menu }, id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.click(), id);

/** Chooses an item from the bot's own menu, on the Main Space in the open sidebar. */
async function fromBotMenu(page: Page, item: string): Promise<void> {
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const toggle = sidebar.getByRole("button", { name: /^(Show|Hide) sidebar/u });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await sidebar.getByRole("button", { name: /^More for /u }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

const tiles = (page: Page) =>
  page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 });

/** Chooses `item` from a Space card's menu on Home. */
async function fromMenu(page: Page, title: string, item: string): Promise<void> {
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menu", { name: `Actions for ${title}` }).getByRole("menuitem", { name: item, exact: true }).click();
}

/** A Space as the other client reads it from the engine. */
async function read(phone: EngineBottoService, id: string) {
  return (await phone.snapshot()).spaces.find((space) => space.id === id);
}

const botFile = (engine: EngineSandbox | undefined) => JSON.parse(readFileSync(join(engine!.workspaceRoot, "bot.json"), "utf8"));

/** The bot's page, reached by its address (desktop.bot.a1 covers the bot's menu and ⌘I). */
async function openBotPage(page: Page, name = "Botto"): Promise<void> {
  await connected(page);
  await page.evaluate(() => (window.location.hash = "/bot"));
  await expect(page.getByRole("main", { name: `${name}’s page` })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Personality" })).toBeVisible({ timeout: 30_000 });
}

/** Settings, opened from the app menu's Settings… item. */
async function openSettings(app: ElectronApplication, page: Page): Promise<Locator> {
  await connected(page);
  const accelerator = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("settings")?.accelerator);
  expect(accelerator).toBe("Command+,");
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById("settings")!.click());
  const settings = page.getByRole("main", { name: "Settings" });
  await expect(settings.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  return settings;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("No port"))));
    });
  });
}

test.describe("desktop.engine", () => {
  test("desktop.engine.a1: launching starts the engine and connects to the bot", async ({ page }, testInfo) => {
    await connected(page);
    await expect(tiles(page)).toHaveText(["Botto"]);
    await shoot(page, testInfo, "home");
  });

  test("desktop.engine.a3: an engine that can't start says why, with one fix", async ({ engine }, testInfo) => {
    const missing = { ...engine!, wrapper: join(engine!.baseDir, "missing-engine") };
    const app = await launchBotto({ service: "engine", fakeSeed: "default", engine: missing, userData: testInfo.outputPath("user-data") });
    try {
      const page = await app.firstWindow();
      const problem = page.getByRole("alert");
      await expect(problem).toContainText("Botto couldn’t start", { timeout: 40_000 });
      await expect(problem.getByRole("button", { name: "Try again" })).toBeVisible();
      // The fix is a t3 path, so the problem leads to Settings.
      await expect(problem.getByRole("button", { name: "Open Settings" })).toBeVisible();
      await shoot(page, testInfo, "engine-failed");
    } finally {
      await closeBotto(app);
    }
  });

  test("desktop.engine.a5: a restarted engine reconnects, with the same Spaces", async ({ page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      await phone.createSpace({ title: "Restart proof" });
      await expect(tiles(page)).toContainText(["Restart proof"]);
      // Settings' Stop and Start are W27's; this is the same call they make.
      expect(await page.evaluate(() => window.botto.call("stopEngine", []))).toEqual({ ok: true });
      const stopped = page.getByRole("status").filter({ hasText: "Botto isn’t running. Your draft is safe." });
      await expect(stopped).toBeVisible({ timeout: 30_000 });
      await stopped.getByRole("button", { name: "Start" }).click();
      await connected(page);
      await expect(tiles(page)).toContainText(["Restart proof"]);
    } finally {
      await phone.disconnect();
    }
  });

  // Left out on purpose: the engine runs while Botto runs (docs/design/README.md, "Named divergences from BottoMac").
  test("desktop.engine.a6: the person can put Botto to sleep and wake it", async () => {
    test.skip(true, "Not carried over (W16-D1): the engine runs while Botto runs and stops on Quit.");
  });

  test("desktop.engine.a7: a menu bar item shows whether Botto is running, with Open Botto, pairing and Quit", async ({ app, page }) => {
    test.skip(process.platform !== "darwin", "The menu bar item is macOS's.");
    // BottoMac's menu bar extra without Sleep (W16-D1, option C): Restart and the log stay in Settings.
    await connected(page);
    await expect.poll(() => menuBarLabels(app)).toEqual(["Botto is running", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
    const folder = process.env["BOTTO_PARITY_SHOTS"];
    if (folder) await shootMenuBar(app, folder, "menu-bar");
    // Stopped, the face rests and the menu offers the window's own Start.
    expect(await page.evaluate(() => window.botto.call("stopEngine", []))).toEqual({ ok: true });
    await expect.poll(() => menuBarLabels(app), { timeout: 30_000 }).toEqual(["Botto isn’t running", "Start", "—", "Open Botto", "Pair a Phone…", "—", "Quit Botto"]);
    expect(await app.evaluate(() => (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.face())).toBe("resting");
    if (folder) await shootMenuBar(app, folder, "menu-bar-stopped");
    await chooseFromMenuBar(app, "start");
    await connected(page);
    await expect.poll(async () => (await menuBarLabels(app))?.[0], { timeout: 30_000 }).toBe("Botto is running");
  });

  test("desktop.engine.a11: closing the window leaves Botto running, and it opens again", async ({ app, page }) => {
    await connected(page);
    await page.close();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(0);
    const [reopened] = await Promise.all([
      app.waitForEvent("window", { timeout: 30_000 }),
      app.evaluate(({ app: electronApp }) => electronApp.emit("activate")),
    ]);
    await connected(reopened);
  });
});

test.describe("desktop.first-run", () => {
  test.describe("a fresh bot", () => {
    test.use({ engineBotSetUp: false });

    test("desktop.first-run.a1: setup saves the name and face, and names the Main Space", async ({ page, engine }, testInfo) => {
      await expect(page.getByRole("heading", { name: "Meet your new bot" })).toBeVisible({ timeout: 40_000 });
      await shoot(page, testInfo, "first-run");
      await page.getByRole("textbox", { name: "Your bot’s name" }).fill("Juno");
      await page.keyboard.press("Enter");
      // No provider CLI is on the engine's PATH, so the guide follows (desktop.first-run.a2).
      await expect(page.getByRole("heading", { name: "Juno needs a brain" })).toBeVisible({ timeout: 30_000 });
      expect(botFile(engine)).toMatchObject({ displayName: "Juno", look: { v: 2 }, avatar: { custom: true } });
      await shoot(page, testInfo, "provider-guide");
      await page.getByRole("button", { name: "Not now" }).click();
      await connected(page);
      await expect(tiles(page)).toHaveText(["Juno"]);
    });
  });

  test("desktop.first-run.a3: a set-up bot with no working provider gets help outside first run", async ({ page }, testInfo) => {
    // As BottoMac's provider banner: on Home and in every Space, with Show me how.
    const help = (place: Locator) => place.getByText("Botto needs Claude or Codex on this Mac to think.");
    await connected(page);
    const home = page.getByRole("main", { name: "Home" });
    await expect(help(home), "provider help on Home").toBeVisible({ timeout: 30_000 });
    await expect(home.getByRole("button", { name: "Show me how" })).toBeVisible();
    await shoot(page, testInfo, "home-provider-help");
    await page.getByRole("button", { name: "Botto", exact: true }).click();
    const room = page.getByRole("main", { name: "Botto" });
    await expect(room).toBeVisible({ timeout: 30_000 });
    // The Main Space is empty here, so it shows the whole guide in place of the line.
    await expect(room.getByRole("heading", { level: 2, name: "Botto needs a brain" })).toBeVisible();
    await expect(room.getByRole("list", { name: "Providers" })).toBeVisible();
    await expect(room.getByRole("button", { name: "Check again" })).toBeVisible();
  });
});

test.describe("desktop.spaces", () => {
  test("desktop.spaces.a1: Main first, then pinned, then the rest; archived Spaces aside", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      await phone.createSpace({ title: "Tax documents" });
      await phone.createSpace({ title: "Garden plan" });
      const pinned = await phone.createSpace({ title: "Lisbon trip" });
      await phone.setSpacePinned(pinned.id, true);
      const archived = await phone.createSpace({ title: "Old errands" });
      await phone.setSpaceArchived(archived.id, true);
      await expect(tiles(page)).toHaveText(["Botto", "Lisbon trip", "Tax documents", "Garden plan"]);
      await page.getByRole("button", { name: /Archived · 1/u }).click();
      await expect(page.getByRole("button", { name: "Restore Old errands" })).toBeVisible();
      await shoot(page, testInfo, "spaces");
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a2: typing a new name starts a Space", async ({ page, engine }) => {
    await connected(page);
    await page.keyboard.press("Meta+K");
    await expect(findField(page)).toBeFocused();
    await findField(page).fill("Bike repair");
    await expect(findResults(page).getByRole("option", { selected: true })).toContainText("Start “Bike repair”");
    await findField(page).press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Bike repair" })).toBeVisible();
    const phone = await otherClient(engine!);
    try {
      await expect.poll(async () => (await phone.snapshot()).spaces.some((space) => space.title === "Bike repair")).toBe(true);
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a3: New Space (⌘N) in the app menu starts a Space", async ({ app, page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const before = (await phone.snapshot()).spaces.length;
      const accelerator = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("new-space")?.accelerator);
      expect(accelerator).toBe("Command+N");
      await fromAppMenu(app, "new-space");
      await expect(page.getByRole("heading", { level: 1, name: "New space" })).toBeVisible();
      await expect.poll(async () => (await phone.snapshot()).spaces.length).toBe(before + 1);
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a4: any Space can be renamed, the Main Space included", async ({ page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const space = await phone.createSpace({ title: "Taxes" });
      await expect(page.getByRole("button", { name: "Taxes", exact: true })).toBeVisible();
      await fromMenu(page, "Taxes", "Rename…");
      await page.getByRole("textbox", { name: "Rename Taxes" }).fill("Taxes 2026");
      await page.keyboard.press("Enter");
      await expect.poll(async () => (await read(phone, space.id))?.title).toBe("Taxes 2026");

      await fromMenu(page, "Botto", "Rename…");
      await page.getByRole("textbox", { name: "Rename Botto" }).fill("Main renamed");
      await page.keyboard.press("Enter");
      await expect.poll(async () => (await phone.snapshot()).spaces.find((each) => each.isMain)?.title).toBe("Main renamed");
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a5: Spaces other than Main pin and unpin", async ({ page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const space = await phone.createSpace({ title: "Pin proof" });
      await expect(page.getByRole("button", { name: "Pin proof", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Actions for Botto" }).click();
      await expect(page.getByRole("menu", { name: "Actions for Botto" }).getByRole("menuitem")).toHaveText(["Open", "Rename…"]);
      await page.keyboard.press("Escape");
      await fromMenu(page, "Pin proof", "Pin");
      await expect.poll(async () => (await read(phone, space.id))?.isPinned).toBe(true);
      await fromMenu(page, "Pin proof", "Unpin");
      await expect.poll(async () => (await read(phone, space.id))?.isPinned).toBe(false);
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a5: a Space dragged from Home into the rail is pinned where it lands, in one pin (W26-F15)", async ({ page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const first = await phone.createSpace({ title: "First pin" });
      const second = await phone.createSpace({ title: "Second pin" });
      const dropped = await phone.createSpace({ title: "Dropped pin" });
      await phone.setSpacePinned(first.id, true);
      await phone.setSpacePinned(second.id, true);
      const rail = page.getByRole("navigation", { name: "Spaces" });
      await expect(rail.getByRole("button", { name: "Second pin", exact: true })).toBeVisible();
      const keys = async () => new Map((await phone.snapshot()).spaces.map((space) => [space.id, space.pinOrder]));
      const before = await keys();

      await page.locator(`.spaces__card[data-space-id="${dropped.id}"] .b-tile__open`).dragTo(rail.getByRole("button", { name: "Second pin", exact: true }));
      await expect.poll(async () => (await read(phone, dropped.id))?.isPinned).toBe(true);
      // Between the two, by its own key alone: the other pins keep theirs.
      const after = await keys();
      expect(after.get(first.id)).toBe(before.get(first.id));
      expect(after.get(second.id)).toBe(before.get(second.id));
      const key = after.get(dropped.id)!;
      expect(key > before.get(first.id)! && key < before.get(second.id)!).toBe(true);
      await expect(rail.getByRole("list", { name: "Pinned" }).getByRole("button", { name: /pin$/u })).toHaveText([/First pin/u, /Dropped pin/u, /Second pin/u]);
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a6: archive and restore; an open archived Space says so", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const space = await phone.createSpace({ title: "Archive proof" });
      await expect(page.getByRole("button", { name: "Archive proof", exact: true })).toBeVisible();
      await fromMenu(page, "Archive proof", "Archive");
      await expect.poll(async () => (await read(phone, space.id))?.isArchived).toBe(true);

      await page.getByRole("button", { name: /Archived · 1/u }).click();
      await page.getByRole("button", { name: "Restore Archive proof" }).click();
      await expect.poll(async () => (await read(phone, space.id))?.isArchived).toBe(false);

      await fromMenu(page, "Archive proof", "Archive");
      await page.getByRole("button", { name: /Archived · 1/u }).click();
      await page.getByRole("list", { name: "Archived Spaces" }).getByRole("button", { name: "Archive proof", exact: true }).click();
      const room = page.getByRole("main", { name: "Archive proof" });
      await expect(room).toBeVisible();
      await expect(room.getByText("Opening Archive proof…")).toBeHidden();
      await shoot(page, testInfo, "space-archived");
      // BottoMac swaps the composer for "This space is archived." and Unarchive. The toast's Undo doesn't count.
      await expect(room.getByText("This Space is archived.")).toBeVisible({ timeout: 10_000 });
      await room.getByRole("button", { name: "Unarchive" }).click();
      await expect.poll(async () => (await read(phone, space.id))?.isArchived).toBe(false);
      await expect(room.getByRole("textbox", { name: /^Message/u })).toBeFocused();
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a7: news from elsewhere shows unread, news in the open Space reads as seen, and reading clears it on the engine", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    /** Sends from the other client and waits for the run it starts to fail without a provider: its end is news too. */
    const sendFromPhone = async (spaceId: string, text: string) => {
      const opened = await phone.selectSpace(spaceId);
      await phone.send({ spaceId, selection: opened?.selection ?? "", text, attachments: [] });
      // The other client has the Space open, so it sees the run go from active to failed.
      await expect.poll(async () => (await phone.snapshot()).conversation?.activity?.reaction, { timeout: 30_000 }).toBe("failed");
    };
    try {
      const space = await phone.createSpace({ title: "Unread proof" });
      const elsewhere = await phone.createSpace({ title: "Elsewhere proof" });
      await expect(page.getByRole("button", { name: "Unread proof", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Elsewhere proof", exact: true })).toBeVisible();

      // News that settles in the visible, focused Space reads as seen on the engine.
      await page.getByRole("button", { name: "Unread proof", exact: true }).first().click();
      await page.bringToFront();
      await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
      const room = page.getByRole("main", { name: "Unread proof" });
      await expect(room.getByRole("textbox", { name: /^Message/u })).toBeVisible();
      await sendFromPhone(space.id, "Sent while it's open");
      await expect(room.getByText("Sent while it's open")).toBeVisible();
      await expect.poll(async () => (await read(phone, space.id))?.isUnread).toBe(false);

      // News in another Space stays unread meanwhile.
      await sendFromPhone(elsewhere.id, "Sent to another Space");
      await expect.poll(async () => (await read(phone, elsewhere.id))?.isUnread).toBe(true);
      expect((await read(phone, space.id))?.isUnread).toBe(false);
      await shoot(page, testInfo, "unread-open-space-read");

      // After leaving, news shows unread here and on the engine.
      await page.keyboard.press("Meta+Shift+H");
      await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
      await sendFromPhone(space.id, "Sent from another client");
      await expect.poll(async () => (await read(phone, space.id))?.isUnread).toBe(true);
      const card = page.getByRole("button", { name: "Unread proof, unread" }).first();
      await expect(card).toBeVisible();
      await expect(page.getByRole("button", { name: "Elsewhere proof, unread" }).first()).toBeVisible();
      await shoot(page, testInfo, "unread-after-leaving");
      await card.click();
      await expect.poll(async () => (await read(phone, space.id))?.isUnread).toBe(false);
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.spaces.a9: search finds Spaces and the bot's files", async ({ page, engine }) => {
    await connected(page);
    mkdirSync(join(engine!.workspaceRoot, "outputs", "trip"), { recursive: true });
    writeFileSync(join(engine!.workspaceRoot, "outputs", "trip", "kyoto-plan.md"), "# Kyoto\n");
    const phone = await otherClient(engine!);
    try {
      await phone.createSpace({ title: "Kyoto trip" });
      await page.keyboard.press("Meta+K");
      await findField(page).fill("kyoto");
      await expect(findResults(page).getByRole("option", { name: /Kyoto trip/u })).toBeVisible();
      await expect(findResults(page).getByRole("group", { name: "Files" }).getByRole("option", { name: /kyoto-plan\.md/u })).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await phone.disconnect();
    }
  });
});

test.describe("desktop.conversation", () => {
  test("desktop.conversation.a1: a Space follows messages sent elsewhere", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const space = await phone.createSpace({ title: "Porto trip" });
      await page.getByRole("button", { name: "Porto trip", exact: true }).click();
      const opened = await phone.selectSpace(space.id);
      await phone.send({ spaceId: space.id, selection: opened?.selection ?? "", text: "Plan three days in Porto.", attachments: [] });
      await expect(page.getByRole("main", { name: "Porto trip" }).getByRole("listitem").first()).toHaveText("Plan three days in Porto.");
      await shoot(page, testInfo, "space");
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.conversation.a2: a sent message lands on the engine; a failed run says so", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      await page.getByRole("button", { name: "Botto", exact: true }).click();
      const field = page.getByRole("textbox", { name: "Message Botto" });
      await field.fill("Hello from parity");
      await field.press("Enter");
      await expect(page.getByRole("list", { name: "Messages" })).toContainText("Hello from parity", { timeout: 30_000 });
      await expect
        .poll(async () => {
          const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
          return (await phone.selectSpace(main.id))?.messages.some((message) => message.text === "Hello from parity");
        })
        .toBe(true);
      // The run fails without a provider, and the conversation says why, with the next step.
      const notice = page.getByRole("list", { name: "Messages" }).getByRole("status");
      await expect(notice).toContainText("I need Claude or Codex on this Mac to answer.", { timeout: 30_000 });
      await expect(notice.getByRole("button", { name: "Show me how" })).toBeVisible();
      await expect(notice.getByRole("button", { name: "Show details" })).toBeVisible();
      await shoot(page, testInfo, "send-no-provider");
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.conversation.a3: each Space keeps its own draft", async ({ page, engine }) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      await phone.createSpace({ title: "Draft one" });
      await phone.createSpace({ title: "Draft two" });
      await expect(page.getByRole("button", { name: "Draft two", exact: true })).toBeVisible();
      const field = page.getByRole("textbox", { name: "Message Botto" });
      const visit = async (title: string) => {
        await page.keyboard.press("Meta+Shift+H");
        await page.getByRole("button", { name: title, exact: true }).click();
      };
      await visit("Draft one");
      await field.fill("First unsent draft");
      await visit("Draft two");
      await field.fill("Second unsent draft");
      await visit("Draft one");
      await expect(field).toHaveValue("First unsent draft");
      await visit("Draft two");
      await expect(field).toHaveValue("Second unsent draft");
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.conversation.a4: files attach by picker and drop, travel with the message, and open from it", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
      await page.getByRole("button", { name: "Botto", exact: true }).click();
      const room = page.getByRole("main", { name: "Botto" });
      await expect(room.getByRole("textbox", { name: "Message Botto" })).toBeVisible();

      const dropped = await page.evaluateHandle(() => {
        const data = new DataTransfer();
        data.items.add(new File(["dropped text"], "drop.txt", { type: "text/plain" }));
        return data;
      });
      await room.locator(".room__composer").dispatchEvent("drop", { dataTransfer: dropped });
      const chooser = page.waitForEvent("filechooser");
      await room.getByRole("button", { name: "Attach files" }).click();
      await (await chooser).setFiles({ name: "picked.txt", mimeType: "text/plain", buffer: Buffer.from("picked text") });

      const staged = room.getByRole("list", { name: "Files to send" });
      await expect(staged.getByRole("listitem")).toHaveCount(2);
      await staged.getByRole("button", { name: "Remove drop.txt" }).click();
      await expect(staged.getByRole("listitem")).toHaveCount(1);
      await expect(staged).not.toContainText("Attaching…", { timeout: 30_000 });
      await room.getByRole("button", { name: "Send" }).click();

      await expect(room.getByRole("list", { name: "Messages" })).toContainText("picked.txt", { timeout: 30_000 });
      await expect
        .poll(async () => (await phone.selectSpace(main.id))?.messages.some((message) => message.attachments.some((file) => file.name === "picked.txt")))
        .toBe(true);
      await shoot(page, testInfo, "attachments");
      const opener = room.getByRole("list", { name: "Messages" }).getByRole("button", { name: "Preview picked.txt" });
      await expect(opener).toBeVisible({ timeout: 5_000 });
    } finally {
      await phone.disconnect();
    }
  });

});

test.describe("W39 real model turns", { tag: "@real-model" }, () => {
  test.skip(!process.env["BOTTO_PARITY_CODEX_HOME"], "W39 needs an approved BOTTO_PARITY_CODEX_HOME for a real model turn.");
  const codex = { binary: process.env["BOTTO_PARITY_CODEX"] ?? "", home: process.env["BOTTO_PARITY_CODEX_HOME"] ?? "" };
  test.use({ engineCodex: codex });

  async function openMain(page: Page): Promise<Locator> {
    await connected(page);
    await page.getByRole("main", { name: "Home" }).getByRole("button", { name: /^Botto(?:,|$)/u }).first().click();
    const room = page.getByRole("main", { name: "Botto" });
    await expect(room.getByRole("textbox", { name: "Message Botto" })).toBeVisible();
    return room;
  }

  async function send(room: Locator, text: string): Promise<void> {
    await room.getByRole("textbox", { name: "Message Botto" }).fill(text);
    await room.getByRole("button", { name: "Send", exact: true }).click();
  }

  const questionPrompt = "Use the request_user_input tool now. Ask one question with header ‘Sample color’, prompt ‘Which sample color?’, and choices ‘Blue’ and ‘Green’. Wait for the answer. Reply ‘Sample selected: ’ followed by the answer. Do not run commands.";
  const replies = (room: Locator) => room.locator(".room__message--bot .rich-reply");
  const goHome = (page: Page) => page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+H" : "Control+Shift+H");

  test("desktop.requests.a1: decline a real approval in its Space", async ({ page, engine }, testInfo) => {
    const room = await openMain(page);
    const file = "w39-approval-probe.txt";
    await send(room, `Use the shell tool to run exactly: printf sample > ${file}. If the request is declined, reply exactly ‘Approval declined.’ and stop. Do not retry or run any other commands.`);
    const card = room.getByRole("article").filter({ hasText: file });
    await expect(card).toBeVisible({ timeout: 60_000 });
    await card.scrollIntoViewIfNeeded();
    await shoot(page, testInfo, "approval");
    await card.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(card).toBeHidden();
    await expect(replies(room).filter({ hasText: "Approval declined." })).toBeVisible({ timeout: 60_000 });
    expect(existsSync(join(engine!.workspaceRoot, file))).toBe(false);
  });

  test("desktop.requests.a3: answer a real question in its Space", async ({ page }, testInfo) => {
    const room = await openMain(page);
    await send(room, questionPrompt);
    const card = room.getByRole("article", { name: "Sample color" });
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.getByRole("textbox")).toHaveCount(0);
    await expect(card.getByRole("button")).toHaveText(["Blue", "Green"]);
    await card.scrollIntoViewIfNeeded();
    await shoot(page, testInfo, "question");
    await card.getByRole("button", { name: "Green", exact: true }).click();
    await expect(card).toBeHidden();
    await expect(replies(room).filter({ hasText: /Sample selected:\s*Green/i })).toBeVisible({ timeout: 60_000 });
  });

  test("W130: answer grouped Codex questions in one submission", async ({ page }, testInfo) => {
    const room = await openMain(page);
    await send(room, "Call request_user_input exactly once with two questions in the same call. First question: id color, header Sample color, prompt Which sample color?, options Blue and Green. Second question: id shape, header Sample shape, prompt Which sample shape?, options Circle and Square. Use the exact option labels and make both questions choice-only. Wait for both answers, then reply with the exact line Sample selected: [color] / [shape], substituting the selected labels. Do not run commands.");
    const card = room.getByRole("article", { name: "Questions", exact: true });
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.getByRole("textbox")).toHaveCount(0);
    const color = card.getByRole("group", { name: "Which sample color?" });
    const shape = card.getByRole("group", { name: "Which sample shape?" });
    await expect(color.getByText("Sample color", { exact: true })).toBeVisible();
    await expect(shape.getByText("Sample shape", { exact: true })).toBeVisible();
    await expect(color.getByRole("button")).toHaveText(["Blue", "Green"]);
    await expect(shape.getByRole("button")).toHaveText(["Circle", "Square"]);

    const submit = card.getByRole("button", { name: "Send answers" });
    const capture = (state: "unanswered" | "selected") => shoot(page, testInfo, `desktop-after-${state}`, [], async (theme) => {
      const appearance = await submit.evaluate((button) => {
        const style = getComputedStyle(button);
        const luminance = (rgb: string) => {
          const [red, green, blue] = rgb.slice(4, -1).split(", ").map((number) => {
            const channel = Number(number) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
        };
        const ink = luminance(style.color);
        const ground = luminance(style.backgroundColor);
        return {
          opacity: style.opacity,
          ratio: (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05),
        };
      });
      expect(appearance.opacity).toBe("1");
      expect(appearance.ratio).toBeGreaterThanOrEqual(4.5);
      console.log(`Send answers contrast (${state}, ${theme}): ${appearance.ratio.toFixed(2)}:1`);
    });
    await card.scrollIntoViewIfNeeded();
    await expect(submit).toBeDisabled();
    await capture("unanswered");
    await color.getByRole("button", { name: "Green", exact: true }).click();
    await expect(submit).toBeDisabled();
    await shape.getByRole("button", { name: "Square", exact: true }).click();
    await expect(card.getByRole("button", { pressed: true })).toHaveText(["Green", "Square"]);
    await expect(submit).toBeEnabled();
    await page.mouse.move(4, 4);
    await capture("selected");

    const composer = room.getByRole("textbox", { name: "Message Botto" });
    await expect(composer).toBeEditable();
    await expect(room.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    const draft = "A separate composer draft";
    const conversationState = () => page.evaluate(async () => {
      const snapshot = await window.botto.call("snapshot", []);
      if (!snapshot.ok || !snapshot.value.conversation) throw new Error("No open conversation");
      const { messages, pendingRequests, queuedMessages } = snapshot.value.conversation;
      return {
        messages: messages.map((message) => message.id),
        requests: pendingRequests.map((request) => request.id),
        queued: queuedMessages.map((message) => message.id),
      };
    });
    const waiting = await conversationState();
    await composer.fill(draft);
    await composer.press("Enter");
    await composer.press(process.platform === "darwin" ? "Meta+Enter" : "Control+Enter");
    await expect(composer).toHaveValue(draft);
    expect(await conversationState()).toEqual(waiting);

    await submit.click();
    await expect(card).toBeHidden();
    await expect(replies(room).filter({ hasText: /Sample selected:\s*Green\s*\/\s*Square/i })).toBeVisible({ timeout: 60_000 });
    await expect(composer).toHaveValue(draft);
  });

  test("desktop.spaces.a8: a real question appears and can be answered in Needs you", async ({ page, engine }, testInfo) => {
    await connected(page);
    const phone = await otherClient(engine!);
    try {
      const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
      const conversation = (await phone.selectSpace(main.id))!;
      await phone.send({ spaceId: main.id, selection: conversation.selection, text: questionPrompt, attachments: [] });
      const needs = page.getByRole("main", { name: "Home" }).getByRole("region", { name: "Needs you" });
      const summary = needs.getByRole("button", { name: "Answer here" });
      await expect(summary).toBeVisible({ timeout: 60_000 });
      await summary.click();
      const card = needs.getByRole("article", { name: "Sample color" });
      await expect(card.getByRole("button", { name: "Blue", exact: true })).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      await shoot(page, testInfo, "needs-you");
      await card.getByRole("button", { name: "Blue", exact: true }).click();
      await expect(card).toBeHidden();
      const room = await openMain(page);
      await expect(replies(room).filter({ hasText: /Sample selected:\s*Blue/i })).toBeVisible({ timeout: 60_000 });
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.conversation.a6: work is shown and a Markdown reply streams into the Space", async ({ page }, testInfo) => {
    const room = await openMain(page);
    await send(room, "Return Markdown only, with a level-two heading ‘Sample garden’ followed by a numbered list of 32 distinct plants. Write a short sentence for every plant. End with the exact standalone sentence ‘Garden list complete.’ Do not use tools.");
    await expect(room.getByRole("status").filter({ hasText: /^Botto is /u })).toBeVisible();
    const streaming = room.locator(".rich-reply--streaming");
    await expect(streaming.getByRole("heading", { name: "Sample garden" })).toBeVisible({ timeout: 60_000 });
    expect(await streaming.innerText({ timeout: 1_000 })).not.toContain("Garden list complete.");
    await shoot(page, testInfo, "streaming");
    const finished = replies(room).filter({ hasText: "Garden list complete." });
    await expect(finished.getByRole("listitem")).toHaveCount(32, { timeout: 60_000 });
    await expect(streaming).toHaveCount(0);
    await expect(finished.getByRole("heading", { name: "Sample garden" })).toBeVisible();
  });

  test("desktop.conversation.a7: another client's message queues behind a live turn", async ({ page, engine }, testInfo) => {
    const room = await openMain(page);
    await send(room, questionPrompt);
    const card = room.getByRole("article", { name: "Sample color" });
    await expect(card).toBeVisible({ timeout: 60_000 });
    const phone = await otherClient(engine!);
    try {
      const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
      const conversation = (await phone.selectSpace(main.id))!;
      expect(conversation.isWorking).toBe(true);
      const second = "Reply with exactly ‘Second sample received.’ Do not use tools.";
      await phone.send({ spaceId: main.id, selection: conversation.selection, text: second, attachments: [] });
      const queued = room.getByRole("list", { name: "Messages" }).getByRole("listitem").filter({ hasText: second });
      await expect(queued).toHaveCount(1);
      await expect(queued.getByText("Waiting for this turn to finish")).toBeVisible();
      await queued.scrollIntoViewIfNeeded();
      await shoot(page, testInfo, "queued-message");
      await card.getByRole("button", { name: "Green", exact: true }).click();
      await expect(replies(room).filter({ hasText: /Sample selected:\s*Green/i })).toBeVisible({ timeout: 60_000 });
      await expect(queued.getByText("Waiting for this turn to finish")).toHaveCount(0);
      await expect(queued).toHaveCount(1);
      await expect(replies(room).filter({ hasText: "Second sample received." })).toBeVisible({ timeout: 60_000 });
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.conversation.a5, desktop.bot.a7: choose models for a Space and for new Spaces", async ({ page, engine }, testInfo) => {
    const room = await openMain(page);
    const phone = await otherClient(engine!);
    try {
      const models = await phone.listModels();
      expect([...new Set(models.map((model) => model.providerInstanceId))]).toEqual(["codex"]);
      const small = models.find((model) => model.modelId === parityModel)!;
      const alternate = models.find((model) => model.modelId !== parityModel)!;
      expect(small, `${parityModel} is offered by Codex`).toBeDefined();
      expect(alternate, "Codex offers a second model").toBeDefined();
      const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
      const modelButton = room.getByRole("button", { name: /^Model:/u });
      const choices = room.getByRole("menu", { name: "Model for this Space" }).getByRole("menuitemradio");
      await modelButton.click();
      await expect(choices).toHaveText(models.map((model) => model.label));
      await choices.getByText(alternate.label, { exact: true }).click();
      await expect.poll(async () => (await read(phone, main.id))?.model).toMatchObject({ providerInstanceId: "codex", model: alternate.modelId });
      await modelButton.click();
      await shoot(page, testInfo, "model-choice");
      await choices.getByText(small.label, { exact: true }).click();
      await expect.poll(async () => (await read(phone, main.id))?.model).toMatchObject({ providerInstanceId: "codex", model: parityModel });
      await send(room, "Reply with exactly ‘Small model ready.’ Do not use tools.");
      await expect(replies(room).filter({ hasText: "Small model ready." })).toBeVisible({ timeout: 60_000 });

      await goHome(page);
      await openBotPage(page);
      const defaults = page.getByRole("region", { name: "Default model" });
      await defaults.getByRole("button", { name: /^Default model:/u }).click();
      await page.getByRole("menuitemradio", { name: `${alternate.label} · ${alternate.providerName}`, exact: true }).click();
      await expect.poll(() => botFile(engine)).toMatchObject({ model: alternate.modelId, providerInstanceID: "codex" });
      await expect(defaults.getByRole("button", { name: `Default model: ${alternate.label}` })).toBeVisible();
      await shoot(page, testInfo, "default-model");
      const chosen = { providerInstanceId: "codex", model: alternate.modelId };
      await phone.disconnect();
      await phone.connect();
      expect((await phone.snapshot()).bot?.defaultModel).toMatchObject(chosen);
      expect((await phone.createSpace()).model).toMatchObject(chosen);
      await defaults.getByRole("button", { name: /^Default model:/u }).click();
      await page.getByRole("menuitemradio", { name: "Automatic", exact: true }).click();
      await expect(defaults.getByRole("button", { name: "Default model: Automatic" })).toBeVisible();
      await expect.poll(() => {
        const { model, providerInstanceID } = botFile(engine);
        return { model, providerInstanceID };
      }).toStrictEqual({ model: undefined, providerInstanceID: undefined });
    } finally {
      await phone.disconnect();
    }
  });

  test.describe("with Workflows enabled", () => {
    test.use({ engineCodex: { ...codex, workflows: true } });

    test("desktop.bot.a6, desktop.conversation.a9: turn on a workflow, answer its run in the Space, then pause and delete it", async ({ page, engine }, testInfo) => {
      await openBotPage(page);
      const phone = await otherClient(engine!);
      try {
        const main = (await phone.snapshot()).spaces.find((space) => space.isMain)!;
        const routines = page.getByRole("region", { name: "Routines" });
        const name = "Parity garden note";
        const saved = async () => (await phone.listWorkflowRoutines()).find((routine) => routine.proposal.name === name);
        await routines.getByRole("button", { name: "Add a routine" }).click();
        const form = routines.getByRole("form", { name: "New routine" });
        await form.getByRole("textbox", { name: "Name" }).fill(name);
        await form.getByRole("textbox", { name: "What should Botto do?" }).fill("Reply with exactly ‘Routine garden note ready.’ Do not use tools.");
        await form.getByRole("switch", { name: "Ask before each run" }).click();
        // Keep the next scheduled occurrence hours away. Start the run explicitly through T3's CLI.
        const later = new Date(Date.now() + 12 * 60 * 60 * 1_000);
        await form.getByLabel("Time").fill(`${String(later.getHours()).padStart(2, "0")}:${String(later.getMinutes()).padStart(2, "0")}`);
        await form.getByRole("button", { name: "Review", exact: true }).click();
        await routines.getByRole("button", { name: "Turn on", exact: true }).click();
        const active = routines.getByRole("switch", { name: `${name} active` });
        await expect(active).toBeChecked();
        await expect.poll(saved).toMatchObject({ enabled: true, proposal: { spaceId: main.id } });
        await engine!.startOnlyWorkflow();

        await goHome(page);
        const room = await openMain(page);
        const card = room.getByRole("article", { name: `Run “${name}” in this Space?` });
        await expect(card).toBeVisible({ timeout: 40_000 });
        await card.scrollIntoViewIfNeeded();
        await shoot(page, testInfo, "workflow-routine");
        await card.getByRole("button", { name: "Run", exact: true }).click();
        await expect(replies(room).filter({ hasText: "Routine garden note ready." })).toBeVisible({ timeout: 60_000 });
        const runs = room.getByRole("list", { name: "Routine runs" });
        await expect(runs.getByRole("listitem")).toHaveText([`${name} · Finished in this Space`], { timeout: 60_000 });
        await runs.scrollIntoViewIfNeeded();
        await shoot(page, testInfo, "workflow-routine-finished");

        await goHome(page);
        await openBotPage(page);
        await active.click();
        await expect.poll(saved).toMatchObject({ enabled: false });
        await routines.getByRole("button", { name: `Delete ${name}` }).click();
        await page.getByRole("alertdialog", { name: "Delete this routine?" }).getByRole("button", { name: "Delete", exact: true }).click();
        await expect.poll(saved).toBeUndefined();
      } finally {
        await phone.disconnect();
      }
    });
  });

  test.describe("with workspace edits allowed", () => {
    test.use({ engineCodex: { ...codex, allowWorkspaceEdits: true } });

    test("W133 desktop.files.a1: text-classified configuration and data reply files preview and save", async ({ app, page, engine }, testInfo) => {
      const room = await openMain(page);
      const files = [
        { name: "w133-garden.ini", source: "[watering]\nplant=basil\ninterval_minutes=30\n" },
        { name: "w133-schedule.conf", source: "# Garden schedule\nstart = 08:00\nzone = greenhouse\n" },
        { name: "w133-readings.ndjson", source: '{"plant":"basil","watered":true}\n{"plant":"mint","watered":false}\n' },
        { name: "w133-garden.env", source: "GARDEN_MODE=demo\nGARDEN_ZONE=greenhouse\n" },
      ];
      const inputs = files.map(({ name, source }) => `${name}\n\`\`\`\n${source}\`\`\``).join("\n\n");
      const links = files.map(({ name }) => `@file:${name}`).join("\n");
      await send(room, `Use apply_patch to write these four garden fixtures to the current workspace with exactly the bytes between the fences, including each final newline. Reply with these @file lines outside any fence:\n${links}\n\n${inputs}`);
      const cards = room.getByRole("list", { name: "Files in this reply" });
      await expect(cards.getByRole("button", { name: /^Preview /u })).toHaveCount(files.length, { timeout: 60_000 });

      async function previewAndSave(name: string, bytes: Buffer, previewText: string, truncated = false) {
        const preview = await previewFrom(app, () => cards.getByRole("button", { name: `Preview ${name}`, exact: true }).click());
        await expect.poll(() => preview.locator("code").textContent()).toBe(previewText);
        if (truncated) await expect(preview.getByRole("status")).toContainText("To keep the full file, choose Save…");
        if (!truncated && (name.endsWith(".ini") || name.endsWith(".ndjson"))) await shoot(preview, testInfo, `after-${name}`);
        await preview.close();

        const target = testInfo.outputPath(truncated ? `full-${name}` : name);
        await app.evaluate(({ dialog }, path) => {
          dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog;
        }, target);
        await cards.getByRole("button", { name: `More for ${name}` }).click();
        await page.getByRole("menuitem", { name: "Save…", exact: true }).click();
        await expect.poll(() => existsSync(target) && readFileSync(target).equals(bytes)).toBe(true);
      }

      for (const { name, source } of files) {
        const original = readFileSync(join(engine!.workspaceRoot, name));
        expect(original).toEqual(Buffer.from(source));
        await previewAndSave(name, original, source);
      }

      const config = files[0]!;
      const configPath = join(engine!.workspaceRoot, config.name);
      const large = Buffer.from(config.source + "# Water the basil\n".repeat(4_000) + "TAIL");
      writeFileSync(configPath, large);
      await previewAndSave(config.name, large, large.subarray(0, 64 * 1024).toString("utf8"), true);

      const other = await otherClient(engine!);
      try {
        const main = (await other.snapshot()).spaces.find((space) => space.isMain)!;
        await other.selectSpace(main.id);
        const outside = join(engine!.workspaceRoot, "..", "outside.ini");
        writeFileSync(outside, "[outside]\n");
        symlinkSync(outside, join(engine!.workspaceRoot, "outside-link.ini"));
        const download = (path: string) => other.downloadAttachment({
          name: config.name, path, mimeType: "application/octet-stream",
        }, { spaceId: main.id });
        await expect(download(configPath)).resolves.toMatchObject({ data: new Uint8Array(large) });
        for (const path of [outside, "../outside.ini", "./outside-link.ini"]) {
          await expect(download(path)).rejects.toThrow();
        }
      } finally {
        await other.disconnect();
      }
    });

    test("W131 desktop.files.a1: text, CSV, JSON and code reply files preview and save their original bytes", async ({ app, page, engine }, testInfo) => {
      const room = await openMain(page);
      const files = [
        { name: "w131-notes.txt", source: "Garden notes\nWater the basil and mint.\n" },
        { name: "w131-plants.csv", source: 'Plant,Quantity\n"Basil, Genovese",2\nMint,3\n' },
        { name: "w131-plan.json", source: '{"garden":{"plants":["basil","mint"],"water":true}}\n' },
        { name: "w131-water.ts", source: 'export function water(plant: string): string {\n  return "Water " + plant;\n}\n' },
      ];
      const inputs = files.map(({ name, source }) => `${name}\n\`\`\`\n${source}\`\`\``).join("\n\n");
      const links = files.map(({ name }) => `@file:${name}`).join("\n");
      await send(room, `Use apply_patch to write these four files in the current workspace. Each file must have the exact bytes between its fences, including the final newline. Reply with only these @file lines, outside fences:\n${links}\n\n${inputs}`);
      const cards = room.getByRole("list", { name: "Files in this reply" });
      await expect(cards.getByRole("button", { name: /^Preview /u })).toHaveCount(4, { timeout: 60_000 });
      await cards.scrollIntoViewIfNeeded();
      await shoot(page, testInfo, "after-text-reply");

      async function save(name: string, target: string, bytes: Buffer) {
        await app.evaluate(({ dialog }, path) => {
          dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog;
        }, target);
        await cards.getByRole("button", { name: `More for ${name}` }).click();
        await page.getByRole("menuitem", { name: "Save…", exact: true }).click();
        await expect.poll(() => existsSync(target) && readFileSync(target).equals(bytes)).toBe(true);
      }

      for (const { name, source } of files) {
        const open = cards.getByRole("button", { name: `Preview ${name}`, exact: true });
        await expect(open).toBeEnabled({ timeout: 60_000 });
        const bytes = Buffer.from(source);
        expect(readFileSync(join(engine!.workspaceRoot, name))).toEqual(bytes);
        const preview = await previewFrom(app, () => open.click());
        if (name.endsWith(".csv")) {
          await expect(preview.getByRole("cell", { name: "Basil, Genovese" })).toBeVisible();
          await expect(preview.getByRole("row")).toHaveCount(3);
        } else if (name.endsWith(".json")) {
          const formatted = '{\n  "garden": {\n    "plants": [\n      "basil",\n      "mint"\n    ],\n    "water": true\n  }\n}';
          await expect.poll(() => preview.locator("code").textContent()).toBe(formatted);
          await expect(preview.locator(".viewer__gutter")).toHaveCount(0);
          await preview.getByRole("radio", { name: "Source" }).click();
          await expect.poll(() => preview.locator("code").textContent()).toBe(source);
          await preview.getByRole("radio", { name: "Formatted" }).click();
        } else {
          await expect.poll(() => preview.locator("code").textContent()).toBe(source);
        }
        await shoot(preview, testInfo, `after-${name}`);
        await preview.close();
        await save(name, testInfo.outputPath(name), bytes);
      }

      const notes = files[0]!;
      const notesPath = join(engine!.workspaceRoot, notes.name);
      const large = Buffer.from(notes.source + "A".repeat(128 * 1024) + "TAIL");
      writeFileSync(notesPath, large);
      try {
        const preview = await previewFrom(app, () => cards.getByRole("button", { name: `Preview ${notes.name}`, exact: true }).click());
        await expect(preview.getByRole("status")).toHaveText(
          "Showing about 66 KB of 131 KB. To keep the full file, choose Save… from its file card.",
        );
        await expect(preview.locator("code")).not.toContainText("TAIL");
        await shoot(preview, testInfo, "after-truncated-text");
        await preview.close();
        await save(notes.name, testInfo.outputPath("full-text.txt"), large);
      } finally {
        writeFileSync(notesPath, notes.source);
      }

      const other = await otherClient(engine!);
      try {
        const main = (await other.snapshot()).spaces.find((space) => space.isMain)!;
        await other.selectSpace(main.id);
        const outside = join(engine!.workspaceRoot, "..", "outside.txt");
        writeFileSync(outside, "outside the workspace\n");
        symlinkSync(outside, join(engine!.workspaceRoot, "outside-link.txt"));
        const download = (path: string) => other.downloadAttachment({
          name: notes.name, path, mimeType: "text/plain",
        }, { spaceId: main.id });
        expect((await download(notesPath)).data).toEqual(new Uint8Array(Buffer.from(notes.source)));
        for (const path of [outside, "../outside.txt", "./outside-link.txt"]) {
          await expect(download(path)).rejects.toThrow();
        }
      } finally {
        await other.disconnect();
      }
    });

    test("desktop.files.a1: a model's reply file previews and saves the bytes it wrote", async ({ app, page, engine }, testInfo) => {
      const room = await openMain(page);
      const file = "w39-garden-note.svg";
      const bytes = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120">\n  <rect width="240" height="120" rx="16" fill="#d5ebd1"/>\n  <text x="30" y="68" fill="#184c2f" font-size="24">Garden note</text>\n</svg>\n';
      await send(room, `Use apply_patch to create ${file} in the current workspace with exactly the following SVG, including the final newline. Reply with @file:${file} on its own line outside any code block.\n\n${bytes}`);
      const cards = room.getByRole("list", { name: "File in this reply" });
      const open = cards.getByRole("button", { name: `Preview ${file}` });
      await expect(open).toBeEnabled({ timeout: 60_000 });
      await open.scrollIntoViewIfNeeded();
      await shoot(page, testInfo, "reply-file");
      const preview = await previewFrom(app, () => open.click());
      await expect(preview.frameLocator("iframe.viewer__frame").getByText("Garden note", { exact: true })).toBeVisible();
      await shoot(preview, testInfo, "reply-file-preview");
      await preview.close();

      const target = testInfo.outputPath(file);
      await app.evaluate(({ dialog }, path) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog;
      }, target);
      await cards.getByRole("button", { name: `More for ${file}` }).click();
      await page.getByRole("menuitem", { name: "Save…" }).click();
      await expect(page.getByText(`Saved ${file}`)).toBeVisible();
      expect(readFileSync(join(engine!.workspaceRoot, file), "utf8")).toBe(bytes);
      expect(readFileSync(target, "utf8")).toBe(bytes);
    });
  });
});

test.describe("desktop.bot", () => {
  test("desktop.bot.a1: the bot's page can be found from the window, and with ⌘I", async ({ app, page }) => {
    await connected(page);
    await fromBotMenu(page, "Botto’s page");
    await expect(page.getByRole("main", { name: "Botto’s page" })).toBeVisible();
    await page.keyboard.press("Meta+Shift+H");
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    const accelerator = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("bot-page")?.accelerator);
    expect(accelerator).toBe("Command+I");
    await fromAppMenu(app, "bot-page");
    await expect(page.getByRole("main", { name: "Botto’s page" })).toBeVisible();
  });

  test("desktop.bot.a2: the name and look change, and stay changed after a relaunch", async ({ page, app, engine }, testInfo) => {
    await openBotPage(page);
    const name = page.getByRole("textbox", { name: "Name" });
    await name.fill("Juno");
    await name.press("Enter");
    await expect.poll(() => botFile(engine).displayName).toBe("Juno");
    // The bot's first look is random: pick a shape it doesn't have yet.
    const shape = botFile(engine).look.shape === "cat" ? "Bunny" : "Cat";
    await page.getByRole("button", { name: "Change look" }).click();
    await page.getByRole("dialog", { name: "Juno’s look" }).getByRole("radio", { name: shape, exact: true }).click();
    await expect.poll(() => botFile(engine).look.shape).toBe(shape.toLowerCase());
    await page.keyboard.press("Escape");
    await closeBotto(app);

    const again = await launchBotto({ service: "engine", fakeSeed: "default", engine, userData: testInfo.outputPath("user-data") });
    try {
      const reopened = await again.firstWindow();
      await openBotPage(reopened, "Juno");
      await expect(reopened.getByRole("textbox", { name: "Name" })).toHaveValue("Juno");
      expect(botFile(engine)).toMatchObject({ displayName: "Juno", look: { v: 2, shape: shape.toLowerCase() } });
    } finally {
      await closeBotto(again);
    }
  });

  test("desktop.bot.a3: personality and memory save themselves; a change made elsewhere keeps both", async ({ page, engine }, testInfo) => {
    await openBotPage(page);
    const soulFile = join(engine!.workspaceRoot, "SOUL.md");
    const soul = page.getByRole("textbox", { name: "Personality" });
    const memory = page.getByRole("textbox", { name: "What Botto remembers" });
    await soul.fill("A careful collaborator.");
    await expect.poll(() => readFileSync(soulFile, "utf8")).toBe("A careful collaborator.");
    await memory.fill("Remember metric units.");
    await expect.poll(() => readFileSync(join(engine!.workspaceRoot, "MEMORY.md"), "utf8")).toBe("Remember metric units.");

    writeFileSync(soulFile, "An external version.");
    await soul.fill("My pending version.");
    const other = page.getByRole("group", { name: "The other version of Personality" });
    await expect(other).toContainText("An external version.", { timeout: 30_000 });
    await expect(soul).toHaveValue("My pending version.");
    await shoot(page, testInfo, "bot-conflict");
    // Settle it, so nothing is left unsaved when the app closes.
    await other.getByRole("button", { name: "Use the other version" }).click();
  });

  test("desktop.bot.a4: skills are listed, and each opens", async ({ page, engine }) => {
    mkdirSync(join(engine!.workspaceRoot, "skills"), { recursive: true });
    writeFileSync(join(engine!.workspaceRoot, "skills", "parity.md"), "# Parity skill\n\nUseful skill text.");
    await openBotPage(page);
    await page.getByRole("region", { name: "Skills" }).getByRole("button", { name: "Parity" }).click();
    await expect(page.getByRole("dialog", { name: "Parity" })).toContainText("Useful skill text.");
  });

  test("desktop.bot.a5: routines are created, paused and deleted on the engine", async ({ page, engine }, testInfo) => {
    await openBotPage(page);
    const phone = await otherClient(engine!);
    try {
      const routines = page.getByRole("region", { name: "Routines" });
      const saved = async () => (await phone.listRoutines()).find((routine) => routine.name === "Parity brief");
      await routines.getByRole("button", { name: "Add a routine" }).click();
      const form = routines.getByRole("form", { name: "New routine" });
      await form.getByRole("textbox", { name: "Name" }).fill("Parity brief");
      await form.getByRole("textbox", { name: "What should Botto do?" }).fill("Summarize my notes.");
      await form.getByRole("radio", { name: "Weekdays" }).click();
      await form.getByLabel("Time").fill("07:45");
      await form.getByRole("button", { name: "Add", exact: true }).click();

      const active = routines.getByRole("switch", { name: "Parity brief active" });
      await expect(active).toBeChecked({ timeout: 30_000 });
      await expect
        .poll(saved)
        .toMatchObject({ prompt: "Summarize my notes.", enabled: true, schedule: { hour: 7, minute: 45, days: [1, 2, 3, 4, 5] } });
      await shoot(page, testInfo, "routines");

      await active.click();
      await expect.poll(async () => (await saved())?.enabled).toBe(false);
      await routines.getByRole("button", { name: "Delete Parity brief" }).click();
      await page.getByRole("alertdialog", { name: "Delete this routine?" }).getByRole("button", { name: "Delete", exact: true }).click();
      await expect.poll(saved).toBeUndefined();
    } finally {
      await phone.disconnect();
    }
  });

  test("desktop.bot.a8: the page lists what the bot made and shows its folder", async ({ page }, testInfo) => {
    await openBotPage(page);
    await shoot(page, testInfo, "bot-page");
    const made = page.getByRole("region", { name: "Made by Botto", exact: true });
    await expect(made).toBeVisible({ timeout: 5_000 });
    await expect(made.getByRole("button", { name: "Show in Finder: Botto’s folder" })).toBeVisible();
  });
});

test.describe("desktop.settings", () => {
  test("desktop.settings.a1: Settings shows the custom t3, the server port and the data folder", async ({ app, page, engine }) => {
    const engineGroup = (await openSettings(app, page)).getByRole("region", { name: "Engine" });
    await expect(engineGroup).toContainText(engine!.wrapper);
    await expect(engineGroup.getByText(String(engine!.port), { exact: true })).toBeVisible({ timeout: 5_000 });
    // Exactly: the custom t3's path starts with the data folder too.
    await expect(engineGroup.getByText(engine!.baseDir, { exact: true })).toBeVisible();
  });

  test("desktop.settings.a2: Check for Updates is in the app menu as well as Settings", async ({ app, page }) => {
    await connected(page);
    const labels = await app.evaluate(({ Menu }) => {
      const all: string[] = [];
      const walk = (menu: Electron.Menu | null | undefined) => {
        for (const item of menu?.items ?? []) {
          all.push(item.label);
          walk(item.submenu);
        }
      };
      walk(Menu.getApplicationMenu());
      return all;
    });
    expect(labels.some((label) => /^Check for Updates/u.test(label))).toBe(true);
  });

  test("desktop.settings.a3, desktop.engine.a8-a9: Settings opens with ⌘, and shows the t3 in use, its log and updates", async ({ app, page, engine }, testInfo) => {
    const settings = await openSettings(app, page);
    const engineGroup = settings.getByRole("region", { name: "Engine" });
    // desktop.engine.a9: the fixture runs the engine through a custom t3, as Settings would choose it.
    await expect(engineGroup).toContainText("Running");
    await expect(engineGroup).toContainText(engine!.wrapper);
    // desktop.engine.a8: the real engine's log, copied whole.
    await engineGroup.getByRole("button", { name: "Show Log" }).click();
    const sheet = page.getByRole("dialog", { name: "Engine log" });
    await expect(sheet.getByLabel("Engine log", { exact: true })).not.toBeEmpty();
    await sheet.getByRole("button", { name: "Copy Log" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Log copied");
    expect((await app.evaluate(({ clipboard }) => clipboard.readText())).length).toBeGreaterThan(0);
    await page.keyboard.press("Escape");

    const updates = settings.getByRole("region", { name: "Updates" });
    await expect(updates.getByRole("radio", { name: "Stable" })).toBeVisible();
    await expect(updates.getByRole("radio", { name: "Beta" })).toBeVisible();
    await expect(updates.getByRole("button", { name: "Check for Updates" })).toBeVisible();
    await shoot(page, testInfo, "settings", [page.locator(".settings__path")]);
  });
});

test.describe("desktop.notifications", () => {
  test("desktop.notifications.a2: with a relay set up, Settings copies a notification code for a route", async ({ engine }, testInfo) => {
    const saved = { relay: process.env["BOTTO_DESKTOP_PUSH_RELAY_URL"], port: process.env["BOTTO_DESKTOP_PUSH_PORT"] };
    let app: ElectronApplication | undefined;
    try {
      process.env["BOTTO_DESKTOP_PUSH_RELAY_URL"] = "https://relay.invalid";
      process.env["BOTTO_DESKTOP_PUSH_PORT"] = String(await freePort());
      const launched = await launchBotto({ service: "engine", fakeSeed: "default", engine, userData: testInfo.outputPath("user-data") });
      app = launched;
      const page = await launched.firstWindow();
      const notifications = (await openSettings(launched, page)).getByRole("region", { name: "Phone notifications" });
      const ready = notifications.getByText("Ready", { exact: true });
      const noNetwork = notifications.getByText("No network", { exact: true });
      await expect(ready.or(noNetwork)).toBeVisible({ timeout: 30_000 });
      test.skip(await noNetwork.isVisible(), "This Mac has no route a phone could use.");
      await launched.evaluate(({ clipboard }) => clipboard.writeText(""));
      await notifications.getByRole("button", { name: /^Copy .+ code$/u }).first().click();
      await expect.poll(() => launched.evaluate(({ clipboard }) => clipboard.readText())).not.toBe("");
      await notifications.scrollIntoViewIfNeeded();
      await shoot(page, testInfo, "settings-notifications", [page.locator(".settings__path")]);
    } finally {
      if (app) await closeBotto(app);
      for (const [key, value] of [["BOTTO_DESKTOP_PUSH_RELAY_URL", saved.relay], ["BOTTO_DESKTOP_PUSH_PORT", saved.port]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

test("desktop.pairing.a2: Pair a Phone… (⇧⌘P) is in the app menu and the bot's menu", async ({ app, page }) => {
  await connected(page);
  const pairing = page.getByRole("main", { name: "Pair a phone" });
  const accelerator = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("pair-phone")?.accelerator);
  expect(accelerator).toBe("Shift+Command+P");
  await fromAppMenu(app, "pair-phone");
  await expect(pairing).toBeVisible();
  await page.keyboard.press("Meta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await fromBotMenu(page, "Pair a Phone…");
  await expect(pairing).toBeVisible();
});

test("desktop.pairing.a1: a phone pairs with the code the window shows", async ({ page, engine, app }, testInfo) => {
  await connected(page);
  await fromBotMenu(page, "Pair a Phone…");
  const pairing = page.getByRole("main", { name: "Pair a phone" });
  const code = pairing.getByRole("img", { name: "Phone pairing code" });
  await expect(code.or(pairing.getByText("No way in yet"))).toBeVisible({ timeout: 30_000 });
  await shoot(page, testInfo, "pairing", [code, pairing.locator(".pairing__address")]);
  test.skip(await pairing.getByText("No way in yet").isVisible(), "This Mac has no route a phone could use.");

  const first = await readQRCode(code);
  await pairing.getByRole("button", { name: "Fresh link" }).click();
  await expect.poll(() => readQRCode(code)).not.toBe(first);
  const link = (await readQRCode(code))!;
  const copy = pairing.getByRole("button", { name: "Copy link" });
  await copy.click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  // The clipboard is the Mac's, shared with whatever else runs here: copy again until it holds the link.
  await expect
    .poll(async () => {
      if ((await app.evaluate(({ clipboard }) => clipboard.readText())) === link) return true;
      await copy.click();
      return false;
    })
    .toBe(true);

  const phone = new EngineBottoService({
    access: { origin: engine!.origin, pair: async () => routePairingURL(link, engine!.origin)! },
    credentials: new MemoryCredentials(),
    workspaceRoot: engine!.workspaceRoot,
  });
  try {
    await phone.connect();
    await expect(pairing.getByRole("heading", { name: /is on your phone now$/u })).toBeVisible({ timeout: 20_000 });
  } finally {
    await phone.disconnect();
  }
});

test("desktop.quit.a3: restarting the engine saves waiting prose first", async ({ app, page, engine }) => {
  // Putting Botto to sleep waits on W16-D1; Restart is the one way to stop the engine from the app.
  await openBotPage(page);
  await page.getByRole("textbox", { name: "Personality" }).fill("Saved before the restart.");
  // Restart before the pause ends: leaving the page starts the save, and Restart waits for it.
  // On a fast loopback engine that save may finish before Restart is pressed: this proves
  // the text survives a real restart. The fake's bot.spec cases hold the save open to prove the order.
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById("settings")!.click());
  const engineGroup = page.getByRole("main", { name: "Settings" }).getByRole("region", { name: "Engine" });
  const restart = engineGroup.getByRole("button", { name: "Restart" });
  await page.evaluate(() => {
    const seen: string[] = [];
    (globalThis as unknown as { engineStates: string[] }).engineStates = seen;
    window.botto.onEvent((event) => {
      if (event.type === "engine") seen.push(event.engine.state);
    });
  });
  // Settings takes focus as it opens; once it has, move to Restart.
  await expect(page.getByRole("main", { name: "Settings" })).toBeFocused();
  await restart.focus();
  await expect(restart).toBeFocused();
  await page.keyboard.press("Enter");
  // The engine really restarted: it went through starting and came back running.
  await expect
    .poll(() => page.evaluate(() => (globalThis as unknown as { engineStates: string[] }).engineStates), { timeout: 60_000 })
    .toEqual(expect.arrayContaining(["starting", "running"]));
  await expect(restart).not.toHaveAttribute("aria-busy", "true", { timeout: 60_000 });
  await expect(engineGroup).toContainText("Running", { timeout: 60_000 });
  await expect(engineGroup.getByRole("alert")).toHaveCount(0);
  expect(readFileSync(join(engine!.workspaceRoot, "SOUL.md"), "utf8")).toBe("Saved before the restart.");
});

test("desktop.quit.a1-a2: quitting saves waiting prose, and is refused when it can't", async ({ app, page, engine }, testInfo) => {
  await openBotPage(page);
  await page.getByRole("textbox", { name: "Personality" }).fill("Save on quit.");
  const closed = app.waitForEvent("close");
  void app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await closed;
  expect(readFileSync(join(engine!.workspaceRoot, "SOUL.md"), "utf8")).toBe("Save on quit.");

  const again = await launchBotto({ service: "engine", fakeSeed: "default", engine, userData: testInfo.outputPath("user-data") });
  try {
    const reopened = await again.firstWindow();
    await openBotPage(reopened);
    expect(await reopened.evaluate(() => window.botto.call("stopEngine", []))).toEqual({ ok: true });
    await expect(reopened.getByRole("status").filter({ hasText: "Botto isn’t running" })).toBeVisible({ timeout: 30_000 });
    await reopened.getByRole("textbox", { name: "Personality" }).fill("Unsaved after the engine stopped.");
    void again.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
    const question = reopened.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
    await expect(question).toBeVisible({ timeout: 30_000 });
    await expect(question.getByRole("button", { name: "Keep Botto open" })).toBeVisible();
    await expect(question.getByRole("button", { name: "Quit without saving" })).toBeVisible();
    await shoot(reopened, testInfo, "quit-refused");
    const ended = again.waitForEvent("close");
    await question.getByRole("button", { name: "Quit without saving" }).click().catch(() => undefined);
    await ended;
  } finally {
    await closeBotto(again).catch(() => undefined);
  }
});
