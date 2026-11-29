import type { BottoService } from "../contract/service.ts";
import { FakeBottoService } from "../fake/fakeService.ts";
import { isFakeSeedName } from "../fake/seed.ts";
import { engineOnlyService } from "./engine/service.ts";
import type { EngineSupervisor } from "./engine/supervisor.ts";

/**
 * Which `BottoService` the app runs on. This is the one fixture flag the
 * Playwright seam sets: `fake` is the in-memory fake every screen proves
 * itself on, with no engine; `engine` runs the real engine (and, once it
 * exists, the TypeScript T3 client against it).
 */
export type ServiceKind = "fake" | "engine";

export interface ServiceSettings {
  readonly kind: ServiceKind;
  readonly fakeSeed?: string;
  readonly fakeReplyMs?: number;
}

/** Reads the flag from the environment. Until the T3 client exists, the fake is the default. */
export function serviceSettings(env: NodeJS.ProcessEnv): ServiceSettings {
  const kind = env["BOTTO_DESKTOP_SERVICE"] ?? "fake";
  if (kind !== "fake" && kind !== "engine") {
    throw new Error(`BOTTO_DESKTOP_SERVICE must be "fake" or "engine", not "${kind}".`);
  }
  const reply = env["BOTTO_DESKTOP_FAKE_REPLY_MS"];
  const seed = env["BOTTO_DESKTOP_FAKE_SEED"];
  return {
    kind,
    ...(seed ? { fakeSeed: seed } : {}),
    ...(reply ? { fakeReplyMs: Number(reply) } : {}),
  };
}

/** `engine` is the supervisor the `engine` kind runs on; the fake simulates its own. */
export function createService(settings: ServiceSettings, engine?: EngineSupervisor): BottoService {
  switch (settings.kind) {
    case "fake": {
      if (settings.fakeSeed !== undefined && !isFakeSeedName(settings.fakeSeed)) {
        throw new Error(`Unknown fake seed "${settings.fakeSeed}".`);
      }
      const fake = new FakeBottoService({
        ...(settings.fakeSeed !== undefined ? { seed: settings.fakeSeed } : {}),
        ...(settings.fakeReplyMs !== undefined ? { replyDelayMs: settings.fakeReplyMs } : {}),
      });
      // Playwright drives the fake's test controls from the main process.
      (globalThis as { bottoFake?: FakeBottoService }).bottoFake = fake;
      return fake;
    }
    case "engine":
      if (!engine) throw new Error("The engine service needs the engine supervisor.");
      // The T3 client replaces this, spreading in engineOperations.
      return engineOnlyService(engine);
  }
}
