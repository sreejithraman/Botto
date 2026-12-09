// W34 on the fake, keyboard only: provider help on Home and in a Space while
// nothing on this Mac can answer, gone once one provider works (W16-F2); a
// failed run that says why in plain words with the next step (W16-F6); and the
// engine problem's Open Settings (W16-F14). Each state is shot in light and dark.
import type { Locator, Page, TestInfo } from "@playwright/test";

import type { RunFailure } from "@botto/core/contract";
import type { FakeBottoService } from "@botto/core/fake";
import { captureEvidence, expect, test, withFake } from "./fixtures.ts";

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const reducedMotion = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduce" : "no-preference");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await captureEvidence(page, { path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion });
}

/** Presses Tab until `target` has the keyboard, as someone would. */
async function tabTo(page: Page, target: Locator, options: { readonly backwards?: boolean } = {}): Promise<void> {
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press(options.backwards ? "Shift+Tab" : "Tab");
  }
  await expect(target).toBeFocused();
}

const home = (page: Page) => page.getByRole("main", { name: "Home" });
const room = (page: Page, title: string) => page.getByRole("main", { name: title });
const field = (page: Page, title: string) => room(page, title).getByRole("textbox", { name: "Message Pip" });
const messages = (page: Page, title: string) => room(page, title).getByRole("list", { name: "Messages" });

/** Home, then a Space's card, by keyboard. */
async function openFromHome(page: Page, title: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(home(page)).toBeVisible();
  await tabTo(page, home(page).getByRole("region", { name: "Spaces" }).getByRole("button", { name: title, exact: true }));
  await page.keyboard.press("Enter");
  await expect(field(page, title)).toBeVisible();
}

/** Sends from the composer by keyboard. */
async function send(page: Page, title: string, text: string): Promise<void> {
  await tabTo(page, field(page, title));
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

const failNextTurn = (app: Parameters<typeof withFake>[0], failure: RunFailure & { readonly text: string }) =>
  withFake(app, (fake, value: RunFailure & { readonly text: string }) => fake.failNextTurn(value), failure);

test.describe("while nothing on this Mac can answer", () => {
  test.use({ fakeSeed: "noProvider" });

  test("Home and every Space offer the provider guide, which goes once one provider works", { tag: "@macos" }, async ({ app, page }, testInfo) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    const banner = (place: Locator) => place.getByText("Pip can’t think until you sign in to Claude or Codex.");

    // Home: one line from the bot, with the guide a press away.
    await expect(banner(home(page))).toBeVisible();
    await shoot(page, testInfo, "01-home-provider-help");
    const showMeHow = home(page).getByRole("button", { name: "Show me how" });
    await tabTo(page, showMeHow);
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Pip needs a brain" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Claude" })).toBeVisible();
    await expect(sheet.getByText("Installed. Just needs you to sign in.")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Get Codex" })).toBeVisible();
    await shoot(page, testInfo, "02-home-provider-guide");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(showMeHow).toBeFocused();

    // A Space with a conversation keeps it readable under the same line.
    await openFromHome(page, "Lisbon trip");
    await expect(banner(room(page, "Lisbon trip"))).toBeVisible();
    await expect(messages(page, "Lisbon trip").getByRole("listitem").first()).toBeVisible();
    await shoot(page, testInfo, "03-space-provider-help");

    // A Space nobody has talked in yet holds the whole guide instead of its empty state.
    await withFake(app, (fake) => fake.createSpace({ title: "Packing list" }));
    await openFromHome(page, "Packing list");
    const packing = room(page, "Packing list");
    await expect(packing.getByRole("heading", { level: 2, name: "Pip needs a brain" })).toBeVisible();
    await expect(packing.getByRole("list", { name: "Providers" })).toBeVisible();
    await expect(packing.getByText("What should Pip do here?")).toBeHidden();
    await shoot(page, testInfo, "04-empty-space-provider-guide");

    // Someone signs in to Claude, comes back and checks again: the help goes everywhere.
    await withFake(app, (fake) =>
      fake.setProviders([
        { id: "claude", driver: "claudeAgent", state: "ready" },
        { id: "codex", driver: "codex", state: "notInstalled" },
      ]),
    );
    const check = packing.getByRole("button", { name: "Check again" });
    await tabTo(page, check);
    await page.keyboard.press("Enter");
    await expect(packing.getByText("What should Pip do here?")).toBeVisible();
    await expect(packing.getByRole("heading", { name: "Pip needs a brain" })).toBeHidden();
    // The guide's button went with it: the keyboard stays in the room, and the bot says so.
    await expect(field(page, "Packing list")).toBeFocused();
    await expect(page.getByRole("status").getByText("Pip can think now.")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Shift+H");
    await expect(home(page)).toBeVisible();
    await expect(banner(home(page))).toBeHidden();
    await shoot(page, testInfo, "05-home-provider-working");
  });

  test("the guide's own check closes it once a provider works, and says so", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
    await tabTo(page, home(page).getByRole("button", { name: "Show me how" }));
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Pip needs a brain" });
    await expect(sheet).toBeVisible();
    // Still nothing: the guide stays.
    const check = sheet.getByRole("button", { name: "Check again" });
    await tabTo(page, check);
    await page.keyboard.press("Enter");
    await expect(sheet).toBeVisible();
    // A busy button refuses a second press, so wait for the first look to answer.
    await expect(check).not.toHaveAttribute("aria-busy", "true");
    await expect(check).toBeFocused();
    await withFake(app, (fake) => fake.setProviders([{ id: "codex", driver: "codex", state: "ready" }]));
    await page.keyboard.press("Enter");
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("status").getByText("Pip can think now.")).toBeVisible();
    await expect(home(page)).toBeFocused();
  });

  test("a dropped connection closes the open guide and never reopens it on its own", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
    const showMeHow = home(page).getByRole("button", { name: "Show me how" });
    await tabTo(page, showMeHow);
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Pip needs a brain" });
    await expect(sheet).toBeVisible();
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(sheet).toBeHidden();
    await expect(home(page)).toBeFocused();
    // Nothing was solved, so nothing says so (counted at once: a toast leaves after 4 seconds).
    expect(await page.getByText("Pip can think now.").count()).toBe(0);
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(home(page).getByText("Pip can’t think until you sign in to Claude or Codex.")).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  test("in an empty Space, a dropped connection takes the guide away without claiming it was solved", { tag: "@macos" }, async ({ app, page }) => {
    await withFake(app, (fake) => fake.createSpace({ title: "Packing list" }));
    await openFromHome(page, "Packing list");
    const packing = room(page, "Packing list");
    const check = packing.getByRole("button", { name: "Check again" });
    await tabTo(page, check);
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(packing.getByRole("heading", { name: "Pip needs a brain" })).toBeHidden();
    // Its buttons went with it; the keyboard stays in the room. Once the room has acted on that,
    // nothing says the bot can think.
    await expect(field(page, "Packing list")).toBeFocused();
    expect(await page.getByText("Pip can think now.").count()).toBe(0);
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(packing.getByRole("heading", { name: "Pip needs a brain" })).toBeVisible();
  });

  test("a provider that starts working brings its models to the open Space", { tag: "@macos" }, async ({ app, page }) => {
    await openFromHome(page, "Lisbon trip");
    const lisbon = room(page, "Lisbon trip");
    // Nothing can answer, so there is no model to pick.
    await expect(lisbon.getByRole("button", { name: /^Model: /u })).toHaveCount(0);
    await withFake(app, (fake) => {
      fake.setProviders([{ id: "claude", driver: "claudeAgent", state: "ready" }]);
      fake.setModels([{ id: "claude:opus", providerInstanceId: "claude", providerName: "Claude", modelId: "claude-opus", label: "Claude Opus" }]);
    });
    await tabTo(page, lisbon.getByRole("button", { name: "Show me how" }));
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Pip needs a brain" });
    await tabTo(page, sheet.getByRole("button", { name: "Check again" }));
    await page.keyboard.press("Enter");
    await expect(sheet).toBeHidden();
    await expect(lisbon.getByRole("button", { name: "Model: Claude Opus" })).toBeVisible();
  });

  test("the Space's model list waits for the first provider check after reconnecting", { tag: "@macos" }, async ({ app, page }) => {
    await openFromHome(page, "Lisbon trip");
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    const reconnect = page.getByRole("button", { name: "Reconnect" });
    await expect(reconnect).toBeVisible();
    const initialCheck = await app.evaluateHandle(() => {
      const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
      const check = fake.checkProviders;
      const started = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      fake.checkProviders = async () => {
        fake.checkProviders = check;
        started.resolve();
        await resume.promise;
        fake.setProviders([{ id: "claude", driver: "claudeAgent", state: "ready" }]);
        fake.setModels([{ id: "claude:opus", providerInstanceId: "claude", providerName: "Claude", modelId: "claude-opus", label: "Claude Opus" }]);
        return check();
      };
      return { started: started.promise, release: resume.resolve };
    });
    await reconnect.click();
    await expect(reconnect).toBeHidden();
    await initialCheck.evaluate((check) => check.started);
    await initialCheck.evaluate((check) => check.release());
    await expect(room(page, "Lisbon trip").getByRole("button", { name: "Model: Claude Opus" })).toBeVisible();
  });

  test("a provider that becomes ready after the first check fails brings its models", { tag: "@macos" }, async ({ app, page }) => {
    await openFromHome(page, "Lisbon trip");
    const model = room(page, "Lisbon trip").getByRole("button", { name: /^Model: /u });
    await expect(model).toHaveCount(0);
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    const reconnect = page.getByRole("button", { name: "Reconnect" });
    await expect(reconnect).toBeVisible();

    // The renderer loads models only after its initial provider check settles.
    const firstModelRead = await app.evaluateHandle(() => {
      const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
      fake.failNext("checkProviders", { code: "failed", message: "The provider check didn’t answer." });
      const models = fake.listModels;
      const loaded = Promise.withResolvers<void>();
      fake.listModels = () => {
        fake.listModels = models;
        return models().finally(loaded.resolve);
      };
      return { done: loaded.promise };
    });
    await reconnect.click();
    await expect(reconnect).toBeHidden();
    await firstModelRead.evaluate((read) => read.done);

    await withFake(app, (fake) => {
      fake.setProviders([{ id: "claude", driver: "claudeAgent", state: "ready" }]);
      fake.setModels([{ id: "claude:opus", providerInstanceId: "claude", providerName: "Claude", modelId: "claude-opus", label: "Claude Opus" }]);
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(model).toHaveAccessibleName("Model: Claude Opus");
  });

  test("a failure that isn't about the provider keeps the line above, with its own words", { tag: "@macos" }, async ({ app, page }) => {
    await openFromHome(page, "Lisbon trip");
    await failNextTurn(app, { reason: "connection", providerInstanceId: "claude", text: "fetch failed: ECONNRESET" });
    await send(page, "Lisbon trip", "Still there?");
    await expect(messages(page, "Lisbon trip").getByRole("status")).toContainText("I couldn’t reach Claude.");
    await expect(room(page, "Lisbon trip").getByText("Pip can’t think until you sign in to Claude or Codex.")).toBeVisible();
    // Its Show me how opens the Space's guide.
    await tabTo(page, room(page, "Lisbon trip").getByRole("button", { name: "Show me how" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Pip needs a brain" })).toBeVisible();
  });

  test("a run that fails points to the guide, in place of the line above", { tag: "@macos" }, async ({ app, page }, testInfo) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await openFromHome(page, "Lisbon trip");
    await failNextTurn(app, { reason: "provider", providerInstanceId: "claude", text: "Claude Code process exited with code 127 before it started." });
    await send(page, "Lisbon trip", "Find me a quiet café.");
    const notice = messages(page, "Lisbon trip").getByRole("status");
    await expect(notice).toContainText("I can’t answer until you sign in to Claude or Codex.");
    await expect(notice).toContainText("Set one up, then send your message again.");
    // The engine's words never lead, and the line above steps aside for the failure that says it.
    await expect(room(page, "Lisbon trip").getByText("Claude Code process exited", { exact: false })).toBeHidden();
    await expect(room(page, "Lisbon trip").getByText("Pip can’t think until you sign in to Claude or Codex.")).toBeHidden();
    await shoot(page, testInfo, "06-failure-no-provider");
    await tabTo(page, notice.getByRole("button", { name: "Show me how" }), { backwards: true });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Pip needs a brain" })).toBeVisible();
  });
});

test("a failed run says why in plain words, with the next step and the engine's words behind Show details", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await openFromHome(page, "Lisbon trip");
  const list = messages(page, "Lisbon trip");

  // A usage limit: when it resets, and what else to do.
  const resetAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
  await failNextTurn(app, { reason: "usageLimit", providerInstanceId: "claude", resetAt, text: "rate_limit_error: 5-hour limit reached" });
  await send(page, "Lisbon trip", "Plan day two.");
  const latest = list.getByRole("status");
  await expect(latest).toContainText("I’ve reached Claude’s usage limit for now.");
  await expect(latest).toContainText(/It resets (at|\w+day at) \d{1,2}:\d{2}/u);
  await expect(latest).toContainText("or choose another model for this Space.");
  await expect(list.getByText("rate_limit_error", { exact: false })).toBeHidden();
  const details = latest.getByRole("button", { name: "Show details" });
  await tabTo(page, details, { backwards: true });
  await page.keyboard.press("Enter");
  await expect(latest.getByRole("button", { name: "Hide details" })).toHaveAttribute("aria-expanded", "true");
  await expect(latest.getByLabel("What the provider reported")).toHaveText("rate_limit_error: 5-hour limit reached");
  await shoot(page, testInfo, "07-failure-usage-limit");

  // The connection to the provider: the earlier failure steps back to a quiet line.
  await failNextTurn(app, { reason: "connection", providerInstanceId: "claude", text: "fetch failed: ECONNRESET" });
  await send(page, "Lisbon trip", "Try again?");
  await expect(list.getByRole("status")).toContainText("I couldn’t reach Claude.");
  await expect(list.getByRole("status")).toContainText("Check this Mac’s internet connection, then send your message again.");
  await expect(list.getByText("I’ve reached Claude’s usage limit for now.")).toBeVisible();
  await expect(list.getByRole("status")).toHaveCount(1);
  await shoot(page, testInfo, "08-failure-connection");

  // A sign-in that lapsed: the command to run.
  await failNextTurn(app, { reason: "permission", providerInstanceId: "claude", text: "401 Unauthorized: OAuth token has expired" });
  await send(page, "Lisbon trip", "One more go.");
  await expect(list.getByRole("status")).toContainText("Claude needs you to sign in again.");
  await expect(list.getByRole("status")).toContainText("Run claude auth login in Terminal, then send your message again.");
  await shoot(page, testInfo, "09-failure-sign-in");

  // The next turn that works says nothing about the old ones but a quiet line.
  await send(page, "Lisbon trip", "Thanks!");
  await expect(list.getByRole("listitem").last()).toContainText("You said: Thanks!");
  await expect(list.getByRole("status")).toHaveCount(0);
});

test("the engine problem opens Settings, where its fix is", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await expect(home(page)).toBeVisible();
  await withFake(app, (fake) => fake.setEngine("failed", "The t3 path in Botto Settings must point to an executable file."));
  const problem = page.getByRole("alert").filter({ hasText: "Pip couldn’t start" });
  await expect(problem).toBeVisible();
  // Try again stays the one main fix; Open Settings and Show details are quieter.
  await expect(problem.getByRole("button", { name: "Try again" })).toHaveClass(/b-button--primary/u);
  const open = problem.getByRole("button", { name: "Open Settings" });
  await expect(open).toHaveClass(/b-button--soft/u);
  await shoot(page, testInfo, "10-engine-failed-open-settings");
  await tabTo(page, open);
  await page.keyboard.press("Enter");
  const settings = page.getByRole("main", { name: "Settings" });
  await expect(settings.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(settings).toContainText("The t3 path in Botto Settings must point to an executable file.");
  await shoot(page, testInfo, "11-settings-from-engine-problem");
  // Leaving Settings shows the problem again, with the same way back.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(problem).toBeVisible();

  // An engine that stopped just starts: no Settings detour.
  await withFake(app, (fake) => fake.setEngine("stopped"));
  await expect(page.getByRole("button", { name: "Open Settings" })).toBeHidden();
});

test.describe("after first run on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("first run, once over, never comes back; a provider that stops working later gets the help instead", async ({ app, page }) => {
    const nameField = page.getByRole("textbox", { name: "Your bot’s name" });
    await expect(nameField).toBeFocused();
    await page.keyboard.type("Juno");
    await page.keyboard.press("Enter");
    const guide = page.getByRole("heading", { level: 1, name: "Juno needs a brain" });
    await expect(guide).toBeVisible();
    // A dropped connection keeps first run's guide under the banner, as it keeps the draft.
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(page.getByText(/^Lost connection to Juno/u)).toBeVisible();
    await expect(guide).toBeVisible();
    await expect(home(page)).toHaveCount(0);
    // A reconnect with Codex now installed but signed out keeps the guide.
    await expect(page.getByRole("button", { name: "Get Codex" })).toBeVisible();
    await withFake(app, (fake) => fake.setProviders([{ id: "codex", driver: "codex", state: "needsSignIn" }]));
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(page.getByRole("button", { name: "Copy Codex’s sign-in command" })).toBeVisible();
    await expect(guide).toBeVisible();
    await expect(home(page)).toHaveCount(0);

    // Sign in while disconnected so the reconnect's provider check sees a ready provider.
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(page.getByText(/^Lost connection to Juno/u)).toBeVisible();
    await withFake(app, (fake) => fake.setProviders([{ id: "claude", driver: "claudeAgent", state: "ready" }]));
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(home(page)).toBeVisible();

    // Claude signs out, and the connection comes back: Home helps, first run stays over.
    await withFake(app, (fake) => fake.setProviders([{ id: "claude", driver: "claudeAgent", state: "needsSignIn" }]));
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(page.getByText(/^Lost connection to Juno/u)).toBeVisible();
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(home(page).getByText("Juno can’t think until you sign in to Claude or Codex.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Juno needs a brain" })).toHaveCount(0);
  });
});
