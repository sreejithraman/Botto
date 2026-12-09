// The bot's page on the fake, by keyboard alone (W12): every section; a rename
// and a look change that survive a reload; personality and memory saving
// themselves; an expected-text conflict that keeps both versions; quitting
// refused while prose can't save; Restart and leaving the page never losing
// waiting prose (W41); routines created, answered and deleted; and
// the default model.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";

import { expect, test, withFake } from "./fixtures.ts";

test.use({ fakeSeed: "bot" });
// Several cases quit and relaunch Electron; give a loaded CI machine room.
test.describe.configure({ timeout: 60_000 });

// A test that ends with unsaved prose would hold the fixture's own Quit; end the app outright.
test.afterEach(async ({ app }) => {
  await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => undefined);
});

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
async function tabTo(page: Page, target: Locator, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Opens the bot's page. W26 puts it on the bot's own menu; here the route is enough. */
async function openBotPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1180, height: 860 });
  await page.evaluate(() => (window.location.hash = "/bot"));
  await expect(page.getByRole("main", { name: "Pip’s page" })).toBeVisible();
  await expect(section(page, "Personality").getByRole("textbox")).toBeVisible();
}

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const personality = (page: Page) => section(page, "Personality").getByRole("textbox", { name: "Personality" });
const memory = (page: Page) => section(page, "What Pip remembers").getByRole("textbox", { name: "What Pip remembers" });

/** Replaces a field's text by keyboard. */
async function retype(page: Page, field: Locator, text: string): Promise<void> {
  await tabTo(page, field);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

const brain = (app: ElectronApplication) => withFake(app, (fake) => fake.loadBrain());
const bot = (app: ElectronApplication) => withFake(app, async (fake) => (await fake.snapshot()).bot);

test("every section of the bot's page, reached by keyboard", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  await openBotPage(page);
  const hero = page.getByRole("complementary", { name: "Pip’s name and look" });
  await expect(hero.getByRole("img", { name: "Pip, waiting on you" })).toBeVisible();
  await shoot(page, testInfo, "01-page");

  // Tab order follows the page: name, look, personality, memory, skills, routines, model.
  await tabTo(page, hero.getByRole("textbox", { name: "Name" }));
  await tabTo(page, hero.getByRole("button", { name: "Change look" }));
  await tabTo(page, personality(page));
  await tabTo(page, memory(page));
  await shoot(page, testInfo, "02-personality-memory", page.locator(".bot-page__main"));

  const skills = section(page, "Skills");
  await tabTo(page, skills.getByRole("button", { name: "Trip Planner" }));
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Trip Planner" });
  await expect(sheet.getByRole("heading", { name: "Trip planner", exact: true })).toBeVisible();
  await expect(sheet).toContainText("Build day-by-day plans with travel times.");
  await shoot(page, testInfo, "03-skill");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(skills.getByRole("button", { name: "Trip Planner" })).toBeFocused();
  await shoot(page, testInfo, "04-skills", skills);

  const routines = section(page, "Routines");
  await tabTo(page, routines.getByRole("button", { name: "Add a routine" }));
  await expect(routines.getByRole("switch", { name: "Weekly review active" })).toBeChecked();
  await expect(routines).toContainText("Fri · 5:00 PM");
  await expect(routines).toContainText("Mon, Wed, Fri · 7:30 AM · asks in Garden plan");
  await routines.getByRole("article", { name: "Rain is likely today. Water the seedlings anyway?" }).scrollIntoViewIfNeeded();
  await shoot(page, testInfo, "05-routines", routines);

  const model = section(page, "Default model");
  await tabTo(page, model.getByRole("button", { name: "Default model: Claude Opus" }));
  await shoot(page, testInfo, "06-default-model", model);
});

test("a rename and a look change survive a reload", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  const hero = page.getByRole("complementary", { name: /’s name and look$/u });
  const name = hero.getByRole("textbox", { name: "Name" });
  await retype(page, name, "Pippa");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await bot(app))?.name).toBe("Pippa");
  await expect(page.getByRole("main", { name: "Pippa’s page" })).toBeVisible();

  // An empty name isn't a name: the field goes back to the bot's.
  await retype(page, name, " ");
  await page.keyboard.press("Tab");
  await expect(name).toHaveValue("Pippa");

  const hero2 = page.getByRole("complementary", { name: "Pippa’s name and look" });
  await expect(hero2).toBeVisible();
  await tabTo(page, hero2.getByRole("button", { name: "Change look" }));
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Pippa’s look" });

  // W22's picker: into the Shape group, Home to Bot, one right to Cat, Space picks it and saves.
  const shapes = sheet.getByRole("radiogroup", { name: "Shape" });
  await tabTo(page, shapes.locator('[role="radio"][tabindex="0"]'));
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await expect(shapes.getByRole("radio", { name: "Cat" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await bot(app))?.look?.shape).toBe("cat");
  expect((await bot(app))?.look).toMatchObject({ v: 2, shape: "cat", origin: "chosen" });
  await expect(shapes.getByRole("radio", { name: "Cat" })).toHaveAttribute("aria-checked", "true");
  await shoot(page, testInfo, "07-renamed-new-look");

  // A failed look change says so where it happened, and the saved look stays.
  await withFake(app, (fake) => fake.failNext("setLook", { code: "failed", message: "The engine said no." }));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(sheet.getByRole("alert")).toHaveText("The look didn’t change: The engine said no.");
  expect((await bot(app))?.look?.shape).toBe("cat");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(hero2.getByRole("button", { name: "Change look" })).toBeFocused();

  await page.reload();
  await expect(page.getByRole("main", { name: "Pippa’s page" })).toBeVisible();
  const reloaded = page.getByRole("complementary", { name: "Pippa’s name and look" });
  await expect(reloaded.getByRole("textbox", { name: "Name" })).toHaveValue("Pippa");
  await shoot(page, testInfo, "08-after-reload", reloaded);
  await tabTo(page, reloaded.getByRole("button", { name: "Change look" }));
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Pippa’s look" }).getByRole("radiogroup", { name: "Shape" }).getByRole("radio", { name: "Cat" }),
  ).toHaveAttribute("aria-checked", "true");
});

test("personality and memory save themselves a moment after typing stops", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  await retype(page, personality(page), "Cheerful and brief. Always offers one next step.");
  const soulStatus = section(page, "Personality").getByRole("status");
  await expect(soulStatus).toHaveText("Saving…");
  await expect(soulStatus).toHaveText("Saved");
  await retype(page, memory(page), "- Prefers metric units.\n- Has a cat called Miso.");
  await expect(section(page, "What Pip remembers").getByRole("status")).toHaveText("Saved");
  expect(await brain(app)).toMatchObject({
    soulMarkdown: "Cheerful and brief. Always offers one next step.",
    memoryMarkdown: "- Prefers metric units.\n- Has a cat called Miso.",
  });
  // Each save expected the text the host held before it: nothing else was replaced.
  const saves = (await withFake(app, (fake) => fake.mutationLog())).filter((call) => call.method === "saveSoul");
  expect(saves).toEqual([
    {
      method: "saveSoul",
      args: ["Cheerful and brief. Always offers one next step.", { expected: "# Pip\n\nWarm, brief and practical. Asks before doing anything irreversible.\n" }],
    },
  ]);
  await shoot(page, testInfo, "09-autosaved", page.locator(".bot-page__main"));

  // A save that fails says why, keeps the text, and tries again on request.
  await withFake(app, (fake) => fake.failNext("saveMemory", { code: "failed", message: "The disk is full." }));
  await retype(page, memory(page), "- Has a cat called Miso.");
  const memorySection = section(page, "What Pip remembers");
  await expect(memorySection.getByRole("status")).toHaveText("Couldn’t save yet: The disk is full.");
  await shoot(page, testInfo, "10-save-failed", memorySection);
  await tabTo(page, memorySection.getByRole("button", { name: "Try again" }));
  await page.keyboard.press("Enter");
  await expect(memorySection.getByRole("status")).toHaveText("Saved");
  expect((await brain(app)).memoryMarkdown).toBe("- Has a cat called Miso.");

  // Leaving and coming back shows what was saved.
  await page.reload();
  await openBotPage(page);
  await expect(personality(page)).toHaveValue("Cheerful and brief. Always offers one next step.");
});

test("a conflict keeps both versions until the person chooses", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  // Someone changes the personality on their phone while it's open here.
  await withFake(app, (fake) => fake.changeBrain({ soulMarkdown: "Formal and thorough. Cites sources." }));
  await retype(page, personality(page), "Playful, and keeps it short.");
  const soul = section(page, "Personality");
  await expect(soul.getByRole("status")).toHaveText("Not saved: this changed somewhere else.");
  const other = soul.getByRole("group", { name: "The other version of Personality" });
  await expect(other).toContainText("Formal and thorough. Cites sources.");
  await expect(personality(page)).toHaveValue("Playful, and keeps it short.");
  expect((await brain(app)).soulMarkdown).toBe("Formal and thorough. Cites sources.");
  await shoot(page, testInfo, "11-conflict", soul);

  await tabTo(page, other.getByRole("button", { name: "Keep mine" }));
  await page.keyboard.press("Enter");
  await expect(soul.getByRole("status")).toHaveText("Saved");
  await expect(other).toBeHidden();
  expect((await brain(app)).soulMarkdown).toBe("Playful, and keeps it short.");

  // The other way: take the version saved elsewhere.
  await withFake(app, (fake) => fake.changeBrain({ memoryMarkdown: "- Lives in Porto." }));
  await retype(page, memory(page), "- Lives in Lisbon.");
  const remembers = section(page, "What Pip remembers");
  const theirs = remembers.getByRole("group", { name: "The other version of What Pip remembers" });
  await tabTo(page, theirs.getByRole("button", { name: "Use the other version" }));
  await page.keyboard.press("Enter");
  await expect(memory(page)).toHaveValue("- Lives in Porto.");
  await expect(theirs).toBeHidden();
  expect((await brain(app)).memoryMarkdown).toBe("- Lives in Porto.");
});

/** Asks the app to quit, as ⌘Q does, and says whether it ended within `ms`. */
async function quit(app: ElectronApplication, ms = 3_000): Promise<boolean> {
  const closed = app.waitForEvent("close", { timeout: ms }).then(
    () => true,
    () => false,
  );
  await app.evaluate(({ app: electronApp }) => electronApp.quit());
  return closed;
}

test("quitting is refused while prose can't save, until it saves", async ({ app, page }, testInfo) => {
  await openBotPage(page);
  await withFake(app, (fake) => {
    fake.setConnection({ state: "disconnected", reason: "The engine stopped answering." });
  });
  await retype(page, personality(page), "Gentle, and asks before acting.");
  // W15 installs a staged update on will-quit; a refused Quit must never reach it.
  await app.evaluate(({ app: electronApp }) => {
    const count = globalThis as unknown as { willQuits: number };
    count.willQuits = 0;
    electronApp.on("will-quit", () => (count.willQuits += 1));
  });

  expect(await quit(app)).toBe(false);
  expect(await app.evaluate(() => (globalThis as unknown as { willQuits: number }).willQuits)).toBe(0);
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question).toContainText("Personality hasn’t saved yet. Botto isn't connected.");
  await expect(question.getByRole("button", { name: "Keep Botto open" })).toBeFocused();
  await shoot(page, testInfo, "12-quit-refused");

  // Copy keeps the text safe; the app stays open.
  await tabTo(page, question.getByRole("button", { name: "Copy the unsaved text" }));
  await page.keyboard.press("Enter");
  await expect(question.getByRole("status")).toHaveText("Copied. Paste it somewhere safe before you go.");
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe("Personality\n\nGentle, and asks before acting.");

  // Keep Botto open: back on the bot's page with the text still there.
  await tabTo(page, question.getByRole("button", { name: "Keep Botto open" }));
  await page.keyboard.press("Enter");
  await expect(question).toBeHidden();
  await expect(personality(page)).toHaveValue("Gentle, and asks before acting.");

  // Connected again, Try again saves it and the quit goes on.
  expect(await quit(app, 1_000)).toBe(false);
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await tabTo(page, question.getByRole("button", { name: "Try again" }));
  const closed = app.waitForEvent("close");
  // The app may be gone before the key press returns.
  await page.keyboard.press("Enter").catch(() => undefined);
  await closed;
});

test("quitting saves waiting prose first, then goes on", async ({ app, page }, testInfo) => {
  await openBotPage(page);
  // What the host holds as the app ends, written down before the process goes.
  const record = testInfo.outputPath("memory-at-quit.txt");
  await app.evaluate(({ app: electronApp }, path) => {
    const fake = (globalThis as unknown as { bottoFake: { brain: { memoryMarkdown: string } } }).bottoFake;
    electronApp.on("will-quit", () => {
      const fs = process.getBuiltinModule("node:fs");
      fs.writeFileSync(path, fake.brain.memoryMarkdown);
    });
  }, record);
  await retype(page, memory(page), "- Planning a trip to Porto in May.");
  // Quit before the pause ends: the edit saves on the way out, and nothing is asked.
  const closed = app.waitForEvent("close");
  void app.evaluate(({ app: electronApp }) => electronApp.quit());
  await closed;
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(record, "utf8")).toBe("- Planning a trip to Porto in May.");
});

test("quitting without saving is the person's choice", async ({ app, page }) => {
  await openBotPage(page);
  await withFake(app, (fake) => {
    for (let i = 0; i < 3; i++) fake.failNext("saveSoul", { code: "failed", message: "The disk is full." });
  });
  await retype(page, personality(page), "Never mind.");
  expect(await quit(app)).toBe(false);
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question).toContainText("The disk is full.");
  await tabTo(page, question.getByRole("button", { name: "Quit without saving" }));
  const closed = app.waitForEvent("close");
  // The app may be gone before the key press returns.
  await page.keyboard.press("Enter").catch(() => undefined);
  await closed;
});

test("a reload while the question is open keeps Botto open, and the next Quit asks the new page", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await openBotPage(page);
  await withFake(app, (fake) => {
    for (let i = 0; i < 3; i++) fake.failNext("saveSoul", { code: "failed", message: "The disk is full." });
  });
  await retype(page, personality(page), "Lost on reload.");
  expect(await quit(app)).toBe(false);
  await expect(page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" })).toBeVisible();
  await page.reload();
  await expect(personality(page)).toBeVisible();
  // The new page is the one asked: its own unsaved edit holds the next Quit.
  await withFake(app, (fake) => {
    for (let i = 0; i < 3; i++) fake.failNext("saveSoul", { code: "failed", message: "The disk is full." });
  });
  await retype(page, personality(page), "Unsaved after the reload.");
  // The new page's preload reports ready as it loads; give a loaded machine time to ask it.
  expect(await quit(app, 5_000)).toBe(false);
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question).toContainText("The disk is full.");
  await tabTo(page, question.getByRole("button", { name: "Quit without saving" }));
  const closed = app.waitForEvent("close");
  // The app may be gone before the key press returns.
  await page.keyboard.press("Enter").catch(() => undefined);
  await closed;
});

test("closing the window asks the same question", { tag: "@macos" }, async ({ app, page }) => {
  await openBotPage(page);
  await withFake(app, (fake) => fake.failNext("saveSoul", { code: "failed", message: "The disk is full." }));
  await retype(page, personality(page), "Unsaved.");
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question.getByRole("button", { name: "Close without saving" })).toBeVisible();
  await tabTo(page, question.getByRole("button", { name: "Try again" }));
  // The window may be gone before the key press returns.
  await page.keyboard.press("Enter").catch(() => undefined);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(0);
  expect((await brain(app)).soulMarkdown).toBe("Unsaved.");
});

/** Chooses the app menu's Settings… (⌘,), which leaves the bot's page. */
async function openSettings(app: ElectronApplication, page: Page): Promise<Locator> {
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("settings")?.click());
  const engine = page.getByRole("main", { name: "Settings" }).getByRole("region", { name: "Engine" });
  await expect(engine.getByRole("button", { name: "Restart" })).toBeVisible();
  return engine;
}

/** While `failing` is set in the main process, every save of `method` fails, as a full disk would. */
async function failSaves(app: ElectronApplication, method: "saveSoul" | "saveMemory"): Promise<void> {
  await withFake(app, (fake, name: "saveSoul" | "saveMemory") => {
    const flags = globalThis as unknown as { failing?: boolean };
    flags.failing = true;
    const save = fake[name].bind(fake);
    fake[name] = (markdown: string, options?: { readonly expected?: string }) => {
      if (flags.failing) fake.failNext(name, { code: "failed", message: "The disk is full." });
      return save(markdown, options);
    };
  }, method);
}
const saveAgain = (app: ElectronApplication) => app.evaluate(() => void ((globalThis as unknown as { failing?: boolean }).failing = false));

/** Each engine restart, with the personality the host held as it began. */
async function recordRestarts(app: ElectronApplication): Promise<() => Promise<readonly string[]>> {
  await withFake(app, (fake) => {
    const seen: string[] = [];
    (globalThis as unknown as { restarts: string[] }).restarts = seen;
    const restart = fake.restartEngine.bind(fake);
    fake.restartEngine = () => {
      seen.push((fake as unknown as { brain: { soulMarkdown: string } }).brain.soulMarkdown);
      return restart();
    };
  });
  return () => app.evaluate(() => (globalThis as unknown as { restarts: string[] }).restarts);
}

/** Holds every personality save open until `releaseSaves`, as a slow disk would. */
async function holdSaves(app: ElectronApplication): Promise<void> {
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseSaves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseSaves = resolve));
    const save = fake.saveSoul.bind(fake);
    fake.saveSoul = async (markdown: string, options?: { readonly expected?: string }) => {
      await gate.held;
      return save(markdown, options);
    };
  });
}
const releaseSaves = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { releaseSaves: () => void }).releaseSaves());

test("Restart saves waiting personality before the engine stops, and runs once", async ({ app, page }) => {
  await openBotPage(page);
  const restarts = await recordRestarts(app);
  await holdSaves(app);
  await retype(page, personality(page), "Saved before the restart.");
  // Leaving the page starts the save; it's still underway when Restart is chosen.
  let engine = await openSettings(app, page);
  await tabTo(page, engine.getByRole("button", { name: "Restart" }));
  await page.keyboard.press("Enter");
  await expect(engine.getByRole("button", { name: "Restart" })).toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(300);
  expect(await restarts()).toEqual([]);

  // Leaving Settings and coming back shows the same Restart underway, and doesn't start another.
  await page.evaluate(() => (window.location.hash = "/"));
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  engine = await openSettings(app, page);
  const restart = engine.getByRole("button", { name: "Restart" });
  await expect(restart).toHaveAttribute("aria-busy", "true");
  await tabTo(page, restart);
  await page.keyboard.press("Enter");

  await releaseSaves(app);
  await expect.poll(restarts).toEqual(["Saved before the restart."]);
  await expect(restart).not.toHaveAttribute("aria-busy", "true");
  await expect(engine).toContainText("Running");
  await page.waitForTimeout(300);
  expect(await restarts()).toHaveLength(1);
});

test("Quit while Restart saves waits for it, then quits", async ({ app, page }, testInfo) => {
  await openBotPage(page);
  // What the host holds as the app ends, written down before the process goes.
  const record = testInfo.outputPath("soul-at-quit.txt");
  await app.evaluate(({ app: electronApp }, path) => {
    const fake = (globalThis as unknown as { bottoFake: { brain: { soulMarkdown: string } } }).bottoFake;
    electronApp.on("will-quit", () => process.getBuiltinModule("node:fs").writeFileSync(path, fake.brain.soulMarkdown));
  }, record);
  await holdSaves(app);
  await retype(page, personality(page), "Saved before quitting.");
  const engine = await openSettings(app, page);
  await tabTo(page, engine.getByRole("button", { name: "Restart" }));
  await page.keyboard.press("Enter");
  await expect(engine.getByRole("button", { name: "Restart" })).toHaveAttribute("aria-busy", "true");
  // Neither refused nor quit while the save is underway.
  let ended = false;
  const closed = app.waitForEvent("close").then(() => (ended = true));
  void app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await page.waitForTimeout(500);
  expect(ended).toBe(false);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await releaseSaves(app).catch(() => undefined);
  await closed;
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(record, "utf8")).toBe("Saved before quitting.");
});

test("leaving the bot's page keeps a save that fails, and shows it on return", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await openBotPage(page);
  await failSaves(app, "saveMemory");
  await retype(page, memory(page), "- Has a cat called Miso.");
  // Leave before the pause ends: the save starts on the way out, and fails.
  await openSettings(app, page);
  await expect.poll(() => withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "saveMemory").length)).toBeGreaterThan(0);

  // Back on the page, the text and why it didn't save are where they were.
  await page.evaluate(() => (window.location.hash = "/bot"));
  const remembers = section(page, "What Pip remembers");
  await expect(memory(page)).toHaveValue("- Has a cat called Miso.");
  await expect(remembers.getByRole("status")).toHaveText("Couldn’t save yet: The disk is full.");
  expect((await brain(app)).memoryMarkdown).not.toBe("- Has a cat called Miso.");

  // Leaving again with it still unsaved, Quit asks instead of losing it.
  await openSettings(app, page);
  expect(await quit(app)).toBe(false);
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question).toContainText("What Pip remembers hasn’t saved yet. The disk is full.");
  await tabTo(page, question.getByRole("button", { name: "Keep Botto open" }));
  await page.keyboard.press("Enter");
  await expect(memory(page)).toHaveValue("- Has a cat called Miso.");

  await saveAgain(app);
  await tabTo(page, remembers.getByRole("button", { name: "Try again" }));
  await page.keyboard.press("Enter");
  await expect(remembers.getByRole("status")).toHaveText("Saved");
  expect((await brain(app)).memoryMarkdown).toBe("- Has a cat called Miso.");
});

test("Restart is refused while prose can't save, until it saves", async ({ app, page }, testInfo) => {
  await openBotPage(page);
  const restarts = await recordRestarts(app);
  await failSaves(app, "saveSoul");
  await retype(page, personality(page), "Gentle, and asks before acting.");
  const engine = await openSettings(app, page);
  await tabTo(page, engine.getByRole("button", { name: "Restart" }));
  await page.keyboard.press("Enter");

  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question).toContainText("Personality hasn’t saved yet. The disk is full.");
  await expect(question.getByRole("button", { name: "Don’t restart" })).toBeFocused();
  await expect(question.getByRole("button", { name: "Restart anyway" })).toBeVisible();
  expect(await restarts()).toEqual([]);
  await shoot(page, testInfo, "13-restart-refused");

  // Copy keeps the text safe; nothing restarts.
  await tabTo(page, question.getByRole("button", { name: "Copy the unsaved text" }));
  await page.keyboard.press("Enter");
  await expect(question.getByRole("status")).toHaveText("Copied. Paste it somewhere safe.");
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe("Personality\n\nGentle, and asks before acting.");

  // Trying again while it still can't save keeps asking.
  await tabTo(page, question.getByRole("button", { name: "Try again" }));
  await page.keyboard.press("Enter");
  await expect(question.getByRole("button", { name: "Try again" })).toBeEnabled();
  await expect(question).toBeVisible();
  expect(await restarts()).toEqual([]);

  // Once it can save, Try again saves it and the restart goes on.
  await saveAgain(app);
  await tabTo(page, question.getByRole("button", { name: "Try again" }));
  await page.keyboard.press("Enter");
  await expect(question).toBeHidden();
  await expect.poll(restarts).toEqual(["Gentle, and asks before acting."]);
});

test("Don’t restart goes to the unsaved text; Restart anyway keeps it there", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await openBotPage(page);
  const restarts = await recordRestarts(app);
  await failSaves(app, "saveSoul");
  await retype(page, personality(page), "Kept through a restart.");
  let engine = await openSettings(app, page);
  await tabTo(page, engine.getByRole("button", { name: "Restart" }));
  await page.keyboard.press("Enter");
  const question = page.getByRole("alertdialog", { name: "Botto couldn’t save your changes" });
  await expect(question.getByRole("button", { name: "Don’t restart" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(question).toBeHidden();
  await expect(personality(page)).toHaveValue("Kept through a restart.");
  await expect(section(page, "Personality").getByRole("status")).toHaveText("Couldn’t save yet: The disk is full.");
  expect(await restarts()).toEqual([]);

  engine = await openSettings(app, page);
  await tabTo(page, engine.getByRole("button", { name: "Restart" }));
  await page.keyboard.press("Enter");
  await tabTo(page, question.getByRole("button", { name: "Restart anyway" }));
  await page.keyboard.press("Enter");
  await expect(question).toBeHidden();
  await expect.poll(restarts).toHaveLength(1);
  // The text stays on the bot's page, still waiting to save.
  await page.evaluate(() => (window.location.hash = "/bot"));
  await expect(personality(page)).toHaveValue("Kept through a restart.");
  await saveAgain(app);
  await tabTo(page, section(page, "Personality").getByRole("button", { name: "Try again" }));
  await page.keyboard.press("Enter");
  await expect(section(page, "Personality").getByRole("status")).toHaveText("Saved");
  expect((await brain(app)).soulMarkdown).toBe("Kept through a restart.");
});

test("a routine is created, paused and deleted, and a workflow routine asks in place", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  const routines = section(page, "Routines");

  // A workflow routine's question, answered here.
  const asked = routines.getByRole("article", { name: "Rain is likely today. Water the seedlings anyway?" });
  await tabTo(page, asked.getByRole("button", { name: "Skip today" }));
  await page.keyboard.press("Enter");
  await expect(asked).toBeHidden();
  expect(await withFake(app, (fake) => fake.listWorkflowRoutineActivity("thread-garden"))).toEqual([
    { id: "run-water-1", routineName: "Water the seedlings", result: "Skip today" },
  ]);

  // A scheduled routine.
  await tabTo(page, routines.getByRole("button", { name: "Add a routine" }));
  await page.keyboard.press("Enter");
  const form = routines.getByRole("form", { name: "New routine" });
  await tabTo(page, form.getByRole("textbox", { name: "Name" }));
  await page.keyboard.type("Morning brief");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Summarize the news and my calendar.");
  await tabTo(page, form.getByRole("radio", { name: "Every day" }));
  await page.keyboard.press("ArrowRight");
  await expect(form.getByRole("radio", { name: "Weekdays" })).toBeChecked();
  const time = form.getByRole("textbox", { name: "Time" }).or(form.getByLabel("Time"));
  await tabTo(page, time);
  await page.keyboard.type("0745AM");
  // A slow machine can drop keys typed the moment the time field takes focus; type them again.
  if ((await time.inputValue()) !== "07:45") {
    // Back out of the field's segments, then in again at the hour.
    for (let i = 0; i < 4 && (await time.evaluate((element) => element === document.activeElement)); i++) {
      await page.keyboard.press("Shift+Tab");
    }
    await page.keyboard.press("Tab");
    await page.keyboard.type("0745AM");
  }
  await expect(time).toHaveValue("07:45");
  await shoot(page, testInfo, "13-routine-form", form);
  await tabTo(page, form.getByRole("button", { name: "Add" }));
  await page.keyboard.press("Enter");
  await expect(form).toBeHidden();
  const created = routines.getByRole("switch", { name: "Morning brief active" });
  await expect(created).toBeChecked();
  await expect(routines).toContainText("Weekdays · 7:45 AM · in Morning brief");
  expect((await withFake(app, (fake) => fake.listRoutines())).find((routine) => routine.name === "Morning brief")).toMatchObject({
    prompt: "Summarize the news and my calendar.",
    schedule: { hour: 7, minute: 45, days: [1, 2, 3, 4, 5] },
    enabled: true,
  });
  await shoot(page, testInfo, "14-routine-created", routines);

  // Paused, then deleted after a confirmation.
  await tabTo(page, created);
  await page.keyboard.press("Space");
  await expect(created).not.toBeChecked();
  await expect(routines).toContainText("Weekdays · 7:45 AM · in Morning brief · Paused");
  await tabTo(page, routines.getByRole("button", { name: "Delete Morning brief" }));
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("alertdialog", { name: "Delete this routine?" });
  await expect(confirm).toContainText("“Morning brief” won’t run again. Its Space stays.");
  await shoot(page, testInfo, "15-routine-delete");
  await tabTo(page, confirm.getByRole("button", { name: "Delete" }));
  await page.keyboard.press("Enter");
  await expect(created).toBeHidden();
  expect((await withFake(app, (fake) => fake.listRoutines())).some((routine) => routine.name === "Morning brief")).toBe(false);

  // A workflow routine: reviewed, then turned on.
  await tabTo(page, routines.getByRole("button", { name: "Add a routine" }));
  await page.keyboard.press("Enter");
  await tabTo(page, form.getByRole("textbox", { name: "Name" }));
  await page.keyboard.type("Plan dinner");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Suggest three dinners from what's in season.");
  await tabTo(page, form.getByRole("switch", { name: "Ask before each run" }));
  await page.keyboard.press("Space");
  await tabTo(page, form.getByRole("button", { name: "Sunday" }));
  await page.keyboard.press("Space");
  await tabTo(page, form.getByRole("button", { name: /^Asks in/ }));
  await page.keyboard.press("Enter");
  const garden = page.getByRole("menuitemradio", { name: "Garden plan" }).or(page.getByRole("menuitem", { name: "Garden plan" }));
  await garden.focus();
  await page.keyboard.press("Enter");
  await expect(form.getByRole("button", { name: "Asks in Garden plan" })).toBeVisible();
  await tabTo(page, form.getByRole("button", { name: "Review" }));
  await page.keyboard.press("Enter");
  const review = routines.getByRole("form", { name: "Turn on “Plan dinner”?" });
  await expect(review).toContainText("Mon, Wed, Fri, Sun · 8:00 AM");
  await expect(review).toContainText("Asks in Garden plan");
  await shoot(page, testInfo, "16-workflow-review", review);
  await tabTo(page, review.getByRole("button", { name: "Turn on" }));
  await page.keyboard.press("Enter");
  await expect(routines.getByRole("switch", { name: "Plan dinner active" })).toBeChecked();
  expect((await withFake(app, (fake) => fake.listWorkflowRoutines())).map((routine) => routine.proposal.name)).toContain("Plan dinner");
});

test("a scheduled routine can run in an existing Space", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  const routines = section(page, "Routines");
  await routines.getByRole("button", { name: "Add a routine" }).click();
  const form = routines.getByRole("form", { name: "New routine" });
  await form.getByRole("textbox", { name: "Name" }).fill("Morning brief");
  await form.getByRole("textbox", { name: "What should Pip do?" }).fill("Summarize the news and my calendar.");
  await form.getByRole("radio", { name: "Weekdays" }).click();
  await form.getByLabel("Time").fill("07:45");

  const runLocation = form.getByRole("group", { name: "Runs in" });
  const destination = runLocation.getByRole("button", { name: "Its own Space", exact: true });
  await destination.press("Enter");
  const menu = form.getByRole("menu", { name: "Space" });
  const ownSpace = menu.getByRole("menuitemradio", { name: "Its own Space" });
  const garden = menu.getByRole("menuitemradio", { name: "Garden plan" });
  const existing = runLocation.getByRole("button", { name: "Garden plan", exact: true });
  await expect(ownSpace).toBeChecked();
  await garden.press("Enter");
  await expect(existing).toBeFocused();
  await existing.press("Enter");
  await ownSpace.press("Enter");
  await expect(destination).toBeFocused();
  await shoot(page, testInfo, "routine-own-space", form);
  await shoot(page, testInfo, "routine-destination-focus");
  await destination.press("Enter");
  await menu.scrollIntoViewIfNeeded();
  await expect(garden).toBeInViewport();
  await shoot(page, testInfo, "routine-open-spaces");
  await garden.press("Enter");
  await shoot(page, testInfo, "routine-existing-space", form);

  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(routines).toContainText("Weekdays · 7:45 AM · in Garden plan");
  expect((await withFake(app, (fake) => fake.listRoutines())).find((routine) => routine.name === "Morning brief"))
    .toMatchObject({ spaceId: "thread-garden" });
});

test("the default model is chosen from a menu", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await openBotPage(page);
  const model = section(page, "Default model");
  await tabTo(page, model.getByRole("button", { name: "Default model: Claude Opus" }));
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await shoot(page, testInfo, "17-model-menu", page.locator(".bot-page__main"));
  const automatic = menu.getByRole("menuitemradio", { name: "Automatic" }).or(menu.getByRole("menuitem", { name: "Automatic" }));
  await automatic.focus();
  await page.keyboard.press("Enter");
  await expect(model.getByRole("button", { name: "Default model: Automatic" })).toBeVisible();
  await expect.poll(async () => (await bot(app))?.defaultModel).toBeUndefined();
});
