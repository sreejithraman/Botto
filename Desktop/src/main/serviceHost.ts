import { app, autoUpdater as nativeUpdater, safeStorage } from "electron";
import updater from "electron-updater";
import { validateAvatar } from "open-bot-avatar";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { BottoService } from "../contract/service.ts";
import { EngineBottoService, type EngineServiceOptions } from "../core/engineService.ts";
import { FakeBottoService } from "../fake/fakeService.ts";
import { isFakeSeedName } from "../fake/seed.ts";
import { currentPlatform } from "../platform/index.ts";
import { type Cipher, encryptedFileCredentials } from "./credentials.ts";
import { supervisedAccess, supervisedEngine } from "./engine/service.ts";
import type { EngineSupervisor } from "./engine/supervisor.ts";
import { PhoneNotifications } from "./push/notifications.ts";
import { desktopUpdates } from "./updates/check.ts";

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
  readonly isolatedEngine?: boolean;
  readonly notificationRelay?: string;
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
  const notificationRelay = env["BOTTO_DESKTOP_PUSH_RELAY_URL"];
  return {
    kind,
    ...(seed ? { fakeSeed: seed } : {}),
    ...(reply ? { fakeReplyMs: Number(reply) } : {}),
    ...(kind === "engine" && workspaceRoot ? { workspaceRoot } : {}),
    isolatedEngine: env["BOTTO_DESKTOP_ENGINE_DATA"] !== undefined || env["BOTTO_DESKTOP_ENGINE_PORT"] !== undefined,
    ...(notificationRelay === undefined ? {} : { notificationRelay }),
  };
}

export interface ServiceHost {
  readonly service: BottoService;
  readonly closeNotifications?: () => Promise<void>;
}

/** `engine` is the supervisor the `engine` kind runs on; the fake simulates its own. */
export function createService(settings: ServiceSettings, engine?: EngineSupervisor): ServiceHost {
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
      return { service: fake };
    }
    case "engine": {
      if (!engine) throw new Error("The engine service needs the engine supervisor.");
      const platform = currentPlatform();
      // A disposable engine never reads or listens on the owner's notification bridge.
      const relay = settings.isolatedEngine ? undefined : settings.notificationRelay ?? platform.notificationRelay?.();
      const notifications = relay ? new PhoneNotifications({
        relay,
        file: join(homedir(), ".botto", "t3-push", "bridge.json"),
        port: 3775,
        routes: () => engine.engine.routes,
      }) : undefined;
      const updates = platform.updatePreferences?.(app.getVersion(), process.env["BOTTO_DESKTOP_USER_DATA"]);
      let channels: EngineServiceOptions["updates"] = updates;
      if (updates && app.isPackaged && process.env["BOTTO_DISABLE_UPDATES"] !== "1" &&
          existsSync(join(process.resourcesPath, "app-update.yml"))) {
        const releaseUpdater = updater.autoUpdater;
        releaseUpdater.autoRunAppAfterInstall = false;
        nativeUpdater.once("update-downloaded", () => {
          // Complete the updater's local proxy lifecycle on Quit, without reopening Botto.
          app.once("will-quit", () => releaseUpdater.quitAndInstall());
        });
        const automatic = desktopUpdates(releaseUpdater, updates);
        automatic.check();
        setInterval(automatic.check, 6 * 60 * 60 * 1000).unref();
        channels = automatic;
      }
      // It connects when the supervisor reports the engine running.
      const service = new EngineBottoService({
        ...(channels ? { updates: channels } : {}),
        access: supervisedAccess(engine),
        validateAvatar: (definition) => {
          const result = validateAvatar(definition);
          return result.ok ? result.value : undefined;
        },
        engine: supervisedEngine(engine),
        credentials: encryptedFileCredentials(
          join(app.getPath("userData"), "local-pairing.bin"),
          safeStorageCipher,
          platform.hasSecretStore(),
        ),
        ...(settings.workspaceRoot ? { workspaceRoot: settings.workspaceRoot } : {}),
        clientLabel: "Botto for Mac",
        ...(notifications ? { notifications } : {}),
      });
      return { service, ...(notifications ? { closeNotifications: () => notifications.close() } : {}) };
    }
  }
}

/** Electron `safeStorage` (the Keychain on macOS), through its asynchronous API so a slow Keychain never stalls the main process. */
const safeStorageCipher: Cipher = {
  available: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: (value) => safeStorage.encryptStringAsync(value),
  decrypt: (sealed) => safeStorage.decryptStringAsync(Buffer.from(sealed)),
};
