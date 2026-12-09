// The app shell on the fake: Home and a Space as routes, keyboard navigation
// between them through the switcher slot, and the window-wide states.
import type { ElectronApplication, Page } from "@playwright/test";

import type { FakeBottoService } from "@botto/core/fake";
import { expect, test, withFake } from "./fixtures.ts";

const shoot = (page: Page, path: string) => page.screenshot({ path, animations: "disabled" });

// The sidebar: closed, a rail of the Main Space and the pinned Spaces; open, Home, then every Space.
const aside = (page: Page) => page.getByRole("complementary", { name: "Sidebar" });
const sidebar = (page: Page) => page.getByRole("navigation", { name: "Spaces" });
const toggle = (page: Page) => aside(page).getByRole("button", { name: /^(Show|Hide) sidebar/u });
async function showSidebar(page: Page) {
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await settled(page);
}
/** The sidebar has finished growing or folding. */
const settled = (page: Page) =>
  expect.poll(() => aside(page).evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
const row = (page: Page, name: string) => sidebar(page).getByRole("button", { name, exact: true });
const homeRow = (page: Page) => sidebar(page).getByRole("button", { name: /^Home/u });
// W9's find-or-start field, in the sidebar's foot.
const find = (page: Page) => page.getByRole("complementary", { name: "Sidebar" }).getByRole("combobox", { name: "Find or start a Space" });
const mac = process.platform === "darwin";
const command = mac ? "Meta" : "Control";
const commandLabel = mac ? "⌘" : "Ctrl+";
const sidebarShortcut = mac ? "Control+Meta+S" : "Control+Shift+S";
// The sidebar's own announcement of a pinned Space's move.
const moveStatus = (page: Page) => page.locator(".b-sidebar > [role='status']");

/** One open stays in flight while the window navigates or the host disconnects. */
function holdOpen(app: ElectronApplication) {
  return app.evaluateHandle(() => {
    const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
    const select = fake.selectSpace;
    const opened = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    fake.selectSpace = async (id) => {
      fake.selectSpace = select;
      opened.resolve();
      try {
        await resume.promise;
        fake.failNext("selectSpace", { code: "disconnected", message: "The engine stopped answering." });
        return await select(id);
      } finally {
        finished.resolve();
      }
    };
    return { opened: opened.promise, release: () => resume.resolve(), finished: finished.promise };
  });
}

test("opens on Home with the bot's greeting and every live Space", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  await expect(page).toHaveTitle("Botto");
  // The rail: the sidebar button, then the Main Space and the pinned Spaces, centred on the window's left edge.
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveCount(2);
  await expect(pinned.nth(0)).toHaveAccessibleName("Pip, Main Space");
  await expect(pinned.nth(1)).toHaveAccessibleName("Lisbon trip");
  // Garden plan needs you, outside the rail, so the button says so.
  await expect(toggle(page)).toHaveAccessibleName("Show sidebar, 1 more Space needs you");
  await expect(homeRow(page)).toBeHidden();
  await expect(sidebar(page).getByRole("button", { name: "Create a space" })).toBeHidden();
  await expect(find(page)).toBeHidden();
  const rail = (await aside(page).boundingBox())!;
  const height = await page.evaluate(() => window.innerHeight);
  expect(rail.x).toBeLessThan(16);
  expect(rail.width).toBeLessThan(64);
  expect(Math.abs(rail.y + rail.height / 2 - height / 2)).toBeLessThanOrEqual(1);
  await shoot(page, testInfo.outputPath("shell-rail.png"));

  // Open, the same surface: Home, pinned Spaces with the Main Space first, then the rest, then "Create a space".
  await showSidebar(page);
  await expect(row(page, "Home")).toHaveAttribute("aria-current", "page");
  await expect(pinned).toHaveCount(2);
  const others = sidebar(page).getByRole("list", { name: "Spaces" }).getByRole("button");
  await expect(others).toHaveCount(2);
  await expect(others.nth(0)).toHaveAccessibleName("Garden plan, needs you, unread");
  await expect(others.nth(1)).toHaveAccessibleName("Tax documents");
  await expect(sidebar(page).getByRole("button", { name: "Create a space" })).toBeVisible();
  const sideFoot = page.getByRole("complementary", { name: "Sidebar" });
  await expect(find(page)).toBeVisible();
  await expect(sideFoot.getByRole("button", { name: "New Space" })).toBeVisible();

  const main = page.getByRole("main", { name: "Home" });
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/u);
  await expect(main).toContainText("Garden plan needs a decision from you.");
  const tiles = main.getByRole("region", { name: "Spaces" }).getByRole("heading", { level: 3 }).getByRole("button");
  const names = ["Pip", "Lisbon trip", "Garden plan, unread", "Tax documents"];
  await expect(tiles).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(tiles.nth(index)).toHaveAccessibleName(name);
  await expect(main).toContainText("Archived · 1");
  await shoot(page, testInfo.outputPath("shell-home.png"));
});

test("moves between Home and Spaces with the keyboard alone", { tag: "@macos" }, async ({ page }, testInfo) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Tab reaches the sidebar button, then the rail at its first Space; the arrow keys move within it.
  await page.keyboard.press("Tab");
  await expect(toggle(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row(page, "Pip, Main Space")).toBeFocused();
  // A focused pin says its name beside the rail; the Main Space goes by the bot's name.
  await expect(page.locator(".b-rail-tip")).toHaveText(`Pip${commandLabel}1`);
  await page.keyboard.press("End");
  await expect(row(page, "Lisbon trip")).toBeFocused();
  await expect(page.locator(".b-rail-tip")).toHaveText(`Lisbon trip${commandLabel}2`);

  // ⌃⌘S opens the sidebar: Home, every Space, and "Create a space" join the list.
  await page.keyboard.press(sidebarShortcut);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".b-rail-tip")).toHaveCount(0);
  await page.keyboard.press("End");
  await expect(sidebar(page).getByRole("button", { name: "Create a space" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(homeRow(page)).toBeFocused();
  // Escape closes it, back to the sidebar button.
  await page.keyboard.press("Escape");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(toggle(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  // The Space opens: its name under its face, in the window title, and its history.
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room).toBeFocused();
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveText([
    "Plan three days in Lisbon.",
    // The reply shows the plan it delivered as a file card (W11).
    /^Here is a first plan\. Day 2 could start at the Alfama viewpoints\.lisbon-plan\.md/u,
  ]);
  await expect(row(page, "Lisbon trip")).toHaveAttribute("aria-current", "page");
  await shoot(page, testInfo.outputPath("shell-space.png"));

  // Shift-Tab from the Space reaches the rail at the open Space.
  await page.keyboard.press("Shift+Tab");
  await expect(row(page, "Lisbon trip")).toBeFocused();
  // Open, Shift-Tab reaches the sidebar's foot, the control just before the place.
  await page.keyboard.press(sidebarShortcut);
  await expect(homeRow(page)).toHaveAccessibleName("Home, 1 Space needs you");
  await expect(homeRow(page)).not.toHaveAttribute("aria-current");
  await page.getByRole("main", { name: "Lisbon trip" }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(aside(page).getByRole("button", { name: "New Space" })).toBeFocused();
  await page.keyboard.press(sidebarShortcut);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");

  // ⌘1 opens the Main Space, ⌘2 the first pinned Space; ⌃Tab walks every Space.
  await page.keyboard.press(`${command}+1`);
  await expect(page.getByRole("main", { name: "Pip" })).toBeVisible();
  await page.keyboard.press(`${command}+2`);
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  await page.keyboard.press("Control+Tab");
  await expect(page.getByRole("main", { name: "Garden plan" })).toBeVisible();
  await page.keyboard.press("Control+Shift+Tab");
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();

  // ⇧⌘H goes Home; ⌘[ and ⌘] go back and forward.
  await page.keyboard.press(`${command}+Shift+H`);
  await expect(page.getByRole("main", { name: "Home" })).toBeFocused();
  await page.keyboard.press(`${command}+BracketLeft`);
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  await page.keyboard.press(`${command}+BracketRight`);
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();

  // ⌘K opens the sidebar and focuses find; its results open upward, inside the window; Return opens the
  // picked Space and the sidebar closes again; Escape clears, then closes.
  await page.keyboard.press(`${command}+K`);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(find(page)).toBeFocused();
  await page.keyboard.type("tax");
  const results = page.getByRole("listbox", { name: "Spaces and files" });
  await expect(results.getByRole("option", { name: /Tax documents/u })).toBeVisible();
  const box = (await results.boundingBox())!;
  const field = (await find(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(field.y);
  await page.keyboard.press("ArrowDown");
  await expect(results.getByRole("option", { selected: true })).toContainText("Tax documents");
  await shoot(page, testInfo.outputPath("shell-find.png"));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Tax documents" })).toBeVisible();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press(`${command}+K`);
  await expect(find(page)).toBeFocused();
  await page.keyboard.type("x");
  await page.keyboard.press("Escape");
  await expect(find(page)).toHaveValue("");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(toggle(page)).toBeFocused();

  // A Space's card on Home opens it with Enter.
  await page.keyboard.press(`${command}+Shift+H`);
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: /^Garden plan/u }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Garden plan" })).toBeVisible();
});

test("refocuses sidebar search when reopened before the navigation blur frame", { tag: "@macos" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await page.keyboard.press(`${command}+K`);
  await expect(find(page)).toBeFocused();
  await page.keyboard.type("tax");
  await expect(page.getByRole("option", { name: /Tax documents/u })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toContainText("Tax documents");
  // The blur check only closes a sidebar while the window itself has focus.
  expect(await page.evaluate(() => document.hasFocus())).toBe(true);

  // Hold the navigation's blur frame until the second keyboard shortcut has reopened the sidebar.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Tax documents" })).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press(`${command}+K`);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await page.clock.resume();

  await expect(find(page)).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
});

test("refocuses sidebar search when the shortcut follows focus leaving the sidebar", { tag: "@macos" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await page.keyboard.press(`${command}+K`);
  await expect(find(page)).toBeFocused();
  expect(await page.evaluate(() => document.hasFocus())).toBe(true);

  // Leave the sidebar with Tab, then invoke search again while the blur check is still pending.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await page.keyboard.press("Tab");
  await expect(aside(page).getByRole("button", { name: "New Space" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("main", { name: "Home" }).getByRole("button").first()).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press(`${command}+K`);
  await page.clock.resume();

  await expect(find(page)).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
});

test("enters the open sidebar at the open place, and reaches the bot's menu from its row", async ({ page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await row(page, "Lisbon trip").click();
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  await showSidebar(page);
  await toggle(page).focus();
  await page.keyboard.press("Tab");
  await expect(row(page, "Lisbon trip")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(row(page, "Pip, Main Space")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(aside(page).getByRole("button", { name: "More for Pip" })).toBeFocused();
});

test("keeps keyboard focus when ⌃⌘S folds away what had it", { tag: "@macos" }, async ({ page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const foldsFrom = async (focus: () => Promise<void>) => {
    await showSidebar(page);
    await focus();
    await page.keyboard.press(sidebarShortcut);
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  };
  // Another Space's row, the foot's Settings, and the bot's open menu all go back to the sidebar button.
  await foldsFrom(() => row(page, "Tax documents").focus());
  await expect(toggle(page)).toBeFocused();
  await foldsFrom(() => aside(page).getByRole("button", { name: "Settings", exact: true }).focus());
  await expect(toggle(page)).toBeFocused();
  await foldsFrom(async () => {
    await aside(page).getByRole("button", { name: "More for Pip" }).click();
    await expect(page.getByRole("menuitem").first()).toBeFocused();
  });
  await expect(toggle(page)).toBeFocused();
  // The menu folds away with its button: it's closed, not left open out of sight.
  await expect(aside(page).locator(".b-menu")).toHaveCount(0);
  // A pinned Space's row stays in the rail, and keeps focus.
  await foldsFrom(() => row(page, "Lisbon trip").focus());
  await expect(row(page, "Lisbon trip")).toBeFocused();
});

test("hears ⌘K pressed the moment Home first shows", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // On a reload, ⌘K comes as soon as Home is on the page, before React's passive effects have run.
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"))!;
    const pressWhenHomeShows = `new MutationObserver((_records, observer) => {
      if (!document.querySelector('main.b-shell__main[aria-label="Home"]:not([hidden])')) return;
      observer.disconnect();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", metaKey: true, ctrlKey: true, bubbles: true }));
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "aria-label"] });`;
    window.webContents.once("dom-ready", () => void window.webContents.executeJavaScript(pressWhenHomeShows));
    window.webContents.reload();
  });
  await expect(find(page)).toBeFocused();
});

test("closes a sidebar opened for one pick once focus leaves it, like an overlay", { tag: "@macos" }, async ({ page }) => {
  const home = page.getByRole("main", { name: "Home" });
  await expect(home).toBeVisible();
  // ⌘K: a click between the sidebar's controls keeps it open; a click on the content closes it.
  await page.keyboard.press("ControlOrMeta+K");
  await expect(find(page)).toBeFocused();
  await settled(page);
  const panel = (await aside(page).boundingBox())!;
  await page.mouse.click(panel.x + panel.width - 6, panel.y + panel.height / 2);
  await page.waitForTimeout(100);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await home.getByRole("heading", { level: 1 }).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  // Tabbing out closes it too.
  await page.keyboard.press("ControlOrMeta+K");
  await expect(find(page)).toBeFocused();
  await home.getByRole("button").first().focus();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  // Picking the place already showing closes it too.
  await page.keyboard.press("ControlOrMeta+K");
  await expect(find(page)).toBeFocused();
  await homeRow(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await row(page, "Lisbon trip").click();
  await page.keyboard.press("ControlOrMeta+K");
  await find(page).fill("Lisbon trip");
  await expect(page.getByRole("listbox", { name: "Spaces and files" }).getByRole("option", { selected: true })).toContainText("Lisbon trip");
  await find(page).press("Enter");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ControlOrMeta+Shift+H");
  // Opened with its button, it stays open whatever has focus.
  await showSidebar(page);
  await home.getByRole("heading", { level: 1 }).click();
  await home.getByRole("button").first().focus();
  await page.waitForTimeout(100);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
});

test("grows the rail into the sidebar panel and back, or fades the new shape in with Reduce Motion", { tag: "@macos" }, async ({ page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const shape = () =>
    aside(page).evaluate((element) => {
      const box = element.getBoundingClientRect();
      const running = element.getAnimations().map((animation) =>
        animation instanceof CSSTransition ? animation.transitionProperty : (animation as CSSAnimation).animationName,
      );
      return { left: box.left, width: box.width, running: running.sort() };
    });
  // The click's grow or fade is held at its first frame, so the checks read it from the start however late they look.
  const clickHeld = async (motion: "width" | "b-sidebar-fade-open" | "b-sidebar-fade-rail") => {
    await aside(page).evaluate((element, name) => {
      const type = name === "width" ? "transitionrun" : "animationstart";
      element.addEventListener(type, function hold(event) {
        const started = event instanceof TransitionEvent ? event.propertyName : (event as AnimationEvent).animationName;
        if (event.target !== element || started !== name) return;
        element.removeEventListener(type, hold);
        for (const animation of element.getAnimations()) {
          animation.pause();
          animation.currentTime = 0;
        }
      });
    }, motion);
    await toggle(page).click();
    await expect.poll(() => aside(page).evaluate((element) => element.getAnimations().some((animation) => animation.playState === "paused"))).toBe(true);
  };
  const letGo = () => aside(page).evaluate((element) => element.getAnimations().forEach((animation) => animation.play()));
  const rail = await shape();
  // One surface: the same rounded panel widens and grows where it floats, inset from the window's edge.
  await clickHeld("width");
  const growing = await shape();
  expect(growing.width).toBe(rail.width);
  expect(growing.running).toEqual(expect.arrayContaining(["height", "width"]));
  // It takes a moment, and halfway through it's partway grown; then it goes on.
  const { duration, halfway } = await aside(page).evaluate((element) => {
    const timing = element.getAnimations().map((animation) => Number(animation.effect?.getComputedTiming().duration));
    for (const animation of element.getAnimations()) animation.currentTime = Number(animation.effect?.getComputedTiming().duration) / 2;
    const { width } = element.getBoundingClientRect();
    for (const animation of element.getAnimations()) animation.play();
    return { duration: Math.min(...timing), halfway: width };
  });
  expect(duration).toBeGreaterThanOrEqual(200);
  expect(halfway).toBeGreaterThan(rail.width);
  await settled(page);
  const docked = await shape();
  expect(docked.width).toBeGreaterThanOrEqual(200);
  expect(halfway).toBeLessThan(docked.width);
  expect(docked.left).toBe(rail.left);
  expect(await aside(page).evaluate((element) => getComputedStyle(element).borderTopLeftRadius)).toBe("28px");
  await toggle(page).click();
  await settled(page);
  expect(await shape()).toMatchObject({ left: rail.left, width: rail.width });

  // Reduce Motion: the open shape at once, fading in; then the rail at once, fading in.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await clickHeld("b-sidebar-fade-open");
  const open = await shape();
  expect(open.width).toBeGreaterThanOrEqual(200);
  expect(open.running).toEqual(["b-sidebar-fade-open"]);
  // Its content comes with it, not after the fade.
  const delays = await homeRow(page).evaluate((element) => getComputedStyle(element.closest(".b-reveal")!).transitionDelay);
  expect(delays.split(", ").every((delay) => delay === "0s")).toBe(true);
  // So does the needs-you ring.
  const ring = await row(page, "Garden plan, needs you, unread").evaluate(
    (element) => getComputedStyle(element.querySelector(".b-side-row__icon")!, "::after").transitionDelay,
  );
  expect(ring).toBe("0s");
  await letGo();
  await settled(page);
  await clickHeld("b-sidebar-fade-rail");
  const closed = await shape();
  expect(closed.width).toBe(rail.width);
  expect(closed.running).toEqual(["b-sidebar-fade-rail"]);
  await letGo();
  await settled(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
});

test("moves pinned Spaces with the keyboard and by dragging, and keeps the Main Space first", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", true));
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveCount(3);
  await expect(pinned.nth(2)).toHaveAccessibleName("Tax documents");

  await row(page, "Tax documents").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned.nth(1)).toHaveAccessibleName("Tax documents");
  await expect(row(page, "Tax documents")).toBeFocused();
  await expect(moveStatus(page)).toHaveText("Tax documents moved to place 2 of 3 pinned.");
  // The Main Space stays first.
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned.nth(0)).toHaveAccessibleName("Pip, Main Space");
  await expect(pinned.nth(1)).toHaveAccessibleName("Tax documents");
  // ⌘2 now opens Tax documents.
  await page.keyboard.press("ControlOrMeta+2");
  await expect(page.getByRole("main", { name: "Tax documents" })).toBeVisible();
  await shoot(page, testInfo.outputPath("shell-pinned.png"));

  // Drag Lisbon trip back above Tax documents.
  await row(page, "Lisbon trip").dragTo(row(page, "Tax documents"));
  await expect(pinned.nth(1)).toHaveAccessibleName("Lisbon trip");
  await expect(pinned.nth(2)).toHaveAccessibleName("Tax documents");
  // The order is the service's, not just the screen's.
  const order = await withFake(app, (fake) =>
    fake.snapshot().then((value) => value.spaces.filter((space) => space.isPinned).sort((a, b) => ((a.pinOrder ?? "") < (b.pinOrder ?? "") ? -1 : 1)).map((space) => space.id)),
  );
  expect(order.filter((id) => id !== "thread-main")).toEqual(["thread-lisbon", "thread-taxes"]);
});

test("shows where a dragged pin will land, inset like the rows", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", true));
  await showSidebar(page);
  const from = (await row(page, "Tax documents").boundingBox())!;
  const to = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 8, { steps: 8 });
  const line = page.locator(".b-sidebar__pins .is-drop-target");
  await expect(line).toHaveCount(1);
  const panel = (await aside(page).boundingBox())!;
  const mark = await line.evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return { left: element.getBoundingClientRect().left + Number.parseFloat(style.left), radius: style.borderTopLeftRadius };
  });
  expect(mark.left - panel.x).toBeGreaterThanOrEqual(10);
  expect(mark.radius).not.toBe("0px");
  // Over the Main Space, which stays first, nothing would drop: the line goes.
  const main = (await row(page, "Pip, Main Space").boundingBox())!;
  await page.mouse.move(main.x + 60, main.y + main.height / 2, { steps: 6 });
  await expect(line).toHaveCount(0);
  await page.mouse.move(to.x + 60, to.y + 8, { steps: 6 });
  await expect(line).toHaveCount(1);
  // Off the pinned list, a drop would do nothing, so the line goes.
  await page.mouse.move(panel.x + panel.width + 200, to.y, { steps: 6 });
  await expect(line).toHaveCount(0);
  await page.mouse.up();

  // A pin unpinned elsewhere mid-drag ends the drag: no line, no end slot left behind.
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 8, { steps: 8 });
  await expect(line).toHaveCount(1);
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", false));
  await expect(line).toHaveCount(0);
  await expect(page.locator(".b-sidebar__drop-end")).toHaveCount(0);
  await page.mouse.up();
});

test("puts the window buttons on the sidebar's top bar, open or not", { tag: "@macos" }, async ({ app, page }) => {
  test.skip(process.platform !== "darwin", "macOS draws the window buttons.");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const position = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().startsWith("botto-app:"))?.getWindowButtonPosition(),
  );
  // 12 px from the window's edges to the panel, then clear of its 28 px corner and level with its 46 px top bar.
  expect(position).toEqual({ x: 30, y: 29 });
});

test("says a move from the order that results, not the one asked for", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  // Another device unpins Tax documents just as Lisbon trip is moved below it, before Garden plan: Lisbon trip
  // is already there, so it stays where it was.
  await app.evaluate(() => {
    const fake = (globalThis as typeof globalThis & { bottoFake: FakeBottoService }).bottoFake;
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async () => {
      fake.movePinnedSpace = move;
      await fake.setSpacePinned("thread-taxes", false);
      return [];
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u]);
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("");
  // Another device then reorders the pins: that's its move, not this one, so nothing is said of Lisbon trip.
  await withFake(app, (fake) => fake.movePinnedSpace("thread-garden", { before: "thread-lisbon" }));
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u]);
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("");
  // Its own next move is said.
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 2 of 3 pinned.");
});

test("moves nothing when a pin is dropped where it already is", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", true));
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u]);
  const keys = () => withFake(app, (fake) => fake.snapshot().then((value) => value.spaces.filter((space) => space.isPinned).map((space) => [space.id, space.pinOrder ?? ""])));
  const before = await keys();
  // Lisbon trip already sits just before Tax documents.
  await row(page, "Lisbon trip").dragTo(row(page, "Tax documents"));
  await page.waitForTimeout(200);
  expect(await keys()).toEqual(before);
  await expect(moveStatus(page)).toHaveText("");
});

test("ignores a pinned Space dropped on one that isn't pinned", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", true));
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveCount(3);
  await showSidebar(page);
  await row(page, "Lisbon trip").dragTo(row(page, "Garden plan, needs you, unread"));
  await expect(pinned.nth(1)).toHaveAccessibleName("Lisbon trip");
  await expect(moveStatus(page)).toHaveText("");
  await expect(page.getByRole("status").filter({ hasText: "Couldn’t move" })).toHaveCount(0);
});

const pinnedIds = (app: ElectronApplication) =>
  withFake(app, (fake) =>
    fake.snapshot().then((value) => value.spaces.filter((space) => space.isPinned).sort((a, b) => ((a.pinOrder ?? "") < (b.pinOrder ?? "") ? -1 : 1)).map((space) => space.id)),
  );
const pinCalls = (app: ElectronApplication) =>
  withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "setSpacePinned" || entry.method === "movePinnedSpace").map((entry) => entry.method));

test("pins a Space dragged into the Pinned group where it lands, in one pin (W26-F15)", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u]);
  const calls = (await pinCalls(app)).length;
  await row(page, "Tax documents").dragTo(row(page, "Lisbon trip"));
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u]);
  await expect(moveStatus(page)).toHaveText("Tax documents pinned at place 2 of 3.");
  // The service's order, from one pin and no move after it.
  expect((await pinnedIds(app)).filter((id) => id !== "thread-main")).toEqual(["thread-taxes", "thread-lisbon"]);
  expect((await pinCalls(app)).slice(calls)).toEqual(["setSpacePinned"]);
});

test("pins a Space dragged from Home into the rail, before a pin or at the end", async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Exercise the path where the second card's drag handle is near the bottom of the viewport.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(720, 480));
  await page.waitForFunction(() => window.innerWidth === 720 && window.innerHeight === 480);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  const card = (id: string) => page.locator(`.spaces__card[data-space-id="${id}"] .b-tile__open`);
  await card("thread-taxes").dragTo(row(page, "Lisbon trip"));
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u]);
  expect((await pinnedIds(app)).filter((id) => id !== "thread-main")).toEqual(["thread-taxes", "thread-lisbon"]);
  // Hover scrolls the drag handle into view and puts the pointer on it.
  await card("thread-garden").hover();
  const last = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
  const end = page.locator(".b-sidebar__drop-end");
  await expect(end).toHaveCount(1);
  const slot = (await end.boundingBox())!;
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 4 });
  // A drag hears where it is as the pointer moves.
  await page.mouse.move(slot.x + slot.width / 2 + 2, slot.y + slot.height / 2, { steps: 2 });
  await expect(end).toHaveClass(/is-drop-target/u);
  await page.mouse.up();
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await expect(end).toHaveCount(0);
  // The Main Space's card stays put: it's always pinned, first.
  await expect(card("thread-main")).not.toHaveAttribute("draggable", "true");
});

test("drops where the line shows, in the gap above a pin as on it", async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await page.locator('.spaces__card[data-space-id="thread-taxes"] .b-tile__open').hover();
  const to = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 4, { steps: 8 });
  // Just above the row, where its line sits, outside the row itself.
  const gap = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.move(gap.x + gap.width / 2, gap.y - 2, { steps: 2 });
  await page.mouse.move(gap.x + gap.width / 2 + 1, gap.y - 2, { steps: 1 });
  await expect(page.locator(".b-sidebar__pins .is-drop-target")).toHaveCount(1);
  await page.mouse.up();
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u]);
  expect((await pinnedIds(app)).filter((id) => id !== "thread-main")).toEqual(["thread-taxes", "thread-lisbon"]);
});

test("never says a move another one has overtaken, even when its key comes back", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  // Each move is made at once, but its reply waits; the first one's key is kept.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void>; firstKey?: string };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      gate.firstKey ??= writes.at(-1)?.orderKey ?? "";
      await gate.held;
      return writes;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Garden plan/u, /Lisbon trip/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned.");
  // Another device then puts Lisbon trip back where the first move had it, with that same key.
  await app.evaluate(() => {
    const fake = (globalThis as unknown as { bottoFake: { updateSpace(id: string, fields: { pinOrder: string }): void } }).bottoFake;
    fake.updateSpace("thread-lisbon", { pinOrder: (globalThis as unknown as { firstKey: string }).firstKey });
  });
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned.");
});

test("never says a move put back by another device before its reply came, when a later move takes its key again", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  // The first move shows at once, but its reply waits; Lisbon trip's key before it is kept.
  await withFake(app, async (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void>; lisbonKey?: string };
    gate.lisbonKey = (await fake.snapshot()).spaces.find((space) => space.id === "thread-lisbon")?.pinOrder ?? "";
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await gate.held;
      return writes;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  // Another device puts Lisbon trip back, then the reply comes.
  await app.evaluate(() => {
    const gate = globalThis as unknown as { bottoFake: { updateSpace(id: string, fields: { pinOrder: string }): void }; lisbonKey: string };
    gate.bottoFake.updateSpace("thread-lisbon", { pinOrder: gate.lisbonKey });
  });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("");
  // The same move again writes the same key: only it is said.
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned.");
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned.");
});

test("offers the rail's end as soon as a Home card is picked up", async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  const card = page.locator('.spaces__card[data-space-id="thread-taxes"] .b-tile__open');
  await card.hover();
  const from = (await card.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 12, from.y + from.height / 2, { steps: 3 });
  const end = page.locator(".b-sidebar__drop-end");
  await expect(end).toHaveCount(1);
  // Straight to the slot below the last pin, never over a pin.
  const slot = (await end.boundingBox())!;
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 6 });
  await page.mouse.move(slot.x + slot.width / 2 + 1, slot.y + slot.height / 2, { steps: 1 });
  await expect(end).toHaveClass(/is-drop-target/u);
  await page.mouse.up();
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u]);
  await expect(end).toHaveCount(0);
  expect((await pinnedIds(app)).filter((id) => id !== "thread-main")).toEqual(["thread-lisbon", "thread-taxes"]);
});

test("never says a move whose Space was unpinned elsewhere before its reply came", { tag: "@macos" }, async ({ app, page }) => {
  // Lisbon trip has a key; Garden plan is a pin without one, after it.
  await withFake(app, (fake) => {
    const shown = fake as unknown as { updateSpace(id: string, fields: { isPinned?: boolean; pinOrder?: string }): void };
    shown.updateSpace("thread-lisbon", { pinOrder: "rj" });
    shown.updateSpace("thread-garden", { isPinned: true });
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u]);
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await gate.held;
      return writes;
    };
  });
  // To the end: only Garden plan is keyed, before Lisbon trip's own key.
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u]);
  await withFake(app, (fake) => fake.setSpacePinned("thread-lisbon", false));
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("");
});

test("says a move asked while an earlier one of the same Space was still on its way", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true, { before: "thread-lisbon" });
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  // The service takes moves in turn, each a moment after the one before is done, so the window shows each
  // change on its own; none starts until let through.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    let turn: Promise<unknown> = Promise.resolve();
    fake.movePinnedSpace = (spaceId: string, options: { readonly before?: string }) => {
      const mine = turn.then(async () => {
        await gate.held;
        await new Promise((resolve) => setTimeout(resolve, 250));
        return move(spaceId, options);
      });
      turn = mine.catch(() => undefined);
      return mine;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 2 of 4 pinned.");
});

test("pins nothing when a pin being dragged is unpinned elsewhere before the drop", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", true));
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u]);
  const from = (await row(page, "Tax documents").boundingBox())!;
  const to = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 8, { steps: 8 });
  await expect(page.locator(".b-sidebar__pins .is-drop-target")).toHaveCount(1);
  await withFake(app, (fake) => fake.setSpacePinned("thread-taxes", false));
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u]);
  await page.mouse.move(to.x + 61, to.y + 8, { steps: 2 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u]);
  expect(await pinnedIds(app)).not.toContain("thread-taxes");
});

test("says the last of four moves of one Space asked while earlier ones were on their way", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true, { before: "thread-lisbon" });
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    let turn: Promise<unknown> = Promise.resolve();
    fake.movePinnedSpace = (spaceId: string, options: { readonly before?: string }) => {
      const mine = turn.then(async () => {
        await gate.held;
        await new Promise((resolve) => setTimeout(resolve, 250));
        return move(spaceId, options);
      });
      turn = mine.catch(() => undefined);
      return mine;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  // Once the first shows, Lisbon trip at the end, one more: up, before Garden plan.
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Garden plan/u, /Lisbon trip/u]);
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u], { timeout: 8_000 });
  await page.waitForTimeout(1_200);
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned.");
});

test("pins the first Space dragged into the rail when no pin shows, as while the Main Space is missing", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Lisbon trip unpinned, and the Main Space missing: the rail has no pins.
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-lisbon", false);
    fake.reserveMainSpace();
  });
  await expect(sidebar(page).getByRole("list", { name: "Pinned" })).toHaveCount(0);
  const card = page.locator('.spaces__card[data-space-id="thread-taxes"] .b-tile__open');
  await card.hover();
  const from = (await card.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 12, from.y + from.height / 2, { steps: 3 });
  const end = page.locator(".b-sidebar__drop-end");
  await expect(end).toHaveCount(1);
  const slot = (await end.boundingBox())!;
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 6 });
  await page.mouse.move(slot.x + slot.width / 2 + 1, slot.y + slot.height / 2, { steps: 1 });
  await expect(end).toHaveClass(/is-drop-target/u);
  await page.mouse.up();
  await expect(sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u })).toHaveText([/Tax documents/u]);
});

test("ends a drag from Home when its Space is archived elsewhere mid-drag", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const card = page.locator('.spaces__card[data-space-id="thread-taxes"] .b-tile__open');
  await card.hover();
  const from = (await card.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 12, from.y + from.height / 2, { steps: 3 });
  const end = page.locator(".b-sidebar__drop-end");
  await expect(end).toHaveCount(1);
  await withFake(app, (fake) => fake.setSpaceArchived("thread-taxes", true));
  await expect(end).toHaveCount(0);
  await page.mouse.up();
  await expect(end).toHaveCount(0);
});

test("never says a move whose Space another device moved before its reply came, though its other keys show", { tag: "@macos" }, async ({ app, page }) => {
  // Lisbon trip has a key; Garden plan is a pin without one, after it.
  await withFake(app, (fake) => {
    const shown = fake as unknown as { updateSpace(id: string, fields: { isPinned?: boolean; pinOrder?: string }): void };
    shown.updateSpace("thread-lisbon", { pinOrder: "rj" });
    shown.updateSpace("thread-garden", { isPinned: true });
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u]);
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await gate.held;
      return writes;
    };
  });
  // To the end: only Garden plan is keyed, before Lisbon trip's own key.
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u]);
  // Another device moves Lisbon trip back to the top; Garden plan keeps the key the move wrote.
  await withFake(app, (fake) => (fake as unknown as { updateSpace(id: string, fields: { pinOrder: string }): void }).updateSpace("thread-lisbon", { pinOrder: "a" }));
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await page.waitForTimeout(300);
  await expect(moveStatus(page)).toHaveText("");
});

test("says moves whose replies come together, every one", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  // Each move is made at once, but its reply waits.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMoves?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseMoves = resolve));
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await gate.held;
      return writes;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await row(page, "Garden plan, needs you, unread").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Garden plan/u, /Lisbon trip/u]);
  await app.evaluate(() => (globalThis as unknown as { releaseMoves: () => void }).releaseMoves());
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned. Garden plan moved to place 3 of 4 pinned.");
});

test("says every move asked while another waits, though the window shows the first before the second answers", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  // Each move is made at once, but its reply waits until it's let go, one at a time.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMove?: Array<() => void> };
    gate.releaseMove = [];
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await new Promise<void>((resolve) => gate.releaseMove!.push(resolve));
      return writes;
    };
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await row(page, "Garden plan, needs you, unread").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Garden plan/u, /Lisbon trip/u]);
  const release = () => app.evaluate(() => (globalThis as unknown as { releaseMove: Array<() => void> }).releaseMove.shift()!());
  await release();
  // The first is said, and shown, while the second still waits.
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned.");
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await release();
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned. Garden plan moved to place 3 of 4 pinned.");
  // Once nothing waits, the next move is said on its own.
  await withFake(app, (fake) => {
    (globalThis as unknown as { releaseMove: Array<() => void> }).releaseMove = [];
    delete (fake as { movePinnedSpace?: unknown }).movePinnedSpace;
  });
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Tax documents/u, /Lisbon trip/u, /Garden plan/u]);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned.");
});

test("says each Space of an announcement at the place it shows now, not where an earlier reply left it", { tag: "@macos" }, async ({ app, page }) => {
  await withFake(app, async (fake) => {
    await fake.setSpacePinned("thread-taxes", true);
    await fake.setSpacePinned("thread-garden", true);
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Tax documents/u, /Garden plan/u]);
  // Each move is made at once, but its reply waits until its Space's is let go.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseOf?: Map<string, () => void> };
    gate.releaseOf = new Map();
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await new Promise<void>((resolve) => gate.releaseOf!.set(spaceId, resolve));
      return writes;
    };
  });
  const release = (id: string) =>
    app.evaluate((_electron, spaceId) => (globalThis as unknown as { releaseOf: Map<string, () => void> }).releaseOf.get(spaceId)!(), id);
  await row(page, "Garden plan, needs you, unread").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u, /Tax documents/u]);
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u, /Tax documents/u]);
  await release("thread-lisbon");
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned.");
  // While Garden plan's reply still waits, Tax documents moves above Lisbon trip.
  await row(page, "Tax documents").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowUp");
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Tax documents/u, /Lisbon trip/u]);
  await release("thread-garden");
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 4 of 4 pinned. Garden plan moved to place 2 of 4 pinned.");
  await release("thread-taxes");
  await expect(moveStatus(page)).toHaveText(
    "Lisbon trip moved to place 4 of 4 pinned. Garden plan moved to place 2 of 4 pinned. Tax documents moved to place 3 of 4 pinned.",
  );
});

test("keeps saying a move that left its Space's key alone when a later pin lands after it", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Lisbon trip has a key; Garden plan is a pin without one, after it.
  await withFake(app, (fake) => {
    const shown = fake as unknown as { updateSpace(id: string, fields: { isPinned?: boolean; pinOrder?: string }): void };
    shown.updateSpace("thread-lisbon", { pinOrder: "rj" });
    shown.updateSpace("thread-garden", { isPinned: true });
  });
  await showSidebar(page);
  const pinned = sidebar(page).getByRole("list", { name: "Pinned" }).getByRole("button", { name: /^(?!More for )/u });
  await expect(pinned).toHaveText([/Pip/u, /Lisbon trip/u, /Garden plan/u]);
  // A move is made at once and its reply waits; a pin waits before it's made. Each is let go by hand.
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseMove?: () => void; releasePin?: () => void };
    const move = fake.movePinnedSpace.bind(fake);
    fake.movePinnedSpace = async (spaceId: string, options: { readonly before?: string }) => {
      const writes = await move(spaceId, options);
      await new Promise<void>((resolve) => (gate.releaseMove = resolve));
      return writes;
    };
    const pin = fake.setSpacePinned.bind(fake);
    fake.setSpacePinned = async (spaceId: string, pinned: boolean, options?: { readonly before?: string }) => {
      await new Promise<void>((resolve) => (gate.releasePin = resolve));
      return pin(spaceId, pinned, options);
    };
  });
  // To the end: only Garden plan is keyed, before Lisbon trip's own key.
  await row(page, "Lisbon trip").focus();
  await page.keyboard.press("ControlOrMeta+Alt+ArrowDown");
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u]);
  // Tax documents is dragged in after it, at the end.
  const card = page.locator('.spaces__card[data-space-id="thread-taxes"] .b-tile__open');
  await card.hover();
  const last = (await row(page, "Lisbon trip").boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
  const end = page.locator(".b-sidebar__drop-end");
  const slot = (await end.boundingBox())!;
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 4 });
  await page.mouse.move(slot.x + slot.width / 2 + 2, slot.y + slot.height / 2, { steps: 2 });
  await expect(end).toHaveClass(/is-drop-target/u);
  await page.mouse.up();
  await expect.poll(() => app.evaluate(() => typeof (globalThis as unknown as { releasePin?: unknown }).releasePin)).toBe("function");
  await app.evaluate(() => (globalThis as unknown as { releaseMove: () => void }).releaseMove());
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 3 pinned.");
  await app.evaluate(() => (globalThis as unknown as { releasePin: () => void }).releasePin());
  await expect(pinned).toHaveText([/Pip/u, /Garden plan/u, /Lisbon trip/u, /Tax documents/u]);
  await expect(moveStatus(page)).toHaveText("Lisbon trip moved to place 3 of 4 pinned. Tax documents pinned at place 4 of 4.");
});

test("keeps the sidebar's controls in reach in the narrowest window", { tag: "@reduce-motion-on-linux" }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 720, height: 560 });
  await showSidebar(page);
  const surface = (await aside(page).boundingBox())!;
  for (const control of [
    page.getByRole("button", { name: "New Space" }),
    find(page),
    sidebar(page).getByRole("button", { name: "Create a space" }),
  ]) {
    const box = (await control.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(surface.x + surface.width);
  }
  await shoot(page, testInfo.outputPath("shell-narrow.png"));
});

test("fits Home to the room the open sidebar leaves in a narrow window", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 560 });
  const home = page.getByRole("main", { name: "Home" });
  await expect(home).toBeVisible();
  const columns = () => home.locator(".home__band").evaluate((band) => getComputedStyle(band).gridTemplateColumns.split(" ").length);
  await showSidebar(page);
  await expect.poll(columns).toBe(1);
  // Nothing on Home draws over anything else.
  const boxes = await home.locator(".home__band > *").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON() as DOMRect));
  for (const [index, box] of boxes.entries()) {
    for (const other of boxes.slice(index + 1)) {
      const overlaps = box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
      expect(overlaps).toBe(false);
    }
  }
});

test("keeps a Space's face clear of the offline banner, however many lines it takes", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await row(page, "Lisbon trip").click();
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The engine stopped." }));
  const banner = page.getByRole("status").filter({ hasText: "Lost connection to Pip." });
  await expect(banner).toBeVisible();
  const clear = async () => {
    const face = (await page.locator(".b-space-header .b-face").boundingBox())!;
    const covering = (await banner.boundingBox())!;
    expect(covering.y + covering.height).toBeLessThanOrEqual(face.y + 1);
  };
  await clear();
  await shoot(page, testInfo.outputPath("shell-space-offline.png"));
  await page.setViewportSize({ width: 720, height: 560 });
  await clear();
  // A failed reconnect adds a line saying why.
  await page.setViewportSize({ width: 1100, height: 760 });
  await withFake(app, (fake) => fake.failNext("connect", { code: "disconnected", message: "The engine refused the pairing." }));
  await banner.getByRole("button", { name: "Reconnect" }).click();
  await expect(banner).toContainText("The engine refused the pairing.");
  await clear();
  await shoot(page, testInfo.outputPath("shell-space-offline-problem.png"));
});

test("gives a Space's content the full reading column", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await showSidebar(page);
  for (const name of ["Lisbon trip", "Tax documents"]) {
    await row(page, name).click();
    const room = page.getByRole("main", { name }).locator(".room__column");
    await expect(room).toBeVisible();
    const column = await room.evaluate((element) => Number.parseFloat(getComputedStyle(element).maxWidth));
    expect((await room.boundingBox())!.width).toBeCloseTo(column, 0);
  }
});

test("starts a Space from the sidebar's search", { tag: "@macos" }, async ({ page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+K");
  await find(page).fill("Bike repair");
  await expect(page.getByRole("listbox", { name: "Spaces and files" }).getByRole("option", { selected: true })).toContainText(
    "Start “Bike repair”",
  );
  await find(page).press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Bike repair" })).toBeVisible();
  await showSidebar(page);
  await expect(row(page, "Bike repair")).toHaveAttribute("aria-current", "page");
});

test("keeps the sidebar's search, and the place, under a window-wide problem", { tag: "@macos" }, async ({ app, page }) => {
  // Home, then Lisbon trip, so back and forward have somewhere to go.
  await row(page, "Lisbon trip").click();
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await showSidebar(page);
  await find(page).fill("tax");
  await withFake(app, (fake) => fake.setEngine("failed", "Another app is using port 3774."));
  const problem = page.getByRole("alert");
  await expect(problem.getByRole("heading", { level: 1, name: "Pip couldn’t start" })).toBeVisible();
  // The window is named for no place while the problem covers it.
  await expect(page).toHaveTitle("Botto");
  // The sidebar stays, out of sight, keeping what was typed; shortcuts stay quiet behind the problem.
  await expect(page.locator(".b-sidebar")).toBeHidden();
  for (const key of ["ControlOrMeta+2", "Control+Tab", "ControlOrMeta+Shift+H", "ControlOrMeta+BracketLeft", "ControlOrMeta+BracketRight", sidebarShortcut, "ControlOrMeta+K"]) {
    await page.keyboard.press(key);
  }
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  await expect(page).toHaveTitle("Lisbon trip – Botto");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(find(page)).toHaveValue("tax");
});

test("creates a Space from the sidebar and opens it", { tag: "@reduce-motion-on-linux" }, async ({ page }) => {
  await showSidebar(page);
  await sidebar(page).getByRole("button", { name: "Create a space" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New space" })).toBeVisible();
  // Until Spaces carry a creation date (W9), a new one sits where the service lists it.
  const created = sidebar(page).getByRole("list", { name: "Spaces" }).getByRole("button", { name: "New space", exact: true });
  await expect(created).toHaveAttribute("aria-current", "page");
});

test("selects the open Space in the service and follows its live changes", async ({ app, page }) => {
  await row(page, "Lisbon trip").click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  expect(await withFake(app, (fake) => fake.snapshot().then((value) => value.selectedSpaceId))).toBe("thread-lisbon");

  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "Porto has great tiles too."));
  await expect(room.getByRole("list", { name: "Messages" }).locator(":scope > li").last()).toHaveText("Porto has great tiles too.");

  await withFake(app, async (fake) => {
    // The inspector can interrupt the host while it publishes the reply's read receipt.
    await new Promise<void>((resolve) => setImmediate(resolve));
    await fake.renameSpace("thread-lisbon", "Porto trip");
  });
  await expect(page.getByRole("heading", { level: 1, name: "Porto trip" })).toBeVisible();
  await expect(page).toHaveTitle("Porto trip – Botto");
});

test("speaks a lost connection over the content and reconnects", async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected", reason: "The engine stopped." }));
  const banner = page.getByRole("status").filter({ hasText: "Lost connection to Pip. Your draft is safe." });
  await expect(banner).toBeVisible();
  // The Spaces stay readable while offline.
  await expect(row(page, "Lisbon trip")).toBeVisible();
  await shoot(page, testInfo.outputPath("shell-offline.png"));
  await banner.getByRole("button", { name: "Reconnect" }).click();
  await expect(banner).toBeHidden();
});

test("offers Start when the engine stops under content, and keeps the screen mounted", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await row(page, "Lisbon trip").click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await withFake(app, (fake) => fake.setEngine("stopped"));
  const banner = page.getByRole("status").filter({ hasText: "Pip isn’t running. Your draft is safe." });
  await expect(banner).toBeVisible();
  await expect(page.getByRole("main", { name: "Lisbon trip" }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await shoot(page, testInfo.outputPath("shell-engine-stopped.png"));
  await banner.getByRole("button", { name: "Start" }).click();
  await expect(banner).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon trip" })).toBeVisible();
});

test("says why a reconnect failed", async ({ app, page }) => {
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await withFake(app, (fake) =>
    fake.failNext("connect", { code: "disconnected", message: "The engine refused the pairing." }),
  );
  const banner = page.getByRole("status").filter({ hasText: "Lost connection to Pip." });
  await banner.getByRole("button", { name: "Reconnect" }).click();
  await expect(banner).toContainText("The engine refused the pairing.");
});

test("says a Space didn't open, and opens it on Try again", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await showSidebar(page);
  await row(page, "Garden plan, needs you, unread").click();
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "Garden plan didn’t open" })).toBeVisible();
  await expect(alert).toContainText("The engine didn’t answer.");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("keeps an uncached Space's open error visible after disconnecting", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await page.getByRole("button", { name: "Garden plan, unread" }).click();
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "Garden plan didn’t open" })).toBeVisible();

  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await expect(alert).toContainText("The engine didn’t answer.");
  await expect(alert.getByRole("button", { name: "Try again" })).toBeDisabled();

  await reconnect.click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("keeps a conversation and its draft when a reopen fails offline", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  const messages = room.getByRole("list", { name: "Messages" });
  const draft = room.getByRole("textbox", { name: "Message Pip" });
  await expect(messages).toContainText("Plan three days in Lisbon.");
  await draft.fill("Keep this draft.");

  await withFake(app, (fake) => fake.selectSpace(null));
  const pending = await holdOpen(app);
  await room.getByRole("button", { name: "Open again" }).click();
  await pending.evaluate((open) => open.opened);
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await pending.evaluate(async (open) => {
    open.release();
    await open.finished;
  });
  await shoot(page, testInfo.outputPath("open-interrupted-offline.png"));

  await expect(messages).toContainText("Plan three days in Lisbon.");
  await expect(draft).toHaveValue("Keep this draft.");
  await reconnect.click();
  await expect(reconnect).toBeHidden();
  await expect(draft).toHaveValue("Keep this draft.");
});

for (const interruption of ["leaving", "disconnecting"] as const) {
  test(`can open the same Space after ${interruption} while the first open is pending`, { tag: "@macos" }, async ({ app, page }) => {
    const card = page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Lisbon trip", exact: true });
    const room = page.getByRole("main", { name: "Lisbon trip" });
    const pending = await holdOpen(app);
    await card.click();
    await pending.evaluate((open) => open.opened);

    if (interruption === "leaving") {
      await page.keyboard.press("ControlOrMeta+Shift+H");
      await card.click();
    } else {
      await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
      await page.getByRole("button", { name: "Reconnect" }).click();
    }

    const messages = room.getByRole("list", { name: "Messages" });
    await expect(messages).toContainText("Plan three days in Lisbon.");
    await pending.evaluate(async (open) => {
      open.release();
      await open.finished;
    });
    await withFake(app, (fake) => fake.selectSpace(null));
    await expect(room.getByRole("button", { name: "Open again" })).toBeVisible();
  });
}

test("forgets a failed open after the Space opens another way", async ({ app, page }) => {
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "The engine didn’t answer." }));
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Lisbon trip", exact: true }).click();
  const room = page.getByRole("main", { name: "Lisbon trip" });
  await expect(room.getByRole("heading", { name: "Lisbon trip didn’t open" })).toBeVisible();

  await withFake(app, (fake) => fake.selectSpace("thread-lisbon"));
  const messages = room.getByRole("list", { name: "Messages" });
  await expect(messages).toContainText("Plan three days in Lisbon.");
  await withFake(app, (fake) => fake.selectSpace(null));
  await expect(room.getByRole("button", { name: "Open again" })).toBeVisible();
  await expect(messages).toContainText("Plan three days in Lisbon.");
});

test("selects a Space again on every visit, so the service marks it seen", { tag: "@macos" }, async ({ app, page }) => {
  await showSidebar(page);
  await row(page, "Lisbon trip").click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+Shift+H");
  // The next selection fails; if the revisit didn't select, opening Garden plan would.
  await withFake(app, (fake) => fake.failNext("selectSpace", { code: "failed", message: "Refused." }));
  await row(page, "Lisbon trip").click();
  await expect(page.getByRole("main", { name: "Lisbon trip", exact: true }).getByRole("list", { name: "Messages" }).locator(":scope > li")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await row(page, "Garden plan, needs you, unread").click();
  await expect(page.getByRole("main", { name: "Garden plan" }).getByRole("list", { name: "Messages" })).toBeVisible();
});

test("takes the window when the engine fails, and starts it again", async ({ app, page }, testInfo) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await withFake(app, (fake) => fake.setEngine("failed", "Another app is using port 3774."));
  const problem = page.getByRole("alert");
  await expect(problem.getByRole("heading", { level: 1, name: "Pip couldn’t start" })).toBeVisible();
  await expect(problem).toContainText("Another app is using port 3774.");
  await problem.getByRole("button", { name: "Show details" }).click();
  await expect(problem.getByLabel("Server log")).toContainText("T3 Code server is ready.");
  await shoot(page, testInfo.outputPath("shell-engine-failed.png"));
  await problem.getByRole("button", { name: "Try again" }).click();
  // The screen under the problem comes back with keyboard focus.
  await expect(page.getByRole("main", { name: "Home" })).toBeFocused();
});

test("says a Space is gone, and goes Home", async ({ page }) => {
  await page.evaluate(() => (window.location.hash = "/space/thread-nowhere"));
  await expect(page.getByRole("heading", { name: "This Space isn’t here" })).toBeVisible();
  await page.getByRole("button", { name: "Go Home" }).click();
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
});

test("sends an unknown place Home", async ({ page }) => {
  await page.evaluate(() => (window.location.hash = "/nowhere"));
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe("#/");
});

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("opens on first run, before any place", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Meet your new bot" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toHaveCount(0);
  });
});

test("opens the bot's own menu from the rail's Main Space, its More button and the context-menu key", { tag: "@macos" }, async ({ page }, testInfo) => {
  const pair = page.getByRole("main", { name: "Pair a phone" });
  const menu = page.getByRole("menu", { name: "More for Pip" });
  const more = page.getByRole("button", { name: "More for Pip" });
  // A right-click on the Main Space's face in the rail opens the sidebar for the menu, on its first item.
  await row(page, "Pip, Main Space").click({ button: "right" });
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("menuitem")).toHaveText(["Pip’s page", "Pair a Phone…", "Settings…"]);
  await expect(menu.getByRole("menuitem", { name: "Pip’s page" })).toBeFocused();
  await shoot(page, testInfo.outputPath("shell-bot-menu.png"));
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  // Opened for the menu, the sidebar closes again once a place is picked.
  await more.click();
  await menu.getByRole("menuitem", { name: "Pair a Phone…" }).click();
  await expect(pair).toBeVisible();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");

  // The context-menu key on the rail's Main Space.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeFocused();
  await row(page, "Pip, Main Space").focus();
  await page.keyboard.press("ContextMenu");
  await expect(menu.getByRole("menuitem", { name: "Pip’s page" })).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Settings" })).toBeFocused();

  // ⇧F10 on the Main Space in the open sidebar.
  await showSidebar(page);
  await row(page, "Pip, Main Space").focus();
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Pip’s page" })).toBeFocused();
});

test("offers to pair another phone once one is paired", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const menu = page.getByRole("menu", { name: "More for Pip" });
  await row(page, "Pip, Main Space").click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Pair a Phone…" }).click();
  await expect(page.getByRole("main", { name: "Pair a phone" }).getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
  await row(page, "Pip, Main Space").click({ button: "right" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Pip’s page", "Pair Another Phone…", "Settings…"]);
  // Over the screen saying the phone paired, Pair Another Phone… brings a fresh code, as the app menu does.
  await expect(page.getByRole("heading", { level: 1, name: "Pip is on your phone now" })).toBeVisible();
  const pairings = () => withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "pairPhone").length);
  const before = await pairings();
  await menu.getByRole("menuitem", { name: "Pair Another Phone…" }).click();
  await expect(page.getByRole("main", { name: "Pair a phone" }).getByRole("img", { name: "Phone pairing code" })).toBeVisible();
  expect(await pairings()).toBe(before + 1);
  // The sidebar, opened for the menu, closes again.
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
});

test("pairs a phone from the app menu", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("pair-phone")?.click());
  await expect(page.getByRole("main", { name: "Pair a phone" })).toBeVisible();
  await expect(page).toHaveTitle("Pair a phone – Botto");
});

test("starts a Space, shows the bot's page and checks for updates from the app menu", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const choose = (id: string) => app.evaluate(({ Menu }, id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.click(), id);
  await choose("new-space");
  await expect(page.getByRole("heading", { level: 1, name: "New space" })).toBeVisible();
  await choose("bot-page");
  await expect(page.getByRole("main", { name: "Pip’s page" })).toBeVisible();
  // Settings opens and runs its own check: the answer shows where its button is.
  await choose("check-for-updates");
  const settings = page.getByRole("main", { name: "Settings" });
  await expect(settings).toBeVisible();
  await expect(settings.getByRole("status").filter({ hasText: "You’re up to date." })).toBeVisible();
});

test("keeps the place still under a sheet when an app-menu item is chosen", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  const choose = (id: string) => app.evaluate(({ Menu }, id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.click(), id);
  await choose("bot-page");
  const botPage = page.getByRole("main", { name: "Pip’s page" });
  await expect(botPage).toBeVisible();
  await page.getByRole("complementary", { name: "Pip’s name and look" }).getByRole("button", { name: "Change look" }).click();
  const sheet = page.getByRole("dialog", { name: "Pip’s look" });
  await expect(sheet).toBeVisible();
  for (const id of ["new-space", "settings", "check-for-updates"]) await choose(id);
  await page.waitForTimeout(200);
  await expect(sheet).toBeVisible();
  await expect(botPage).toBeVisible();
  // Pairing, which the menu bar item offers too, waits for the sheet to close.
  await choose("pair-phone");
  await page.waitForTimeout(200);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("main", { name: "Pair a phone" })).toBeVisible();
  // With the sheet closed, the menu works again.
  await choose("new-space");
  await expect(page.getByRole("heading", { level: 1, name: "New space" })).toBeVisible();
});

/**
 * Holds the reply to each Space being made, which the fake has already made, as a slow engine
 * would. `release` lets the reply through; `heard` waits for the window to have heard it.
 */
async function holdCreateReplies(
  app: ElectronApplication,
  page: Page,
): Promise<{ release: () => Promise<void>; heard: () => Promise<void> }> {
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseCreate?: () => void; held?: Promise<void> };
    gate.held = new Promise((resolve) => (gate.releaseCreate = resolve));
    const create = fake.createSpace.bind(fake);
    fake.createSpace = async (options?: { readonly title?: string }) => {
      const space = await create(options);
      await gate.held;
      return space;
    };
  });
  // The foot's compose, folded into the rail or not, is off while a Space is being made.
  const compose = page.locator(".b-sidebar__foot").getByRole("button", { name: "New Space", includeHidden: true });
  return {
    release: async () => {
      await expect.poll(() => withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "createSpace").length)).toBe(1);
      await app.evaluate(() => (globalThis as unknown as { releaseCreate: () => void }).releaseCreate());
    },
    heard: () => expect(compose).toBeEnabled(),
  };
}
const chooseFromAppMenu = (app: ElectronApplication, id: string) =>
  app.evaluate(({ Menu }, id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.click(), id);

/**
 * Holds the window's first snapshot after a reload. The returned function lets it through once the new
 * page has asked for it and finished loading, which is when the app menu's waiting commands reach it.
 */
async function holdSnapshot(app: ElectronApplication): Promise<() => Promise<void>> {
  await withFake(app, (fake) => {
    const gate = globalThis as unknown as { releaseSnapshot?: () => void; held?: Promise<void>; snapshotAsked?: boolean };
    gate.held = new Promise((resolve) => (gate.releaseSnapshot = resolve));
    gate.snapshotAsked = false;
    const snapshot = fake.snapshot.bind(fake);
    fake.snapshot = async () => {
      gate.snapshotAsked = true;
      await gate.held;
      return snapshot();
    };
  });
  return async () => {
    await expect.poll(() => app.evaluate(() => (globalThis as unknown as { snapshotAsked: boolean }).snapshotAsked)).toBe(true);
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"))
            ?.webContents.isLoading(),
        ),
      )
      .toBe(false);
    // The commands go out as loading finishes; a moment more and the page has them.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await app.evaluate(() => (globalThis as unknown as { releaseSnapshot: () => void }).releaseSnapshot());
  };
}
/** Reloads the window, then chooses app-menu items at once, before the new page's script runs. */
const reloadAndChoose = (app: ElectronApplication, ids: readonly string[]) =>
  app.evaluate(({ BrowserWindow, Menu }, ids) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"));
    window?.webContents.reload();
    for (const id of ids) Menu.getApplicationMenu()?.getMenuItemById(id)?.click();
  }, ids);
const spacesMade = (app: ElectronApplication) =>
  withFake(app, (fake) => fake.mutationLog().filter((entry) => entry.method === "createSpace").length);

test.describe("a Space being made leaves the window alone when something came first", () => {
  test("pairing opened meanwhile", { tag: "@macos" }, async ({ app, page }) => {
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    await chooseFromAppMenu(app, "pair-phone");
    const pair = page.getByRole("main", { name: "Pair a phone" });
    await expect(pair.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
    await release();
    await heard();
    await expect(pair).toBeVisible();
    // The new Space waits in the sidebar.
    await showSidebar(page);
    await expect(sidebar(page).getByRole("list", { name: "Spaces" }).getByRole("button", { name: "New space", exact: true })).toBeVisible();
  });

  test("a fresh code where pairing shows", { tag: "@macos" }, async ({ app, page }) => {
    await chooseFromAppMenu(app, "pair-phone");
    await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
    expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
    await expect(page.getByRole("heading", { level: 1, name: "Pip is on your phone now" })).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    await chooseFromAppMenu(app, "pair-phone");
    const code = page.getByRole("main", { name: "Pair a phone" }).getByRole("img", { name: "Phone pairing code" });
    await expect(code).toBeVisible();
    await release();
    await heard();
    await expect(code).toBeVisible();
  });

  test("Check for Updates where Settings shows", { tag: "@macos" }, async ({ app, page }) => {
    await chooseFromAppMenu(app, "settings");
    const settings = page.getByRole("main", { name: "Settings" });
    await expect(settings).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    await chooseFromAppMenu(app, "check-for-updates");
    await expect(settings.getByRole("status").filter({ hasText: "You’re up to date." })).toBeVisible();
    await release();
    await heard();
    await expect(settings).toBeVisible();
  });

  test("the pairing screen's own Pair another phone", { tag: "@macos" }, async ({ app, page }) => {
    await chooseFromAppMenu(app, "pair-phone");
    await expect(page.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
    expect(await withFake(app, (fake) => fake.phoneScans())).toBe(true);
    const pair = page.getByRole("main", { name: "Pair a phone" });
    await expect(pair.getByRole("heading", { level: 1, name: "Pip is on your phone now" })).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    await pair.getByRole("button", { name: "Pair another phone" }).click();
    const code = pair.getByRole("img", { name: "Phone pairing code" });
    await expect(code).toBeVisible();
    await release();
    await heard();
    await expect(code).toBeVisible();
  });

  test("a command after a New Space that waited for the window to open", { tag: "@macos" }, async ({ app, page }) => {
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    // The window's first snapshot waits, so both commands come while it's still opening.
    const release = await holdSnapshot(app);
    await reloadAndChoose(app, ["new-space", "settings"]);
    // Settings was heard: the address is there while the window still waits for its snapshot.
    await expect.poll(() => new URL(page.url()).hash).toBe("#/settings");
    await expect(page.getByRole("main", { name: "Settings" })).toBeHidden();
    await release();
    const settings = page.getByRole("main", { name: "Settings" });
    await expect(settings).toBeVisible();
    await page.waitForTimeout(500);
    // The New Space was dropped, not made.
    expect(await spacesMade(app)).toBe(0);
    await expect(settings).toBeVisible();
  });

  test("pairing after a New Space that waited for the window to open", { tag: "@macos" }, async ({ app, page }) => {
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    const release = await holdSnapshot(app);
    await reloadAndChoose(app, ["new-space", "pair-phone"]);
    await expect(page.getByRole("main", { name: "Pair a phone" })).toBeHidden();
    await release();
    const pair = page.getByRole("main", { name: "Pair a phone" });
    await expect(pair.getByRole("img", { name: "Phone pairing code" })).toBeVisible();
    await page.waitForTimeout(500);
    // Pairing, though it waited for the window too, came after: the New Space was dropped, not made.
    expect(await spacesMade(app)).toBe(0);
    await expect(pair).toBeVisible();
  });

  test("Back and Forward", { tag: "@macos" }, async ({ app, page }) => {
    await row(page, "Lisbon trip").click();
    const lisbon = page.getByRole("main", { name: "Lisbon trip" });
    await expect(lisbon).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    // Back and Forward as a swipe or the mouse's buttons make them, with no key pressed in the page.
    const travel = (way: "goBack" | "goForward") =>
      app.evaluate(({ BrowserWindow }, way) => {
        const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"));
        window?.webContents.navigationHistory[way]();
      }, way);
    await travel("goBack");
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    await travel("goForward");
    await expect(lisbon).toBeVisible();
    await release();
    await heard();
    await expect(lisbon).toBeVisible();
  });

  test("a sheet that's open when the Space is ready", { tag: "@macos" }, async ({ app, page }) => {
    await chooseFromAppMenu(app, "bot-page");
    const botPage = page.getByRole("main", { name: "Pip’s page" });
    await expect(botPage).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    // Opened without a key or a press in the page, so only the open sheet holds the window.
    await page.getByRole("complementary", { name: "Pip’s name and look" }).getByRole("button", { name: "Change look" }).dispatchEvent("click");
    const sheet = page.getByRole("dialog", { name: "Pip’s look" });
    await expect(sheet).toBeVisible();
    await release();
    await heard();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(botPage).toBeVisible();
  });

  test("a window-wide problem", { tag: "@macos" }, async ({ app, page }) => {
    await row(page, "Lisbon trip").click();
    await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
    const { release, heard } = await holdCreateReplies(app, page);
    await chooseFromAppMenu(app, "new-space");
    await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
    const problem = page.getByRole("alert");
    await expect(problem.getByRole("heading", { level: 1, name: "Pip couldn’t start" })).toBeVisible();
    await release();
    await heard();
    await expect(problem).toBeVisible();
    await problem.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("main", { name: "Lisbon trip" })).toBeVisible();
  });
});

test("hears an app-menu command chosen as the window finishes loading, before it stops", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Chromium says the page finished loading a moment before it stops loading: Settings is chosen in between.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"))!;
    window.webContents.once("did-finish-load", () => Menu.getApplicationMenu()?.getMenuItemById("settings")?.click());
    window.webContents.reload();
  });
  await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
});

test("hears an app-menu command sent while the window is still loading", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Reload, then choose the item at once, before the new page's script runs.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"));
    window?.webContents.reload();
    Menu.getApplicationMenu()?.getMenuItemById("pair-phone")?.click();
  });
  await expect(page.getByRole("main", { name: "Pair a phone" })).toBeVisible();
  // New Space waits for the window to open, then makes the Space.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"));
    window?.webContents.reload();
    Menu.getApplicationMenu()?.getMenuItemById("new-space")?.click();
  });
  await expect(page.getByRole("heading", { level: 1, name: "New space" })).toBeVisible();
});
