import { _electron as electron, type ElectronApplication, type Page, test as base } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { FakeBottoService } from "../../src/fake/fakeService.ts";
import { type EngineSandbox, engineSandbox, startDisposableEngine } from "../engine/disposableEngine.ts";
import type { FakeSeedName } from "../../src/fake/seed.ts";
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
  /** The built app (`npm run build`), with its own temporary settings folder. */
  readonly app: ElectronApplication;
  readonly page: Page;
}

export const test = base.extend<BottoFixtures>({
  service: [(process.env["BOTTO_E2E_SERVICE"] as ServiceKind | undefined) ?? "fake", { option: true }],
  fakeSeed: ["default", { option: true }],
  fakeReplyMs: [50, { option: true }],
  engineModel: [true, { option: true }],
  engine: async ({ service, engineModel }, use) => {
    if (service !== "engine") return use(undefined);
    const sandbox = await engineSandbox();
    try {
      if (engineModel) {
        // T3 keeps its settings in the data folder, so the app's engine starts with them.
        const seeding = await startDisposableEngine(sandbox);
        try {
          await seeding.setDefaultModel();
        } finally {
          await seeding.stop();
        }
      }
      await use(sandbox);
    } finally {
      sandbox.remove();
    }
  },
  app: async ({ service, fakeSeed, fakeReplyMs, engine }, use, testInfo) => {
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && key !== "ELECTRON_RUN_AS_NODE" && key !== "ELECTRON_RENDERER_URL") env[key] = value;
    }
    const userData = testInfo.outputPath("user-data");
    if (engine) {
      // The engine runs through the wrapper, chosen as Settings would choose it.
      mkdirSync(userData, { recursive: true });
      writeFileSync(join(userData, "engine.json"), JSON.stringify({ executableOverride: engine.wrapper }));
    }
    const app = await electron.launch({
      args: [appRoot],
      cwd: appRoot,
      env: {
        ...env,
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
    await use(app);
    await app.close();
  },
  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await use(page);
  },
});

export { expect } from "@playwright/test";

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
