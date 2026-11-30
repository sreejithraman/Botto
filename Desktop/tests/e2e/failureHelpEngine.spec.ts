// W34 on a disposable real engine with no provider CLI on its PATH: the set-up
// bot's Home and Main Space offer the provider guide (W16-F2), and a send's
// failed run says why in plain words, keeping the engine's own words behind
// Show details (W16-F6). Run with `npm run test:e2e:engine`; it needs the
// pinned engine archive, so CI's fake run skips it.
import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("a set-up bot with no working provider gets help, and its failed run says why", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1100, height: 760 });
  const home = page.getByRole("main", { name: "Home" });
  await expect(home).toBeVisible({ timeout: 40_000 });
  // The engine finds Claude and Codex nowhere on this PATH.
  await expect(home.getByText("Botto needs Claude or Codex on this Mac to think.")).toBeVisible({ timeout: 30_000 });
  await shoot(page, testInfo, "engine-home-provider-help");

  const main = home.getByRole("region", { name: "Spaces" }).getByRole("button", { name: "Botto", exact: true });
  await tabTo(page, main);
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Botto" });
  const field = room.getByRole("textbox", { name: "Message Botto" });
  await expect(field).toBeVisible({ timeout: 30_000 });
  await tabTo(page, field);
  await page.keyboard.type("Hello from W34");
  await page.keyboard.press("Enter");

  const messages = room.getByRole("list", { name: "Messages" });
  await expect(messages).toContainText("Hello from W34", { timeout: 30_000 });
  const notice = messages.getByRole("status");
  await expect(notice).toContainText("I need Claude or Codex on this Mac to answer.", { timeout: 30_000 });
  await expect(notice).toContainText("Set one up, then send your message again.");
  await expect(notice.getByRole("button", { name: "Show me how" })).toBeVisible();
  // The engine's words stay behind Show details.
  const raw = /process exited with code/u;
  await expect(room.getByText(raw)).toBeHidden();
  await notice.getByRole("button", { name: "Show details" }).focus();
  await page.keyboard.press("Enter");
  await expect(notice.getByLabel("What the provider reported")).toHaveText(raw);
  await shoot(page, testInfo, "engine-failed-run");
});
