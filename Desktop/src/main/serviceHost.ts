import { app, autoUpdater as nativeUpdater, safeStorage } from "electron";
import updater from "electron-updater";
import { validateAvatar } from "open-bot-avatar";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

import type { BottoService } from "@botto/core/contract";
import { readSavedPairing } from "@botto/core/pairing";
import { EngineBottoService, type EngineServiceOptions } from "../core/engineService.ts";
import { FakeBottoService } from "@botto/core/fake";
import { isFakeSeedName } from "@botto/core/fake";
import { currentPlatform } from "../platform/index.ts";
import { type Cipher, encryptedFileCredentials } from "./credentials.ts";
import { homesByDriver } from "./engine/providerHomes.ts";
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
  readonly notificationListener?: {
    readonly relay?: string;
    readonly file: string;
    readonly port: number;
    readonly host?: string;
  };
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
  const listener = notificationListener(env);
  return {
    kind,
    ...(seed ? { fakeSeed: seed } : {}),
    ...(reply ? { fakeReplyMs: Number(reply) } : {}),
    ...(kind === "engine" && workspaceRoot ? { workspaceRoot } : {}),
    ...(listener ? { notificationListener: listener } : {}),
  };
}

function notificationListener(env: NodeJS.ProcessEnv): ServiceSettings["notificationListener"] {
  const relay = env["BOTTO_DESKTOP_PUSH_RELAY_URL"];
  const directory = env["BOTTO_DESKTOP_ENGINE_DATA"];
  if (directory !== undefined || env["BOTTO_DESKTOP_ENGINE_PORT"] !== undefined) {
    // Side-by-side engines may opt into a bridge with their own file and loopback port.
    const port = Number(env["BOTTO_DESKTOP_PUSH_PORT"]);
    if (!directory || !isAbsolute(directory) || !relay || !Number.isInteger(port) ||
        port < 1 || port > 65535 || port === 3774 || port === 3775) return undefined;
    return { relay, file: join(directory, "t3-push", "bridge.json"), port, host: "127.0.0.1" };
  }
  return { ...(relay === undefined ? {} : { relay }), file: join(homedir(), ".botto", "t3-push", "bridge.json"), port: 3775 };
}

export interface ServiceHost {
  readonly service: BottoService;
  readonly closeNotifications?: () => Promise<void>;
  readonly updateOwnsQuit?: () => boolean;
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
      const listener = settings.notificationListener;
      const relay = listener && (listener.relay ?? platform.notificationRelay?.());
      const notifications = listener && relay ? new PhoneNotifications({
        ...listener,
        relay,
        routes: () => engine.engine.routes,
      }) : undefined;
      const updates = platform.updatePreferences?.(app.getVersion(), process.env["BOTTO_DESKTOP_USER_DATA"]);
      let channels: EngineServiceOptions["updates"] = updates;
      let updateOwnsQuit: ServiceHost["updateOwnsQuit"];
      if (updates && app.isPackaged && process.env["BOTTO_DISABLE_UPDATES"] !== "1" &&
          existsSync(join(process.resourcesPath, "app-update.yml"))) {
        const releaseUpdater = updater.autoUpdater;
        releaseUpdater.autoRunAppAfterInstall = false;
        nativeUpdater.once("update-downloaded", () => {
          // Complete the updater's local proxy lifecycle on Quit, without reopening Botto.
          app.once("will-quit", () => releaseUpdater.quitAndInstall());
        });
        const automatic = desktopUpdates(releaseUpdater, updates, nativeUpdater);
        updateOwnsQuit = automatic.installPending;
        automatic.check();
        setInterval(automatic.check, 6 * 60 * 60 * 1000).unref();
        channels = automatic;
      }
      // It connects when the supervisor reports the engine running.
      const service = new EngineBottoService({
        ...(channels ? { updates: channels } : {}),
        version: app.getVersion(),
        access: supervisedAccess(engine),
        validateAvatar: (definition) => {
          const result = validateAvatar(definition);
          return result.ok ? result.value : undefined;
        },
        engine: supervisedEngine(engine),
        providerHomes: homesByDriver(engine.providerHomes),
        credentials: localPairing(),
        ...(settings.workspaceRoot ? { workspaceRoot: settings.workspaceRoot } : {}),
        clientLabel: "Botto for Mac",
        ...(notifications ? { notifications } : {}),
      });
      return {
        service,
        ...(notifications ? { closeNotifications: () => notifications.close() } : {}),
        ...(updateOwnsQuit ? { updateOwnsQuit } : {}),
      };
    }
  }
}

/** The saved local pairing, sealed with the Keychain. */
function localPairing() {
  return encryptedFileCredentials(join(app.getPath("userData"), "local-pairing.bin"), safeStorageCipher, currentPlatform().hasSecretStore());
}

/**
 * The workspace the saved local pairing opens, for the engine to bring its
 * sessions into Botto's provider homes before it starts (ADR 0020). Only the
 * path leaves this function. It only reads, never re-sealing the pairing, and
 * gives up after a few seconds so a slow Keychain can't hold the engine back.
 */
export async function savedPairingWorkspace(): Promise<string | undefined> {
  const read = async () => {
    if (!currentPlatform().hasSecretStore() || !(await safeStorage.isAsyncEncryptionAvailable())) return undefined;
    const sealed = await readFile(join(app.getPath("userData"), "local-pairing.bin")).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw new Error(`The saved pairing couldn’t be read (${error.code ?? "error"}).`);
    });
    if (!sealed) return undefined;
    const { result } = await safeStorage.decryptStringAsync(sealed);
    return readSavedPairing(result)?.workspaceRoot;
  };
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The saved pairing took too long to read.")), 5_000);
  });
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Electron `safeStorage` (the Keychain on macOS), through its asynchronous API so a slow Keychain never stalls the main process. */
const safeStorageCipher: Cipher = {
  available: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: (value) => safeStorage.encryptStringAsync(value),
  decrypt: (sealed) => safeStorage.decryptStringAsync(Buffer.from(sealed)),
};
