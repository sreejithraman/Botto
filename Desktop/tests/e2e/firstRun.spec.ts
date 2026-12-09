// W8 first run on the fake, keyboard only: a fresh install through to Home, a
// missing or signed-out provider, an engine that can't start, the port-in-use
// recovery (W2-F5), and quitting mid-flow. Each state is shot in light and dark.
import type { Page, TestInfo } from "@playwright/test";

import { captureEvidence, closeBotto, expect, launchBotto, test, withFake } from "./fixtures.ts";

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const reducedMotion = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduce" : "no-preference");
  // The window scrolls its content; shoot all of it.
  const scroller = page.locator("main.b-shell__main");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const tall = await scroller.evaluate((element) => element.scrollHeight > element.clientHeight).catch(() => false);
    const path = testInfo.outputPath(`${name}-${colorScheme}.png`);
    if (!tall) await captureEvidence(page, { path, animations: "disabled" });
    else {
      // Let the window's content grow for the shot, then put it back. CSSOM, as the CSP allows.
      const grow = (on: boolean) =>
        page.evaluate((on) => {
          for (const selector of ["html", "body", "#root", ".b-shell", "main.b-shell__main"]) {
            const element = document.querySelector<HTMLElement>(selector);
            if (!element) continue;
            element.style.height = on ? "auto" : "";
            element.style.overflow = on ? "visible" : "";
            element.style.position = on && selector === ".b-shell" ? "static" : "";
          }
        }, on);
      await grow(true);
      await captureEvidence(page, { path, animations: "disabled", fullPage: true });
      await grow(false);
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion });
}

const meet = (page: Page) => page.getByRole("heading", { level: 1, name: "Meet your new bot" });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Your bot’s name" });
const home = (page: Page) => page.getByRole("main", { name: "Home" });

/** Presses Tab until the named button has the keyboard, as someone would. */
async function tabTo(page: Page, name: string): Promise<void> {
  const target = page.getByRole("button", { name, exact: true });
  for (let presses = 0; presses < 12; presses++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** First run is up and has the keyboard. */
async function ready(page: Page): Promise<void> {
  await expect(nameField(page)).toBeFocused();
}

/** Every call that may have changed something on the host. */
const writes = (app: Parameters<typeof withFake>[0]) =>
  withFake(app, (fake) => fake.mutationLog().map((mutation) => mutation.method));

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("names the bot, picks its face, gets a provider working, and lands Home", { tag: "@macos" }, async ({ app, page }, testInfo) => {
    await expect(meet(page)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Spaces" })).toHaveCount(0);
    // The name field has the keyboard; leaving it empty keeps the name the bot came with.
    await expect(nameField(page)).toBeFocused();
    await expect(page.getByRole("button", { name: "Say hello to Botto" })).toBeVisible();
    await shoot(page, testInfo, "01-meet");

    await page.keyboard.type("Juno");
    await expect(page.getByRole("button", { name: "Say hello to Juno" })).toBeVisible();
    // Surprise me rolls a new face; nothing is saved yet.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Surprise me" })).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await writes(app)).toEqual([]);
    await page.keyboard.press("Shift+Tab");
    await expect(nameField(page)).toBeFocused();
    await shoot(page, testInfo, "02-meet-named");

    // Return saves: name and face in one setup, and nothing else.
    await page.keyboard.press("Enter");
    // The fresh install has Claude signed out and Codex not installed: the guide comes next.
    const guide = page.getByRole("heading", { level: 1, name: "Juno needs a brain" });
    await expect(guide).toBeVisible();
    expect(await writes(app)).toEqual(["setUpBot"]);
    const setup = await withFake(app, (fake) => fake.mutationLog()[0]?.args[0]);
    expect(setup).toMatchObject({ name: "Juno" });
    const providers = page.getByRole("list", { name: "Providers" });
    await expect(providers.getByRole("heading", { name: "Claude" })).toBeVisible();
    await expect(providers.getByText("Installed. Just needs you to sign in.")).toBeVisible();
    await expect(providers.getByText("claude auth login")).toBeVisible();
    await expect(providers.getByText("Not on this Mac yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Get Codex" })).toBeVisible();
    await shoot(page, testInfo, "03-provider-missing");

    // The keyboard starts at the top of the guide and reaches each action.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Copy Claude’s sign-in command" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Open Terminal" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Get Codex" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Check again" })).toBeFocused();

    // Checking while still signed out keeps the guide, and the keyboard on Check again.
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Check again" })).not.toHaveAttribute("aria-busy", "true");
    await expect(guide).toBeVisible();

    // The person signs in to Claude in Terminal and checks again.
    await withFake(app, (fake) =>
      fake.setProviders([
        { id: "claude", driver: "claudeAgent", state: "ready" },
        { id: "codex", driver: "codex", state: "notInstalled" },
      ]),
    );
    await expect(page.getByRole("button", { name: "Check again" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(home(page)).toBeVisible();
    await expect(home(page)).toBeFocused();
    await expect(home(page).getByRole("region", { name: "Spaces" }).getByRole("heading", { name: "Juno" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Spaces" })).toBeVisible();
    expect(await writes(app)).toEqual(["setUpBot"]);
    await shoot(page, testInfo, "04-home");
  });

  test("lets someone look around before a provider works", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
    await expect(nameField(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Botto needs a brain" })).toBeVisible();
    await page.getByRole("button", { name: "Not now" }).focus();
    await page.keyboard.press("Enter");
    await expect(home(page)).toBeVisible();
  });

  test("lands Home, opening no Space on the way, when it began at a Space's address", { tag: "@macos" }, async ({ app, page }) => {
    await ready(page);
    // An address with somewhere to go back and forward to.
    await page.evaluate(() => {
      window.location.hash = "#/space/space-elsewhere";
      window.location.hash = "#/space/space-further";
    });
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("#/space/space-further");
    await page.evaluate(() => window.history.back());
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("#/space/space-elsewhere");
    await expect(meet(page)).toBeVisible();
    await nameField(page).focus();
    await expect(page).toHaveTitle("Botto");
    // Places' shortcuts wait for first run, and leave the keyboard where it is.
    for (const keys of ["ControlOrMeta+Shift+H", "ControlOrMeta+BracketLeft", "ControlOrMeta+BracketRight"]) await page.keyboard.press(keys);
    await expect(nameField(page)).toBeFocused();
    expect(await page.evaluate(() => window.location.hash)).toBe("#/space/space-elsewhere");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Not now" }).focus();
    await page.keyboard.press("Enter");
    await expect(home(page)).toBeVisible();
    await expect(home(page)).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("#/");
    expect(await writes(app)).toEqual(["setUpBot"]);
  });

  test("says when a provider is signed out, and checks again on coming back", { tag: "@macos" }, async ({ app, page }, testInfo) => {
    await ready(page);
    await withFake(app, (fake) => fake.setProviders([{ id: "codex", driver: "codex", state: "needsSignIn" }]));
    await page.keyboard.type("Pip");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Pip needs a brain" })).toBeVisible();
    await expect(page.getByText("codex login")).toBeVisible();
    await shoot(page, testInfo, "05-provider-signed-out");
    // Coming back to the window from Terminal looks again.
    await withFake(app, (fake) => fake.setProviders([{ id: "codex", driver: "codex", state: "ready" }]));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(home(page)).toBeVisible();
  });

  test("keeps the draft when the engine fails to start, and goes on once it starts", async ({ app, page }, testInfo) => {
    await ready(page);
    await page.keyboard.type("Juno");
    await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
    const problem = page.getByRole("alert").filter({ hasText: "Botto couldn’t start" });
    await expect(problem).toBeVisible();
    await expect(problem.getByText("T3 exited with status 1.")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
    // W34: Settings holds the engine's fix, so the problem offers it next.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Open Settings" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Show details" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Server log")).toBeVisible();
    await shoot(page, testInfo, "06-engine-failed");

    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Open Settings" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(meet(page)).toBeVisible();
    await expect(nameField(page)).toHaveValue("Juno");
    expect(await writes(app)).toEqual(["startEngine"]);
  });

  test("keeps the draft over a dropped connection, and saves only once it's back", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
    await ready(page);
    await page.keyboard.type("Juno");
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The connection dropped." }));
    await expect(page.getByRole("status").filter({ hasText: "Lost connection to Botto." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Say hello to Juno" })).toBeDisabled();
    await nameField(page).press("Enter");
    expect(await writes(app)).toEqual([]);
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
    await expect(page.getByRole("button", { name: "Say hello to Juno" })).toBeEnabled();
    await expect(nameField(page)).toHaveValue("Juno");
  });

  test("saves once, however fast Return is pressed", async ({ app, page }) => {
    await ready(page);
    await page.keyboard.type("Juno");
    // Two presses in one tick, before the window can show it's saving.
    await nameField(page).evaluate((field) => {
      for (let press = 0; press < 2; press++) {
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      }
    });
    await expect(page.getByRole("heading", { level: 1, name: "Juno needs a brain" })).toBeVisible();
    expect(await writes(app)).toEqual(["setUpBot"]);
  });

  test("says when setup didn't save, and trying again is safe", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
    await ready(page);
    await withFake(app, (fake) => fake.failNext("setUpBot", { code: "failed", message: "The workspace is read-only." }));
    await page.keyboard.type("Juno");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("That didn’t save. Check the connection, then try again.");
    await expect(nameField(page)).toHaveValue("Juno");
    await nameField(page).press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Juno needs a brain" })).toBeVisible();
  });

  test("saves nothing when someone quits mid-flow, and starts over on relaunch", async ({ app, page }, testInfo) => {
    await ready(page);
    await page.keyboard.type("Juno");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Say hello to Juno" })).toBeVisible();
    // Nothing reached the host: no setup, rename or look.
    expect(await writes(app)).toEqual([]);
    const closed = app.waitForEvent("close");
    await closeBotto(app);
    await closed;

    const again = await launchBotto({ service: "fake", fakeSeed: "fresh", engine: undefined, userData: testInfo.outputPath("user-data") });
    try {
      const window = await again.firstWindow();
      await expect(meet(window)).toBeVisible();
      await expect(nameField(window)).toHaveValue("");
      await expect(window.getByRole("button", { name: "Say hello to Botto" })).toBeVisible();
      await shoot(window, testInfo, "07-relaunched");
    } finally {
      await closeBotto(again);
    }
  });
});

test.describe("for someone returning", () => {
  // Pip's bot.json has a v1 avatar, the look W21-D2 migrates.
  test("goes straight Home, with no first run", async ({ app, page }) => {
    await expect(home(page)).toBeVisible();
    await expect(meet(page)).toHaveCount(0);
    expect(await writes(app)).toEqual([]);
  });

  test("recovers from an engine an earlier crash left on the port", async ({ app, page }, testInfo) => {
    await expect(home(page)).toBeVisible();
    await withFake(app, (fake) => fake.holdEnginePort({ kind: "leftoverEngine" }));
    const problem = page.getByRole("alert").filter({ hasText: "Pip is still running from before" });
    await expect(problem).toBeVisible();
    await expect(problem).toContainText("An engine from an earlier Botto run is still using port 3774.");
    await shoot(page, testInfo, "08-port-leftover");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Stop it and start again" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(home(page)).toBeVisible();
    expect(await withFake(app, (fake) => fake.mutationLog().map(({ method, args }) => [method, args[0]]))).toEqual([
      ["startEngine", { stopLeftover: true }],
    ]);
  });

  test("never stops another app on the port; asks the person to quit it", async ({ app, page }, testInfo) => {
    await expect(home(page)).toBeVisible();
    await withFake(app, (fake) => fake.holdEnginePort({ kind: "otherApp", app: "Docker" }));
    const problem = page.getByRole("alert").filter({ hasText: "Pip couldn’t start" });
    await expect(problem).toContainText("Docker is using port 3774, which Botto’s engine needs. Quit it, then try again.");
    await shoot(page, testInfo, "09-port-other-app");
    await tabTo(page, "Try again");
    await page.keyboard.press("Enter");
    // That try is over, and Docker still holds the port.
    await expect.poll(() => writes(app)).toEqual(["startEngine"]);
    await expect(page.getByRole("button", { name: "Try again" })).not.toHaveAttribute("aria-busy", "true");
    await expect(problem).toBeVisible();
    // The person quits Docker.
    await withFake(app, (fake) => fake.holdEnginePort(undefined));
    await tabTo(page, "Try again");
    await page.keyboard.press("Enter");
    await expect(home(page)).toBeVisible();
  });
});

test.describe("for a bot set up before look v2", () => {
  test.use({ fakeSeed: "legacy" });

  test("goes straight Home with its migrated look, and first run writes nothing", async ({ app, page }) => {
    await expect(home(page)).toBeVisible();
    await expect(meet(page)).toHaveCount(0);
    expect((await writes(app)).filter((method) => method === "setUpBot" || method === "renameBot")).toEqual([]);
  });
});
