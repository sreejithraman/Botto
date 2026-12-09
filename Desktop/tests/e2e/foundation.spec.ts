import { expect, test, withFake } from "./fixtures.ts";

test("opens a Botto window on the fake's Main Space and Spaces", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  const home = page.getByRole("main", { name: "Home" });
  await expect(home).toBeVisible();
  const tiles = home.getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 });
  await expect(tiles).toHaveText(["Pip", "Lisbon trip", "Garden plan", "Tax documents"]);
  await expect(home.getByText("Main Space", { exact: true })).toBeVisible();

  await page.screenshot({ path: testInfo.outputPath("home-window.png") });
});

test("opens a Space and follows live changes from the service", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await page.getByRole("navigation", { name: "Spaces" }).getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const conversation = page.getByRole("main", { name: "Lisbon trip" });
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
  await expect(conversation.getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveText([
    "Plan three days in Lisbon.",
    // The reply shows the plan it delivered as a file card (W11).
    /^Here is a first plan\. Day 2 could start at the Alfama viewpoints\.lisbon-plan\.md/u,
  ]);

  await withFake(app, (fake) => fake.renameSpace("thread-lisbon", "Porto trip"));
  await expect(page.getByRole("heading", { level: 1, name: "Porto trip" })).toBeVisible();

  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "Porto has great tiles too."));
  await expect(page.getByRole("main", { name: "Porto trip" }).getByRole("list", { name: "Messages" }).locator(":scope > li").last()).toHaveText(
    "Porto has great tiles too.",
  );

  await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The engine stopped." }));
  await expect(page.getByRole("status").filter({ hasText: "Lost connection to Pip." })).toBeVisible();
});

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("shows first run and no Spaces", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Meet your new bot" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Spaces" })).toHaveCount(0);
  });
});
