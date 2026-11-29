import { app, safeStorage } from "electron";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { BottoService } from "../contract/service.ts";
import { type CredentialStore, EngineBottoService } from "../core/engineService.ts";
import { FakeBottoService } from "../fake/fakeService.ts";
import { isFakeSeedName } from "../fake/seed.ts";
import { currentPlatform } from "../platform/index.ts";
import { supervisedAccess, supervisedEngine } from "./engine/service.ts";
import type { EngineSupervisor } from "./engine/supervisor.ts";

/**
 * Which `BottoService` the app runs on. This is the one fixture flag the
 * Playwright seam sets: `engine` (the default) runs the local engine and the
 * TypeScript T3 client against it; `fake` is the in-memory fake every screen
 * proves itself on, with no engine.
 */
export type ServiceKind = "fake" | "engine";

export interface ServiceSettings {
  readonly kind: ServiceKind;
  readonly fakeSeed?: string;
  readonly fakeReplyMs?: number;
  /** The bot workspace a fresh pairing adopts or creates; the engine's default otherwise. */
  readonly workspaceRoot?: string;
}

/** Reads the flag from the environment. */
export function serviceSettings(env: NodeJS.ProcessEnv): ServiceSettings {
  const kind = env["BOTTO_DESKTOP_SERVICE"] ?? "engine";
  if (kind !== "fake" && kind !== "engine") {
    throw new Error(`BOTTO_DESKTOP_SERVICE must be "fake" or "engine", not "${kind}".`);
  }
  const reply = env["BOTTO_DESKTOP_FAKE_REPLY_MS"];
  const seed = env["BOTTO_DESKTOP_FAKE_SEED"];
  const workspaceRoot = env["BOTTO_DESKTOP_WORKSPACE_ROOT"];
  return {
    kind,
    ...(seed ? { fakeSeed: seed } : {}),
    ...(reply ? { fakeReplyMs: Number(reply) } : {}),
    ...(kind === "engine" && workspaceRoot ? { workspaceRoot } : {}),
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
      // It connects when the supervisor reports the engine running.
      return new EngineBottoService({
        access: supervisedAccess(engine),
        engine: supervisedEngine(engine),
        credentials: safeStorageCredentials(join(app.getPath("userData"), "local-pairing.bin")),
        ...(settings.workspaceRoot ? { workspaceRoot: settings.workspaceRoot } : {}),
        clientLabel: "Botto for Mac",
      });
  }
}

/**
 * The local pairing, encrypted with Electron `safeStorage` (the Keychain on
 * macOS) through its asynchronous API, so a slow Keychain never stalls the main
 * process. Without a secret store or encryption it stays in memory, and the app
 * pairs again on its next launch.
 */
function safeStorageCredentials(path: string): CredentialStore {
  let memory: string | undefined;
  const store = currentPlatform().hasSecretStore();
  const encrypted = async () => store && (await safeStorage.isAsyncEncryptionAvailable().catch(() => false));
  const write = async (value: string) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, await safeStorage.encryptStringAsync(value), { mode: 0o600 });
  };
  return {
    load: async () => {
      if (!(await encrypted())) return memory;
      const sealed = await readFile(path).catch(() => undefined);
      if (!sealed) return undefined;
      try {
        const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(sealed);
        if (shouldReEncrypt) await write(result).catch(() => {});
        return result;
      } catch {
        return undefined;
      }
    },
    save: async (value) => {
      if (!(await encrypted())) {
        memory = value;
        return;
      }
      await write(value);
    },
    clear: async () => {
      memory = undefined;
      await rm(path, { force: true });
    },
  };
}
