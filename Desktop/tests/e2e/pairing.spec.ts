// Pairing a phone on the fake: the toolbar's Phone opens one code for every
// route, each route named with whether it's in the code or its fix; the code
// expires; a phone using it shows success and offers another pairing.
import type { Page, TestInfo } from "@playwright/test";

import { expect, test, withFake } from "./fixtures.ts";
import { readQRCode } from "./qr.ts";

/** A light and a dark screenshot of the window. */
async function shootBoth(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: testInfo.outputPath(`${name}-light.png`), animations: "disabled" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath(`${name}-dark.png`), animations: "disabled" });
  await page.emulateMedia({ colorScheme: "light" });
}

async function openPairing(page: Page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // The bot's own menu, on its entry in the open sidebar.
  await page.getByRole("button", { name: /^Show sidebar/u }).click();
  await page.getByRole("button", { name: "More for Pip" }).click();
  await page.getByRole("menuitem", { name: "Pair a Phone…" }).click();
  await expect(page).toHaveTitle("Pair a phone – Botto");
  const main = page.getByRole("main", { name: "Pair a phone" });
  await expect(main.getByRole("heading", { level: 1, name: "Take Pip with you" })).toBeVisible();
  return main;
}

const routes = (page: Page) => page.getByRole("list", { name: "Routes" }).getByRole("listitem");
const device = process.platform === "darwin" ? "Mac" : "computer";

test("pairs over every route: local network, Tailscale and a tunnel added here", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const main = await openPairing(page);
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  await expect(main.getByRole("timer")).toHaveText(/^Expires in [45]:\d\d · works once$/u);
  await expect(routes(page)).toHaveText([
    /^Local networkIn the code192\.168\.1\.20:3774$/u,
    /^TailscaleIn the code100\.101\.102\.103:3774$/u,
    /^HTTPS tunnelNot set up\. A tunnel reaches Pip from anywhere\.Add tunnel$/u,
  ]);

  // A tunnel that isn't HTTPS is refused with its fix; an HTTPS one goes in a fresh code.
  await main.getByRole("button", { name: "Add tunnel" }).click();
  const field = main.getByRole("textbox", { name: "Tunnel address" });
  await expect(field).toBeFocused();
  await field.fill("botto.example.com");
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription(/Enter the tunnel’s HTTPS address/u);
  await field.fill("https://Botto.Example.com/");
  await page.keyboard.press("Enter");
  await expect(routes(page).nth(2)).toHaveText(/^HTTPS tunnelIn the codebotto\.example\.comChange$/u);
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();

  // Copy link puts the link that carries all three routes on the clipboard.
  await main.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  const link = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(link).toMatch(
    /^http:\/\/192\.168\.1\.20:3774\/pair#token=([2-9A-Z]{12})&route=http%3A%2F%2F100\.101\.102\.103%3A3774&route=https%3A%2F%2Fbotto\.example\.com$/u,
  );

  // The code on screen is that same link, as a phone's camera reads it.
  expect(await readQRCode(main.getByRole("img", { name: "Phone pairing code" }))).toBe(link);

  // Typing it instead: each route's address and the one code.
  await main.getByText("Can’t scan? Type it instead").click();
  const code = /token=([2-9A-Z]{12})/u.exec(link)?.[1];
  await expect(main.getByRole("definition")).toHaveText(["http://192.168.1.20:3774", "http://100.101.102.103:3774", "https://botto.example.com", code!]);
  await main.getByText("Can’t scan? Type it instead").click();
  await shootBoth(page, testInfo, "pairing-all-routes");
});

test("names a route that failed, with its fix", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setPairingRoutes({ lan: "http://192.168.1.20:3774" }));
  const main = await openPairing(page);
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  await expect(routes(page).nth(1)).toHaveText(`TailscaleNot on. Turn on Tailscale on this ${device} to reach Pip away from home.`);
  await shootBoth(page, testInfo, "pairing-route-failed");

  // Turning Tailscale on, then a fresh link, puts it in the code.
  await withFake(app, (fake) => fake.setPairingRoutes({ lan: "http://192.168.1.20:3774", tailscale: "http://100.101.102.103:3774" }));
  await main.getByRole("button", { name: "Fresh link" }).click();
  await expect(routes(page).nth(1)).toHaveText(/^TailscaleIn the code/u);
});

test("without any route, mints nothing and says how to make one", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setPairingRoutes({ lan: "http://8.8.8.8:3774" }));
  const main = await openPairing(page);
  await expect(main.getByText("No way in yet")).toBeVisible();
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toHaveCount(0);
  await expect(routes(page).nth(0)).toHaveText(`Local networkThis ${device}’s address isn’t on a home or office network. Join your Wi‑Fi, then look again.`);
  await expect(main.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  await withFake(app, (fake) => fake.setPairingRoutes({ lan: "http://192.168.1.20:3774" }));
  await main.getByRole("button", { name: "Look again" }).click();
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
});

test("a code expires, and a fresh link replaces it", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setPairingLifetime(1_500));
  const main = await openPairing(page);
  await expect(main.getByText("This code expired.")).toBeVisible({ timeout: 4_000 });
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  // Nothing claims a route is in a code that no longer works.
  await expect(routes(page).nth(0)).toHaveText(/^Local networkFound/u);
  // A phone can't use it any more.
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(false);
  await shootBoth(page, testInfo, "pairing-expired");

  await withFake(app, (fake) => fake.setPairingLifetime(5 * 60_000));
  await main.getByRole("button", { name: "Fresh link" }).click();
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  await expect(main.getByRole("timer")).toHaveText(/^Expires in [45]:\d\d · works once$/u);
});

test("says when a phone paired, and pairs another", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const main = await openPairing(page);
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
  const done = main.getByRole("heading", { level: 1, name: "Pip is on your phone now" });
  await expect(done).toBeFocused();
  await shootBoth(page, testInfo, "pairing-paired");

  await main.getByRole("button", { name: "Pair another phone" }).click();
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 1, name: "Take Pip with you" })).toBeFocused();
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
  await expect(done).toBeVisible();
  await main.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
});

test("asks again once a stopped engine runs", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Refused twice while the engine runs: the screen asks once more by itself, then waits for the engine.
  for (let refusal = 0; refusal < 2; refusal += 1) {
    await withFake(app, (fake) => fake.failNext("pairPhone", { code: "unavailable", message: "Start Botto’s engine to pair a phone." }));
  }
  const main = await openPairing(page);
  await expect(main.getByRole("alert")).toHaveText("Start Botto’s engine to pair a phone.");
  await page.waitForTimeout(300);
  await expect(main.getByRole("alert")).toHaveText("Start Botto’s engine to pair a phone.");
  await withFake(app, (fake) => fake.setEngine("stopped"));
  await withFake(app, (fake) => fake.setEngine("running"));
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
});

test("is reached and used with the keyboard alone", { tag: "@macos" }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Tab reaches the bot, the Main Space in the sidebar's rail; ⇧F10 opens its menu, whose second item is Pair a Phone.
  const bot = page.getByRole("navigation", { name: "Spaces" }).getByRole("button", { name: /, Main Space$/u });
  for (let step = 0; step < 6 && !(await bot.evaluate((element) => element === document.activeElement)); step += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(bot).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Pair a Phone…" })).toBeFocused();
  await page.keyboard.press("Enter");
  const main = page.getByRole("main", { name: "Pair a phone" });
  await expect(main).toBeFocused();
  await expect(bot).not.toHaveAttribute("aria-current");
  await expect(main.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(main.getByRole("button", { name: "Fresh link" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(main.getByRole("button", { name: "Copy link" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(main.getByRole("button", { name: "Add tunnel" })).toBeFocused();
  await expect(main).toMatchAriaSnapshot(`
    - region "Take Pip with you":
      - img "Phone pairing code"
      - timer
      - button "Fresh link"
      - button "Copy link"
      - heading "Take Pip with you" [level=1]
      - paragraph
      - heading "How your phone finds Pip" [level=2]
      - list "Routes":
        - listitem: /Local network In the code/
        - listitem: /Tailscale In the code/
        - listitem: /HTTPS tunnel Not set up/
      - paragraph
      - group: Can’t scan? Type it instead
  `);
  // Closing the tunnel editor and making a fresh link keep focus where it was.
  await page.keyboard.press("Enter");
  await expect(main.getByRole("textbox", { name: "Tunnel address" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(main.getByRole("button", { name: "Add tunnel" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const fresh = main.getByRole("button", { name: "Fresh link" });
  await expect(fresh).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(fresh).toBeEnabled();
  await expect(fresh).toBeFocused();
  // ⌘[ goes back to where Phone was pressed.
  await page.keyboard.press("ControlOrMeta+[");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
});
