// The look picker on the fake, keyboard only: picks, Surprise me and the
// look v2 it writes to bot.json, with the v1 mirror older clients draw.
import type { Locator, Page } from "@playwright/test";

import { catalogShape, decodeRecipe } from "@botto/core/domain";
import { expect, test, withFake } from "./fixtures.ts";

const lab = "botto-app://app/look-lab.html";

interface BotFile {
  readonly look?: Record<string, unknown>;
  readonly avatar?: Record<string, unknown>;
}

/** Presses Tab until `target` has focus, as a person would. */
async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the control.");
}

/** Tabs into a choice group: the checked choice takes focus. */
async function tabIntoGroup(page: Page, name: string): Promise<void> {
  const group = page.getByRole("radiogroup", { name });
  await tabTo(page, group.locator('[role="radio"][tabindex="0"]'));
}

const botFile = (app: Parameters<typeof withFake>[0]) => withFake(app, (fake) => fake.botFile()) as Promise<BotFile>;
const lookWrites = (app: Parameters<typeof withFake>[0]) => withFake(app, (fake) => fake.lookWrites());

/** The saved look and its mirror agree: the mirror's recipe draws the look's shape in its colour. */
function expectMirror(file: BotFile): void {
  const definition = decodeRecipe(file.avatar?.["shape"] as string);
  expect(definition?.id).toBe((file.look?.["definition"] as { id: string }).id);
  expect(file.avatar).toMatchObject({ color: file.look?.["color"], custom: true, imageKind: "shape" });
}

test("picks a shape, colour and texture, surprises, and saves look v2 from the keyboard", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await page.goto(lab);
  const picker = page.getByRole("main", { name: "Look lab" });
  const status = page.getByRole("status");
  await expect(page.getByRole("radiogroup", { name: "Shape" }).getByRole("radio", { name: "Mug" })).toHaveAttribute("aria-checked", "true");
  const before = await lookWrites(app);

  // Shape: into the group, Home to Bot, one right to Cat, Space picks it.
  await tabIntoGroup(page, "Shape");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Cat" })).toBeFocused();
  // Walking past choices saves nothing.
  expect(await lookWrites(app)).toBe(before);
  await page.keyboard.press("Space");
  await expect(status).toHaveText("Saved.");
  let file = await botFile(app);
  expect(file.look).toMatchObject({ v: 2, shape: "cat", color: "#ff6a1a", texture: "fluffy", origin: "chosen" });
  expectMirror(file);

  // Colour: End is Pink, the last swatch.
  await tabIntoGroup(page, "Colour");
  await page.keyboard.press("End");
  await expect(page.getByRole("radio", { name: /^Pink/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Saved.");
  expect((await botFile(app)).look?.["color"]).toBe("#ec4899");

  // Texture: from Fluffy, two right is Sticker.
  await tabIntoGroup(page, "Texture");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Sticker" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(status).toHaveText("Saved.");
  file = await botFile(app);
  expect(file.look).toMatchObject({ shape: "cat", color: "#ec4899", texture: "sticker", origin: "chosen" });
  expectMirror(file);
  await picker.screenshot({ path: testInfo.outputPath("picked.png") });

  // Surprise me, keeping the colour: a new shape, the same pink, saved as random.
  await tabTo(page, page.getByRole("button", { name: "Keep colour" }));
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Keep colour" })).toHaveAttribute("aria-pressed", "true");
  await tabTo(page, page.getByRole("button", { name: "Surprise me" }));
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Saved.");
  file = await botFile(app);
  expect(file.look?.["shape"]).not.toBe("cat");
  expect(file.look).toMatchObject({ color: "#ec4899", origin: "random" });
  expectMirror(file);
  const rolled = file.look;

  // Each pick and roll wrote once.
  expect(await lookWrites(app)).toBe(before + 4);

  // The earlier look is one Tab away; going back saves it again.
  await tabTo(page, page.getByRole("button", { name: "Surprise me" }));
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Saved.");
  expect((await botFile(app)).look?.["shape"]).not.toBe(rolled?.["shape"]);
  const back = page.getByRole("group", { name: "Earlier" }).getByRole("button").first();
  await tabTo(page, back);
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Saved.");
  expect((await botFile(app)).look?.["shape"]).toBe(rolled?.["shape"]);

  // A reload reads the saved look back.
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Shape" }).locator('[aria-checked="true"]')).toHaveAttribute(
    "aria-label",
    catalogShape(String(rolled?.["shape"]))!.name,
  );
  await expect(page.getByRole("radiogroup", { name: "Texture" }).locator('[aria-checked="true"]')).toHaveAccessibleName(
    String(rolled?.["texture"]).replace(/^./, (letter) => letter.toUpperCase()),
  );
  await expect(page.getByRole("radiogroup", { name: "Colour" }).getByRole("radio", { name: /^Pink/ })).toHaveAttribute("aria-checked", "true");
});

test.describe("a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("writes no look until setup saves the proposed one", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
    await page.goto(lab);
    await expect(page.getByRole("button", { name: "Set up" })).toBeVisible();
    expect(await lookWrites(app)).toBe(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Set up" })).toBeVisible();
    expect(await lookWrites(app)).toBe(0);
    expect((await botFile(app)).look).toBeUndefined();

    const proposed = await page.getByRole("radiogroup", { name: "Shape" }).locator('[aria-checked="true"]').getAttribute("aria-label");
    await tabTo(page, page.getByRole("textbox", { name: "Name" }));
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Juno");
    await tabTo(page, page.getByRole("button", { name: "Set up" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toHaveText("Set up.");
    expect(await lookWrites(app)).toBe(1);
    const file = await botFile(app);
    expect(file.look).toMatchObject({ v: 2, origin: "random" });
    expect(catalogShape(String(file.look?.["shape"]))?.name).toBe(proposed);
    expectMirror(file);
  });
});

test("keeps one Tab stop per choice group, even when nothing in a group is checked", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
  await page.goto(lab);
  const stops = (name: string) => page.getByRole("radiogroup", { name }).locator('[role="radio"][tabindex="0"]');

  // Walk past a shape without picking it, then let a roll change the look.
  await tabIntoGroup(page, "Shape");
  await page.keyboard.press("ArrowRight");
  await tabTo(page, page.getByRole("button", { name: "Surprise me" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Saved.");
  for (const name of ["Shape", "Colour", "Texture"]) await expect(stops(name)).toHaveCount(1);

  // A colour from outside the palette, as a migrated v1 look can have: no swatch is checked.
  const current = await page.evaluate(async () => (await window.botto.call("snapshot", [])) as { ok: true; value: { bot: { look: object } } });
  const saved = await page.evaluate(
    async (look) => window.botto.call("setLook", [{ ...look, color: "#ff8800", origin: "chosen" }] as never),
    current.value.bot.look,
  );
  expect(saved).toMatchObject({ ok: true });
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Colour" }).locator('[aria-checked="true"]')).toHaveCount(0);
  await expect(stops("Colour")).toHaveCount(1);
  await tabIntoGroup(page, "Colour");
  await expect(page.getByRole("radio", { name: /^White/ })).toBeFocused();
});
