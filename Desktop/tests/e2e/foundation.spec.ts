import { expect, test, withFake } from "./fixtures.ts";

test("opens a Botto window on the fake's Main Space and Spaces", async ({ page }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  await expect(page.getByRole("heading", { level: 1, name: "Pip" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Connection: connected");

  const spaces = page.getByRole("navigation", { name: "Spaces" });
  const mainSpace = spaces.getByRole("region", { name: "Main Space" });
  await expect(mainSpace.getByRole("button")).toHaveText(["Pip"]);
  await expect(spaces.getByRole("region", { name: "Spaces", exact: true }).getByRole("button")).toHaveText([
    "Lisbon trip",
    "Garden plan (unread) (needs you)",
    "Tax documents",
  ]);

  await page.screenshot({ path: testInfo.outputPath("placeholder-window.png") });
});

test("opens a Space and follows live changes from the service", async ({ app, page }) => {
  await page.getByRole("button", { name: "Lisbon trip" }).click();
  const conversation = page.getByRole("main", { name: "Conversation" });
  await expect(conversation.getByRole("heading", { name: "Lisbon trip" })).toBeVisible();
  await expect(conversation.getByRole("listitem")).toHaveText([
    "Plan three days in Lisbon.",
    "Here is a first plan. Day 2 could start at the Alfama viewpoints.",
  ]);

  await withFake(app, (fake) => fake.renameSpace("thread-lisbon", "Porto trip"));
  await expect(page.getByRole("button", { name: "Porto trip" })).toBeVisible();

  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "Porto has great tiles too."));
  await expect(conversation.getByRole("listitem").last()).toHaveText("Porto has great tiles too.");

  await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The engine stopped." }));
  await expect(page.getByRole("status")).toHaveText("Connection: disconnected");
});

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("shows no bot and no Spaces", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Botto" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Main Space" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Spaces", exact: true }).getByRole("button")).toHaveCount(0);
  });
});
