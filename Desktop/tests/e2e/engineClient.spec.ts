// W1's foundation smoke on Botto's engine service: the app's own supervisor runs
// the pinned T3 engine on a free port with temporary data, and the T3 client
// connects when it runs. Run with `npm run test:e2e:engine`; it needs the pinned
// engine archive (scripts/bundle-t3-engine.sh), so CI's fake run skips it.
import type { Space } from "../../src/contract/model.ts";
import { type CredentialStore, EngineBottoService } from "../../src/core/engineService.ts";
import type { EngineSandbox } from "../engine/disposableEngine.ts";
import { expect, test } from "./fixtures.ts";

test.skip(process.env["BOTTO_E2E_ENGINE"] !== "1", "Set BOTTO_E2E_ENGINE=1 (npm run test:e2e:engine) to run against a real engine.");
test.use({ service: "engine" });

/** Another Botto client on the same engine, as a phone would be. */
async function otherClient(engine: EngineSandbox): Promise<EngineBottoService> {
  let saved: string | undefined;
  const credentials: CredentialStore = {
    load: async () => saved,
    save: async (value) => {
      saved = value;
    },
    clear: async () => {
      saved = undefined;
    },
  };
  const client = new EngineBottoService({
    access: { origin: engine.origin, pair: async () => engine.pair() },
    credentials,
    workspaceRoot: engine.workspaceRoot,
  });
  await client.connect();
  return client;
}

test("opens a Botto window on the engine's Main Space and Spaces", async ({ page, engine }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  await expect(page.getByRole("status")).toHaveText("Connection: connected", { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Botto" })).toBeVisible();
  const spaces = page.getByRole("navigation", { name: "Spaces" });
  await expect(spaces.getByRole("region", { name: "Main Space" }).getByRole("button")).toHaveText(["Botto"]);

  const phone = await otherClient(engine!);
  try {
    const created: Space[] = [];
    for (const title of ["Tax documents", "Garden plan", "Lisbon trip"]) created.push(await phone.createSpace({ title }));
    await phone.setSpacePinned(created[2]!.id, true);
    const archived = await phone.createSpace({ title: "Old errands" });
    await phone.setSpaceArchived(archived.id, true);
    // Pinned first, then the most recently active; archived Spaces stay out of the list.
    await expect(spaces.getByRole("region", { name: "Spaces", exact: true }).getByRole("button")).toHaveText([
      "Lisbon trip",
      "Garden plan",
      "Tax documents",
    ]);
  } finally {
    await phone.disconnect();
  }
  await page.screenshot({ path: testInfo.outputPath("engine-window.png") });
});

test("opens a Space and follows live changes from the engine", async ({ page, engine }, testInfo) => {
  await expect(page.getByRole("status")).toHaveText("Connection: connected", { timeout: 20_000 });
  const phone = await otherClient(engine!);
  try {
    const space = await phone.createSpace({ title: "Lisbon trip" });
    await page.getByRole("button", { name: "Lisbon trip" }).click();
    const conversation = page.getByRole("main", { name: "Conversation" });
    await expect(conversation.getByRole("heading", { name: "Lisbon trip" })).toBeVisible();
    await expect(conversation.getByRole("listitem")).toHaveCount(0);

    await phone.renameSpace(space.id, "Porto trip");
    await expect(page.getByRole("button", { name: "Porto trip" })).toBeVisible();

    await phone.selectSpace(space.id);
    await phone.send({ spaceId: space.id, text: "Plan three days in Porto.", attachments: [] });
    await expect(conversation.getByRole("listitem").first()).toHaveText("Plan three days in Porto.");
    await page.screenshot({ path: testInfo.outputPath("engine-conversation.png") });
  } finally {
    await phone.disconnect();
  }

  // Stopping the engine from the window disconnects; starting it connects again.
  const call = (method: string) => page.evaluate((name) => window.botto.call(name as never, [] as never), method);
  expect(await call("stopEngine")).toEqual({ ok: true });
  await expect(page.getByRole("status")).toHaveText("Connection: disconnected", { timeout: 20_000 });
  expect(await call("startEngine")).toEqual({ ok: true });
  await expect(page.getByRole("status")).toHaveText("Connection: connected", { timeout: 40_000 });
  await expect(page.getByRole("button", { name: "Porto trip" })).toBeVisible();
});

test.describe("on an engine without a model", () => {
  test.use({ engineModel: false });

  test("shows the bot and no Spaces", async ({ page }) => {
    await expect(page.getByRole("status")).toHaveText("Connection: connected", { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Botto" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Main Space" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Spaces", exact: true }).getByRole("button")).toHaveCount(0);
  });
});
