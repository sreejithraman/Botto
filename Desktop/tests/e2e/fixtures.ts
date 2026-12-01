import { _electron as electron, type ElectronApplication, expect, type Locator, type Page, test as base, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { quitTraceWriter } from "../../src/main/quitTrace.ts";
import type { FakeBottoService } from "@botto/core/fake";
import type { MenuBarItem } from "../../src/main/menuBar/index.ts";
import { EngineBottoService } from "../../src/core/engineService.ts";
import { rollLook } from "@botto/core/domain";
import { supervisedAccess } from "../../src/main/engine/service.ts";
import { type DisposableEngine, type EngineSandbox, engineSandbox, MemoryCredentials, startDisposableEngine } from "../engine/disposableEngine.ts";
import type { FakeSeedName } from "@botto/core/fake";
import type { ServiceKind } from "../../src/main/serviceHost.ts";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface BottoFixtures {
  /** The fixture flag: which service the app runs on. Set `BOTTO_E2E_SERVICE` or `test.use`. */
  readonly service: ServiceKind;
  /** The fake's starting world. */
  readonly fakeSeed: FakeSeedName;
  /** How long the fake bot takes to reply, in milliseconds. */
  readonly fakeReplyMs: number;
  /**
   * With `service: "engine"`, the pinned engine's free port, temporary data and
   * clean-environment wrapper. The app's own supervisor runs it; otherwise undefined.
   */
  readonly engine: EngineSandbox | undefined;
  /** Give the disposable engine a default model before the app connects, so the bot gets its Main Space. */
  readonly engineModel: boolean;
  /** Set the disposable engine's bot up (name Botto, a face) before the app connects, so the app skips first run. */
  readonly engineBotSetUp: boolean;
  /** The built app (`npm run build`), with its own temporary settings folder. */
  readonly app: ElectronApplication;
  readonly page: Page;
}

export const test = base.extend<BottoFixtures>({
  service: [(process.env["BOTTO_E2E_SERVICE"] as ServiceKind | undefined) ?? "fake", { option: true }],
  fakeSeed: ["default", { option: true }],
  fakeReplyMs: [50, { option: true }],
  engineModel: [true, { option: true }],
  engineBotSetUp: [true, { option: true }],
  // Seeding starts and stops a real engine before the test opens any windows.
  engine: [async ({ service, engineModel, engineBotSetUp }, use, testInfo) => {
    if (service !== "engine") return use(undefined);
    const sandbox = await engineSandbox(basename(testInfo.outputDir));
    let completed = false;
    try {
      if (engineModel || engineBotSetUp) {
        // T3 keeps its settings in the data folder, so the app's engine starts with them.
        const seeding = await startDisposableEngine(sandbox);
        try {
          if (engineModel) await seeding.setDefaultModel();
          if (engineBotSetUp) await setUpBot(seeding);
        } finally {
          await seeding.stop();
        }
      }
      await use(sandbox);
      completed = true;
    } finally {
      sandbox.remove(!completed || testInfo.status !== testInfo.expectedStatus);
    }
  }, { timeout: 60_000 }],
  app: async ({ service, fakeSeed, fakeReplyMs, engine }, use, testInfo) => {
    const app = await launchBotto({ service, fakeSeed, fakeReplyMs, engine, userData: testInfo.outputPath("user-data") });
    try {
      await use(app);
    } finally {
      await closeBotto(app);
    }
  },
  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await use(page);
  },
});

export { expect } from "@playwright/test";

/** Launches the built app as the `app` fixture does; a test that quits mid-way launches it again with this. */
export async function launchBotto(options: {
  readonly service: ServiceKind;
  readonly fakeSeed: FakeSeedName;
  readonly fakeReplyMs?: number;
  readonly engine: EngineSandbox | undefined;
  readonly userData: string;
}): Promise<ElectronApplication> {
  const { service, fakeSeed, fakeReplyMs = 50, engine, userData } = options;
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== "ELECTRON_RUN_AS_NODE" && key !== "ELECTRON_RENDERER_URL") env[key] = value;
  }
  if (engine) {
    // The engine runs through the wrapper, chosen as Settings would choose it.
    mkdirSync(userData, { recursive: true });
    writeFileSync(join(userData, "engine.json"), JSON.stringify({ executableOverride: engine.wrapper }));
  }
  const path = test.info().outputPath("electron-close.jsonl");
  const app = await electron.launch({
    ...(process.env["BOTTO_E2E_PACKAGED_APP"]
      ? { executablePath: resolve(appRoot, process.env["BOTTO_E2E_PACKAGED_APP"]) }
      : { args: [appRoot] }),
    cwd: appRoot,
    env: {
      ...env,
      BOTTO_DESKTOP_QUIT_TRACE: path,
      BOTTO_DESKTOP_SERVICE: service,
      BOTTO_DESKTOP_FAKE_SEED: fakeSeed,
      BOTTO_DESKTOP_FAKE_REPLY_MS: String(fakeReplyMs),
      BOTTO_DESKTOP_USER_DATA: userData,
      ...(engine
        ? {
            BOTTO_DESKTOP_ENGINE_PORT: String(engine.port),
            BOTTO_DESKTOP_ENGINE_DATA: engine.baseDir,
            BOTTO_DESKTOP_WORKSPACE_ROOT: engine.workspaceRoot,
          }
        : {}),
    },
  });
  const child = app.process();
  const record = quitTraceWriter(path, child.pid);
  record("playwright.launched");
  child.once("exit", (code, signal) => record("process.exit", { code, signal }));
  app.once("close", () => record("playwright.close-event"));
  launches.set(app, { record, child });
  return app;
}

const launches = new WeakMap<ElectronApplication, {
  record: ReturnType<typeof quitTraceWriter>;
  child: ReturnType<ElectronApplication["process"]>;
}>();

/** Ask Playwright to quit normally. Sample only a slow close, outside the app's event loop. */
export async function closeBotto(app: ElectronApplication): Promise<void> {
  const { record, child } = launches.get(app)!;
  record("playwright.close-start", { exitCode: child.exitCode, signal: child.signalCode });
  const timer = setTimeout(() => {
    record("playwright.waiting", { exitCode: child.exitCode, signal: child.signalCode });
    if (child.exitCode !== null || child.signalCode !== null || !child.pid || process.platform === "win32") return;
    try {
      record("process.children", { children: childProcesses(child.pid) });
    } catch {
      record("process.children-unavailable");
    }
  }, 3_000);
  try {
    await app.close();
    record("playwright.close-return");
  } finally {
    clearTimeout(timer);
  }
}

/** comm contains executable names, never the engine's arguments or environment. */
function childProcesses(pid: number) {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid=,comm="], { encoding: "utf8", timeout: 1_000 })
    .split("\n").flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
      return match ? [{ pid: Number(match[1]), parent: Number(match[2]), name: basename(match[3]!) }] : [];
    });
  const descendants = (parent: number): typeof rows =>
    rows.filter((row) => row.parent === parent).flatMap((row) => [row, ...descendants(row.pid)]);
  return descendants(pid);
}

/** Sets the bot up as first run would, through another client, keeping the name Botto. */
async function setUpBot(engine: DisposableEngine): Promise<void> {
  const client = new EngineBottoService({
    access: supervisedAccess(engine.supervisor),
    credentials: new MemoryCredentials(),
    workspaceRoot: engine.workspaceRoot,
  });
  await client.connect();
  try {
    await client.setUpBot({ name: "Botto", look: rollLook() });
  } finally {
    await client.disconnect();
  }
}

/** Runs `action` against the fake's test controls in the main process. */
export function withFake<T>(app: ElectronApplication, action: (fake: FakeBottoService, arg: never) => T | Promise<T>, arg?: unknown): Promise<T> {
  return app.evaluate(
    (_electron, [source, value]) => {
      const fake = (globalThis as { bottoFake?: FakeBottoService }).bottoFake;
      if (!fake) throw new Error("The app isn't running on the fake.");
      // eslint-disable-next-line no-new-func -- Playwright sends functions to the main process as source.
      return (new Function(`return (${source})`)() as (fake: FakeBottoService, arg: unknown) => T)(fake, value);
    },
    [action.toString(), arg] as const,
  );
}

/** Screenshots of `target` (or the window) in light and dark, by the window's theme. */
export async function shootThemes(page: Page, testInfo: TestInfo, name: string, target?: Locator): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset["theme"] = value), theme);
    await page.waitForTimeout(150);
    const path = testInfo.outputPath(`${name}-${theme}.png`);
    if (target) await target.screenshot({ path, animations: "disabled" });
    else await page.screenshot({ path, animations: "disabled" });
  }
  await page.evaluate(() => delete document.documentElement.dataset["theme"]);
}

/** Presses Tab until `target` has focus, as a keyboard user would. */
export async function tabTo(page: Page, target: Locator, limit = 120): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** The preview window an action opens, once its viewer has drawn. */
export async function previewFrom(app: ElectronApplication, action: () => Promise<void>): Promise<Page> {
  const opened = app.waitForEvent("window");
  await action();
  const preview = await opened;
  await preview.waitForLoadState("domcontentloaded");
  await expect(preview.locator(".viewer__head h1")).toBeVisible();
  return preview;
}

export type ShellCall = readonly [action: "show" | "open" | "share", detail: string];

/**
 * Finder, the default app and the share menu, which no test can watch, stubbed
 * in the main process to record what each was given.
 */
export async function stubShell(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell, ShareMenu, BrowserWindow }) => {
    const calls: [string, string][] = [];
    (globalThis as { shellCalls?: [string, string][] }).shellCalls = calls;
    shell.showItemInFolder = (path: string) => void calls.push(["show", path]);
    shell.openPath = async (path: string) => {
      calls.push(["open", path]);
      return "";
    };
    ShareMenu.prototype.popup = function (options) {
      const window = options?.window;
      calls.push(["share", `${window === BrowserWindow.getAllWindows()[0] ? "main window" : "elsewhere"} at ${options?.x},${options?.y}`]);
    };
  });
}

/** What the stubbed shell was given since the last read. */
export const shellCalls = (app: ElectronApplication): Promise<ShellCall[]> =>
  app.evaluate(() => ((globalThis as { shellCalls?: ShellCall[] }).shellCalls ?? []).splice(0));

/** The menu bar item's menu as macOS shows it: labels, with "—" for a separator. Undefined until it's up. */
export function menuBarLabels(app: ElectronApplication): Promise<string[] | undefined> {
  return app.evaluate(() =>
    (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.menu().items.map((entry) => (entry.type === "separator" ? "—" : entry.label)),
  );
}

/** Chooses the item `id` from the menu bar item's menu, as clicking it would. */
export async function chooseFromMenuBar(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate((_electron, itemId) => {
    const item = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar?.menu().getMenuItemById(itemId);
    if (!item?.enabled) throw new Error(`The menu bar item has no ${itemId} to choose.`);
    item.click();
  }, id);
}

/**
 * Pictures of the menu bar item into `folder`: its face as the template images
 * macOS tints (`<name>-face-awake.png`, `<name>-face-resting.png`), and its
 * real menu, opened over the window in light and dark (`<name>-light.png`,
 * `<name>-dark.png`). The menu is native, so this needs macOS's screencapture
 * and Screen Recording access.
 */
export async function shootMenuBar(app: ElectronApplication, folder: string, name: string): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const faces = await app.evaluate(() => {
    const faces = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar!.faces();
    return { awake: faces.awake.toPNG({ scaleFactor: 2 }).toString("base64"), resting: faces.resting.toPNG({ scaleFactor: 2 }).toString("base64") };
  });
  writeFileSync(join(folder, `${name}-face-awake.png`), Buffer.from(faces.awake, "base64"));
  writeFileSync(join(folder, `${name}-face-resting.png`), Buffer.from(faces.resting, "base64"));
  for (const theme of ["light", "dark"] as const) {
    const at = await app.evaluate(async ({ BrowserWindow, nativeTheme }, mode) => {
      nativeTheme.themeSource = mode;
      const window = BrowserWindow.getAllWindows()[0]!;
      window.focus();
      await new Promise((settle) => setTimeout(settle, 600));
      const menu = (globalThis as { bottoMenuBar?: MenuBarItem }).bottoMenuBar!.menu();
      // Popping up holds the main process until the menu closes, so it waits its turn.
      setTimeout(() => menu.popup({ window, x: 24, y: 24 }), 100);
      setTimeout(() => menu.closePopup(window), 3_000);
      return window.getContentBounds();
    }, theme);
    await new Promise((settle) => setTimeout(settle, 1_800));
    execFileSync("screencapture", ["-x", "-R", `${at.x + 8},${at.y + 8},260,200`, join(folder, `${name}-${theme}.png`)]);
    await new Promise((settle) => setTimeout(settle, 1_600));
  }
  await app.evaluate(({ nativeTheme }) => (nativeTheme.themeSource = "system"));
}
