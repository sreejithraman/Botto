// W8 first run on a disposable real engine: a fresh bot.json stays untouched
// until setup saves, quitting mid-flow writes nothing, and setup saves the name
// and face and renames the Main Space. Run with `npm run test:e2e:engine`; it
// needs the pinned engine archive, so CI's fake run skips it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";

import { closeBotto, expect, launchBotto, test } from "./fixtures.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine", engineBotSetUp: false });

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
}

const nameField = (page: Page) => page.getByRole("textbox", { name: "Your bot’s name" });

test("quitting mid-flow writes nothing; setup saves the name, the face and the Main Space's name", async ({ app, page, engine }, testInfo) => {
  test.setTimeout(120_000);
  const botFile = join(engine!.workspaceRoot, "bot.json");
  await expect(page.getByRole("heading", { level: 1, name: "Meet your new bot" })).toBeVisible({ timeout: 40_000 });
  const fresh = readFileSync(botFile, "utf8");
  expect(JSON.parse(fresh)).toMatchObject({ displayName: "Botto" });
  expect(JSON.parse(fresh)).not.toHaveProperty("avatar");
  expect(JSON.parse(fresh)).not.toHaveProperty("look");

  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type("Juno");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Say hello to Juno" })).toBeVisible();
  await closeBotto(app);
  expect(readFileSync(botFile, "utf8"), "quitting mid-flow left bot.json as it was").toBe(fresh);

  const again = await launchBotto({ service: "engine", fakeSeed: "default", engine, userData: testInfo.outputPath("user-data") });
  try {
    const window = await again.firstWindow();
    await expect(window.getByRole("heading", { level: 1, name: "Meet your new bot" })).toBeVisible({ timeout: 40_000 });
    await expect(nameField(window)).toBeFocused();
    await expect(nameField(window)).toHaveValue("");
    await window.keyboard.type("Juno");
    await window.keyboard.press("Enter");
    // The disposable engine runs with no provider CLI on its PATH: the guide comes next.
    await expect(window.getByRole("heading", { level: 1, name: "Juno needs a brain" })).toBeVisible({ timeout: 30_000 });
    const saved = JSON.parse(readFileSync(botFile, "utf8"));
    // Look v2, with the v1 mirror older clients draw.
    expect(saved).toMatchObject({ displayName: "Juno", look: { v: 2 }, avatar: { custom: true } });
    await shoot(window, testInfo, "engine-provider-guide");

    await window.getByRole("button", { name: "Not now" }).focus();
    await window.keyboard.press("Enter");
    const home = window.getByRole("main", { name: "Home" });
    await expect(home).toBeVisible();
    await expect(home.getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 })).toHaveText(["Juno"]);
    await shoot(window, testInfo, "engine-home");
  } finally {
    await closeBotto(again);
  }
});
