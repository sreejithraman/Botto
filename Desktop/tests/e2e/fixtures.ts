import { _electron as electron, type ElectronApplication, type Page, test as base } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { FakeBottoService } from "../../src/fake/fakeService.ts";
import type { FakeSeedName } from "../../src/fake/seed.ts";
import type { ServiceKind } from "../../src/main/serviceHost.ts";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface BottoFixtures {
  /** The fixture flag: which service the app runs on. Set `BOTTO_E2E_SERVICE` or `test.use`. */
  readonly service: ServiceKind;
  /** The fake's starting world. */
  readonly fakeSeed: FakeSeedName;
  /** The built app (`npm run build`), with its own temporary settings folder. */
  readonly app: ElectronApplication;
  readonly page: Page;
}

export const test = base.extend<BottoFixtures>({
  service: [(process.env["BOTTO_E2E_SERVICE"] as ServiceKind | undefined) ?? "fake", { option: true }],
  fakeSeed: ["default", { option: true }],
  app: async ({ service, fakeSeed }, use, testInfo) => {
    if (service === "engine") throw new Error("The engine fixture arrives with the TypeScript T3 client.");
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && key !== "ELECTRON_RUN_AS_NODE" && key !== "ELECTRON_RENDERER_URL") env[key] = value;
    }
    const app = await electron.launch({
      args: [appRoot],
      cwd: appRoot,
      env: {
        ...env,
        BOTTO_DESKTOP_SERVICE: service,
        BOTTO_DESKTOP_FAKE_SEED: fakeSeed,
        BOTTO_DESKTOP_FAKE_REPLY_MS: "50",
        BOTTO_DESKTOP_USER_DATA: testInfo.outputPath("user-data"),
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
