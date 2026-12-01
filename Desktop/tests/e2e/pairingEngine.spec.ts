// Pairing a phone on a disposable pinned engine (free port, temporary data):
// the window shows one code over this computer's routes, a second Botto
// client pairs with the link that code holds, as a phone would, and the
// window says the phone paired. Run with `npm run test:e2e:engine`.
import { EngineBottoService } from "../../src/core/engineService.ts";
import { routePairingURL } from "../../src/main/engine/pairing.ts";
import { MemoryCredentials } from "../engine/disposableEngine.ts";

import { expect, test } from "./fixtures.ts";
import { readQRCode } from "./qr.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });

test("a phone pairs with the code the window shows", async ({ page, engine }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole("status").filter({ hasText: /connection|Reconnecting/u })).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole("button", { name: /^Show sidebar/u }).click();
  await page.getByRole("button", { name: /^More for /u }).click();
  await page.getByRole("menuitem", { name: "Pair a Phone…" }).click();
  const main = page.getByRole("main", { name: "Pair a phone" });
  const code = main.getByRole("img", { name: "Phone pairing code" });
  const routes = page.getByRole("list", { name: "Routes" }).getByRole("listitem");
  await expect(routes).toHaveCount(3);
  await expect(code.or(main.getByText("No way in yet"))).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: testInfo.outputPath("pairing-engine.png"), animations: "disabled" });
  test.skip(await main.getByText("No way in yet").isVisible(), "This computer has no LAN or Tailscale address for a phone.");

  // The code holds a link on this computer's own routes, port included.
  const link = await readQRCode(code);
  expect(link).toMatch(new RegExp(`^http://[0-9.]+:${engine!.port}/pair#token=[2-9A-Z]{12}(&route=http%3A%2F%2F[0-9.]+%3A${engine!.port})?$`, "u"));
  await expect(routes.first()).toHaveText(new RegExp(`^Local networkIn the code[0-9.]+:${engine!.port}$`, "u"));

  // A phone redeems it. The test reaches the engine over loopback; the code is the same at every route.
  const phone = new EngineBottoService({
    access: { origin: engine!.origin, pair: async () => routePairingURL(link!, engine!.origin)! },
    credentials: new MemoryCredentials(),
    workspaceRoot: engine!.workspaceRoot,
    clientLabel: "Botto on a test phone",
  });
  try {
    await phone.connect();
    await expect(main.getByRole("heading", { level: 1, name: /is on your phone now$/u })).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: testInfo.outputPath("pairing-engine-paired.png"), animations: "disabled" });
    expect((await phone.snapshot()).connection.state).toBe("connected");
  } finally {
    await phone.disconnect();
  }

  // Another phone gets a fresh code; the used one is spent.
  await main.getByRole("button", { name: "Pair another phone" }).click();
  await expect(code).toBeVisible({ timeout: 20_000 });
  expect(await readQRCode(code)).not.toBe(link);
});
