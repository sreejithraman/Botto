// Settings on the fake, by keyboard alone: the app menu's Settings… opens it,
// and Tab reaches every control. The engine and the t3 it runs, updates, phone
// notifications, the phone connection's tunnel, and about.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, shellCalls, stubShell, test, withFake } from "./fixtures.ts";

/** A light and a dark picture of one part of the window. */
async function shootBoth(page: Page, part: Locator, testInfo: TestInfo, name: string): Promise<void> {
  await part.scrollIntoViewIfNeeded();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await part.screenshot({ path: testInfo.outputPath(`${name}-${scheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Chooses the app menu's Settings… (⌘,), as macOS does for the shortcut. */
async function chooseSettingsMenuItem(app: ElectronApplication) {
  await app.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById("settings");
    if (!item) throw new Error("The app menu has no Settings item.");
    item.click();
  });
}

async function openSettings(app: ElectronApplication, page: Page) {
  await page.setViewportSize({ width: 1180, height: 900 });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await chooseSettingsMenuItem(app);
  await expect(page).toHaveTitle("Settings – Botto");
  const main = page.getByRole("main", { name: "Settings" });
  await expect(main.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  return main;
}

/** Presses Tab until `target` has focus, so it's reachable by keyboard. */
async function tabTo(page: Page, target: Locator, options: { readonly backwards?: boolean } = {}) {
  for (let presses = 0; presses < 80; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(options.backwards ? "Shift+Tab" : "Tab");
  }
  throw new Error("Tab never reached the control.");
}

const group = (page: Page, name: string) => page.getByRole("region", { name });

test("opens from the app menu's Settings…, with ⌘, as its shortcut", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const accelerator = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("settings")?.accelerator);
  expect(accelerator).toBe(process.platform === "darwin" ? "Command+," : "Control+,");
  const main = await openSettings(app, page);
  await expect(main.getByRole("region")).toHaveText([/^Engine/u, /^Updates/u, /^Phone notifications/u, /^Phone connection/u, /^About Botto/u]);

  // Each section, in light and dark.
  const shots = [
    ["Engine", "engine"],
    ["Updates", "updates"],
    ["Phone notifications", "notifications"],
    ["Phone connection", "connection"],
    ["About Botto", "about"],
  ] as const;
  await expect(group(page, "Phone notifications").getByText("Ready", { exact: true })).toBeVisible();
  for (const [name, file] of shots) await shootBoth(page, group(page, name), testInfo, `settings-${file}`);
  await page.getByRole("heading", { level: 1, name: "Settings" }).scrollIntoViewIfNeeded();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("settings-window-dark.png") });
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: testInfo.outputPath("settings-window-light.png") });

  // The window remembers the place: Home and back.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+[");
  await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
});

test("hears Settings… chosen while the window is still loading", { tag: "@macos" }, async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  // Reload, then choose the item at once, before the new page's script runs. W26's shell test
  // "hears an app-menu command sent while the window is still loading" pins the sender itself.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-app:"));
    window?.webContents.reload();
    Menu.getApplicationMenu()?.getMenuItemById("settings")?.click();
  });
  await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
});

test("chooses a custom t3, restarts into it, then resets to the one Botto comes with", async ({ app, page }, testInfo) => {
  const main = await openSettings(app, page);
  const engine = group(page, "Engine");
  await expect(engine).toContainText("The one Botto comes with · T3 Code 0.0.27");
  const choose = engine.getByRole("button", { name: "Choose…" });

  // The system's file chooser, answered as the person would.
  const chooser = (answer: string | null) =>
    app.evaluate(({ dialog }, path) => {
      const shown = globalThis as { choosersShown?: number };
      dialog.showOpenDialog = (async () => {
        shown.choosersShown = (shown.choosersShown ?? 0) + 1;
        return { canceled: path === null, filePaths: path === null ? [] : [path] };
      }) as typeof dialog.showOpenDialog;
    }, answer);
  const choosersShown = () => app.evaluate(() => (globalThis as { choosersShown?: number }).choosersShown ?? 0);

  // Cancelling changes nothing.
  await chooser(null);
  await tabTo(page, choose);
  await page.keyboard.press("Enter");
  await expect.poll(choosersShown).toBe(1);
  await expect(choose).toBeEnabled();
  await expect(engine).toContainText("None. Botto runs the engine it comes with");
  await expect(choose).toBeFocused();

  // A file that isn't an executable is refused, with the fix.
  await chooser("/Users/me/Documents/notes.txt");
  await page.keyboard.press("Enter");
  await expect(engine.getByRole("alert")).toHaveText("The t3 path in Botto Settings must point to an executable file.");
  await expect(choose).toBeFocused();

  // An executable is saved; it runs from the next restart, which becomes the main action.
  await chooser("/opt/homebrew/bin/t3");
  await page.keyboard.press("Enter");
  await expect(engine.getByRole("code").filter({ hasText: /t3$/u })).toHaveText("/opt/homebrew/bin/t3");
  await expect(engine).toContainText("Restart the engine to use it.");
  const restart = engine.getByRole("button", { name: "Restart" });
  await expect(restart).toHaveClass(/b-button--primary/u);
  await shootBoth(page, engine, testInfo, "settings-engine-custom-pending");
  await tabTo(page, restart, { backwards: true });
  await page.keyboard.press("Enter");
  await expect(engine).toContainText("Your custom t3/opt/homebrew/bin/t3");
  await expect(restart).toBeFocused();
  await expect(engine).not.toContainText("Restart the engine to use it.");
  await expect(restart).not.toHaveClass(/b-button--primary/u);
  await shootBoth(page, engine, testInfo, "settings-engine-custom");

  // Reset goes back to the engine Botto comes with, again from the next restart.
  const reset = engine.getByRole("button", { name: "Reset" });
  await tabTo(page, reset);
  await page.keyboard.press("Enter");
  await expect(engine).toContainText("None. Botto runs the engine it comes with");
  await expect(engine).toContainText("Restart the engine to use it.");
  await expect(choose).toBeFocused();
  await tabTo(page, restart, { backwards: true });
  await page.keyboard.press("Enter");
  await expect(engine).toContainText("The one Botto comes with");
  const calls = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "setEngineExecutable" || call.method === "restartEngine"));
  expect(calls.map((call) => [call.method, ...call.args])).toEqual([
    ["setEngineExecutable", "/Users/me/Documents/notes.txt"],
    ["setEngineExecutable", "/opt/homebrew/bin/t3"],
    ["restartEngine"],
    ["setEngineExecutable", ""],
    ["restartEngine"],
  ]);
  void main;
});

test("shows the engine log, live, and copies it", async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const show = group(page, "Engine").getByRole("button", { name: "Show Log" });
  await tabTo(page, show);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Engine log" });
  const log = sheet.getByLabel("Engine log", { exact: true });
  await expect(log).toContainText("T3 engine: bundled v0.0.27");
  await withFake(app, (fake) => fake.appendEngineLog("Listening on 0.0.0.0:3774"));
  await expect(log).toContainText("Listening on 0.0.0.0:3774");
  await tabTo(page, sheet.getByRole("button", { name: "Copy Log" }));
  await page.keyboard.press("Enter");
  await expect(sheet.getByRole("status")).toHaveText("Log copied");
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain("Listening on 0.0.0.0:3774");
  await shootBoth(page, sheet, testInfo, "settings-engine-log");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(show).toBeFocused();
});

test("stays open while the engine can't start, where its fix is", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const engine = group(page, "Engine");
  await withFake(app, (fake) => fake.setEngine("failed", "The t3 path in Botto Settings must point to an executable file."));
  await expect(engine).toContainText("Couldn’t start");
  // Settings names the problem and its fix; no banner offers a reconnect that can't help.
  await expect(page.getByText(/^Lost connection to /u)).toBeHidden();
  await expect(page.getByRole("button", { name: "Reconnect" })).toBeHidden();
  await expect(engine).toContainText("The t3 path in Botto Settings must point to an executable file.");
  const start = engine.getByRole("button", { name: "Start" });
  await expect(start).toHaveClass(/b-button--primary/u);
  await shootBoth(page, engine, testInfo, "settings-engine-failed");

  // Every other place still shows the problem over everything: only Settings stands alone.
  const spaceId = await withFake(app, async (fake) => (await fake.snapshot()).spaces[0]!.id);
  for (const [path, name] of [["/", "Home"], [`/space/${spaceId}`, "a Space"], ["/pair", "Pair a phone"]] as const) {
    await page.evaluate((hash) => (window.location.hash = hash), path);
    await expect(page.getByRole("alert").filter({ hasText: "couldn’t start" }), name).toBeVisible();
    await expect(page.getByRole("main", { name: "Settings" })).toBeHidden();
  }
  // The app menu still reaches Settings.
  await chooseSettingsMenuItem(app);
  await expect(page.getByRole("main", { name: "Settings" })).toBeVisible();
  await tabTo(page, start);
  await page.keyboard.press("Enter");
  await expect(engine).toContainText("Running");
});

test("names the engine in use after stopping one an earlier run left behind", async ({ app, page }) => {
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await withFake(app, (fake) => fake.holdEnginePort({ kind: "leftoverEngine" }));
  const stop = page.getByRole("button", { name: "Stop it and start again" });
  await tabTo(page, stop);
  await page.keyboard.press("Enter");
  const main = await openSettings(app, page);
  const engine = main.getByRole("region", { name: "Engine" });
  await expect(engine).toContainText("Running");
  await expect(engine).toContainText("The one Botto comes with");
  await expect(engine).not.toContainText("Botto names it once the engine starts.");
});

test.describe("on a fresh install", () => {
  test.use({ fakeSeed: "fresh" });

  test("opens over first run while the engine can't start, and hands back once it runs", { tag: "@macos" }, async ({ app, page }) => {
    await expect(page.getByRole("main", { name: "Settings" })).toBeHidden();
    await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
    await expect(page.getByRole("alert").filter({ hasText: "Botto couldn’t start" })).toBeVisible();
    await chooseSettingsMenuItem(app);
    const main = page.getByRole("main", { name: "Settings" });
    await expect(main).toBeVisible();
    // Settings is the place, so the window says so and its shortcuts work.
    await expect(page).toHaveTitle("Settings – Botto");
    await page.keyboard.press("ControlOrMeta+Shift+H");
    await expect(main).toBeHidden();
    await expect(page.getByRole("alert").filter({ hasText: "Botto couldn’t start" })).toBeVisible();
    await expect(page).toHaveTitle("Botto");
    // Once the engine runs, first run has the window again, even at Settings.
    await chooseSettingsMenuItem(app);
    await expect(main).toBeVisible();
    await withFake(app, (fake) => fake.setEngine("running"));
    await expect(main).toBeHidden();
    await expect(page).toHaveTitle("Botto");
  });
});

test("switches the update channel, and checks for updates", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const updates = group(page, "Updates");
  await expect(updates).toContainText("Botto 0.4.0");
  const stable = updates.getByRole("radio", { name: "Stable" });
  await expect(stable).toBeChecked();

  // Arrow keys move the choice, and each choice is saved.
  await tabTo(page, stable);
  await page.keyboard.press("ArrowRight");
  await expect(updates.getByRole("radio", { name: "Beta" })).toBeChecked();
  await expect(updates.getByRole("radio", { name: "Beta" })).toBeFocused();
  await expect.poll(() => withFake(app, (fake) => fake.getUpdateChannel())).toBe("beta");
  await shootBoth(page, updates, testInfo, "settings-updates-beta");

  // A switch the updater refuses goes back, and says why.
  await withFake(app, (fake) =>
    fake.failNext("setUpdateChannel", { code: "unavailable", message: "Restart Botto to finish the pending beta update before switching to stable." }),
  );
  await page.keyboard.press("ArrowLeft");
  await expect(updates.getByRole("alert")).toHaveText("Restart Botto to finish the pending beta update before switching to stable.");
  await expect(updates.getByRole("radio", { name: "Beta" })).toBeChecked();
  await expect.poll(() => withFake(app, (fake) => fake.getUpdateChannel())).toBe("beta");

  // Check for Updates: up to date, then a newer build that downloads and is ready on quit.
  const check = updates.getByRole("button", { name: "Check for Updates" });
  await tabTo(page, check);
  await page.keyboard.press("Enter");
  await expect(updates.getByRole("status")).toHaveText("You’re up to date.");
  await expect(check).toBeFocused();
  await withFake(app, (fake) => fake.setUpdates({ found: { state: "downloading", version: "0.5.0-beta.1" } }));
  await page.keyboard.press("Enter");
  await expect(updates.getByRole("status")).toHaveText("Botto 0.5.0-beta.1 is downloading. It installs when you quit Botto.");
  await expect(check).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(updates.getByRole("status")).toHaveText("Botto 0.5.0-beta.1 is ready. It installs when you quit Botto.");
  await expect(check).toBeFocused();
  await shootBoth(page, updates, testInfo, "settings-updates-ready");

  // A check that fails says so in plain words.
  await withFake(app, (fake) =>
    fake.failNext("checkForUpdates", { code: "failed", message: "Botto couldn’t check for updates. Check your internet connection, then try again." }),
  );
  await page.keyboard.press("Enter");
  await expect(updates.getByRole("alert").filter({ hasText: "couldn’t check" })).toHaveText(
    "Botto couldn’t check for updates. Check your internet connection, then try again.",
  );
});

test("can't check for updates in a build that can't update itself", async ({ app, page }, testInfo) => {
  await withFake(app, (fake) => fake.setUpdates({ version: "0.0.0", canCheck: false }));
  await openSettings(app, page);
  const updates = group(page, "Updates");
  await expect(updates.getByRole("button", { name: "Check for Updates" })).toBeDisabled();
  await expect(updates).toContainText("This copy of Botto can’t update itself. Updates come with the released app.");
  await shootBoth(page, updates, testInfo, "settings-updates-unavailable");
});

test("offers a code for a route found after Settings opened", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) => fake.setPairingRoutes({ lan: "http://192.168.1.20:3774" }));
  await openSettings(app, page);
  const notifications = group(page, "Phone notifications");
  await expect(notifications.getByRole("button", { name: "Copy Local network code" })).toBeVisible();
  await expect(notifications.getByRole("button", { name: "Copy Tailscale code" })).toBeHidden();
  // Tailscale answers late, while Settings shows.
  await withFake(app, (fake) => fake.discoverRoutes({ lan: "http://192.168.1.20:3774", tailscale: "http://100.101.102.103:3774" }));
  await expect(notifications.getByRole("button", { name: "Copy Tailscale code" })).toBeVisible();
});

test("copies a notification code for each route, and names a bridge that can't run", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const notifications = group(page, "Phone notifications");
  await expect(notifications.getByText("Ready", { exact: true })).toBeVisible();
  const lan = notifications.getByRole("button", { name: "Copy Local network code" });
  await tabTo(page, lan);
  await page.keyboard.press("Enter");
  await expect(notifications.getByRole("status").filter({ hasText: "Code copied" })).toHaveText(
    "Code copied. Paste it in Notifications in Botto on your phone within five minutes.",
  );
  await expect(lan).toBeFocused();
  const code = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(code).toMatch(/^botto-push-v1\./u);
  expect(JSON.parse(atob(code.slice("botto-push-v1.".length)))).toMatchObject({ host: "192.168.1.20", port: 3775 });
  await expect(notifications.getByRole("button", { name: "Copy Tailscale code" })).toBeVisible();

  // Each state the bridge can be in, with its fix.
  const states = [
    ["notConfigured", "Off", "Set up a Botto push relay to get notifications on your phone."],
    ["portUnavailable", "Couldn’t start", "Botto couldn’t open notification port 3775. Free the port, then restart Botto."],
    ["setupFailed", "Couldn’t start", "Check the push relay’s configuration, then restart Botto."],
  ] as const;
  for (const [state, word, fix] of states) {
    await withFake(app, (fake, value) => fake.setNotificationBridge({ state: value }), state);
    await page.keyboard.press("ControlOrMeta+Shift+H");
    await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
    await chooseSettingsMenuItem(app);
    await expect(notifications).toContainText(`${word}${fix}`);
    if (state === "portUnavailable") await shootBoth(page, notifications, testInfo, "settings-notifications-port");
  }

  // Ready with no network: one fix, Look Again.
  await withFake(app, (fake) => fake.setNotificationBridge({ state: "ready", routes: [] }));
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await chooseSettingsMenuItem(app);
  await expect(notifications).toContainText("No network");
  await expect(notifications.getByRole("button", { name: "Look Again" })).toBeVisible();
});

test("refuses a tunnel that isn't an HTTPS origin, with the fix, and saves one that is", async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const connection = group(page, "Phone connection");
  const field = connection.getByRole("textbox", { name: "HTTPS tunnel" });
  await tabTo(page, field);

  await page.keyboard.type("http://botto.example.com");
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription(/^Use https:\/\/\. Phones reach a tunnel only over HTTPS\./u);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  await shootBoth(page, connection, testInfo, "settings-connection-invalid");

  await field.fill("");
  await page.keyboard.type("https://botto.example.com/pair");
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription(/^Enter only the address, with nothing after it/u);

  // Nothing invalid reached the host.
  const tried = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "setPairingTunnel"));
  expect(tried).toEqual([]);

  await field.fill("");
  await page.keyboard.type("https://Botto.Example.com/");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Tunnel saved" })).toBeVisible();
  await expect(field).toHaveValue("https://botto.example.com");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  expect(await withFake(app, (fake) => fake.pairingTunnel())).toBe("https://botto.example.com");
  await shootBoth(page, connection, testInfo, "settings-connection-saved");

  // A removal the host refuses keeps the saved address in the field, and says why.
  const remove = connection.getByRole("button", { name: "Remove" });
  await withFake(app, (fake) => fake.failNext("setPairingTunnel", { code: "failed", message: "Botto couldn’t save its settings." }));
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription(/^Botto couldn’t save its settings\./u);
  await expect(field).toHaveValue("https://botto.example.com");

  // Remove takes it away again.
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("");
  expect(await withFake(app, (fake) => fake.pairingTunnel())).toBe("");
});

test("shows the open-source licenses and opens Botto's links in the browser", async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const about = group(page, "About Botto");
  await expect(about).toContainText("Version 0.4.0");

  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { opened?: string[] }).opened = opened;
    shell.openExternal = (async (url: string) => void opened.push(url)) as typeof shell.openExternal;
  });
  await tabTo(page, about.getByRole("button", { name: "Release notes" }));
  await page.keyboard.press("Enter");
  await expect
    .poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened))
    .toEqual(["https://github.com/sreejithraman/Botto/releases"]);

  const show = about.getByRole("button", { name: "Show Licenses" });
  await tabTo(page, show);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Open-source licenses" });
  await expect(sheet.getByRole("heading", { name: "Third-party notices" })).toBeVisible();
  await expect(sheet).toContainText("Allo");
  const allo = sheet.locator("summary").filter({ hasText: /^Allo$/u });
  await tabTo(page, allo);
  await page.keyboard.press("Enter");
  await expect(sheet).toContainText("SIL OPEN FONT LICENSE");
  await shootBoth(page, sheet, testInfo, "settings-licenses");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(show).toBeFocused();
});

test("shows the engine's port and data folder, the folder selectable", async ({ app, page }, testInfo) => {
  await openSettings(app, page);
  const engine = group(page, "Engine");
  await expect(engine.getByText("Port", { exact: true })).toBeVisible();
  await expect(engine.getByText("3774", { exact: true })).toBeVisible();
  const folder = engine.getByText("/Users/fake/.botto/t3-server", { exact: true });
  await expect(folder).toBeVisible();
  await expect(engine.getByText("Where the engine keeps your Spaces and its settings.")).toBeVisible();
  // The window doesn't select text elsewhere; the folder can be selected and copied.
  expect(await folder.evaluate((element) => getComputedStyle(element).userSelect)).toBe("text");
  await folder.selectText();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("/Users/fake/.botto/t3-server");
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await shootBoth(page, engine, testInfo, "settings-engine-port-folder");
});

test("reveals the engine's data folder, as the engine names it, never the page", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "botto-w35-data-")));
  const fileManager = process.platform === "darwin" ? "Finder" : process.platform === "win32" ? "File Explorer" : "Folder";
  try {
    await withFake(app, (fake, path: string) => fake.setDataFolder(path), folder);
    await stubShell(app);
    await openSettings(app, page);
    const engine = group(page, "Engine");
    const show = engine.getByRole("button", { name: `Show in ${fileManager}: the engine’s data folder` });
    await tabTo(page, show);
    await page.keyboard.press("Enter");
    // Reading the stub empties it, so every call read is kept: a wrong or extra one shows.
    let calls: Awaited<ReturnType<typeof shellCalls>> = [];
    await expect.poll(async () => (calls = [...calls, ...(await shellCalls(app))]).length).toBeGreaterThan(0);
    expect(calls).toEqual([["show", folder]]);
    await shootBoth(page, engine, testInfo, "settings-engine-data-folder");

    // A path from the page goes nowhere: the main process asks the engine for its folder.
    const fromPage = await page.evaluate(() => window.botto.showInFolder({ kind: "engineData", path: "/etc" } as never));
    expect(fromPage).toEqual({ ok: true, value: undefined });
    expect(await shellCalls(app)).toEqual([["show", folder]]);

    // A folder that's gone says so beside the button, and nothing is shown.
    rmSync(folder, { recursive: true, force: true });
    await page.keyboard.press("Enter");
    await expect(engine.getByRole("alert")).toHaveText(`The data folder didn’t show in ${fileManager}. The engine’s data folder isn’t on this computer.`);
    expect(await shellCalls(app)).toEqual([]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
