import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { pairingOrigin } from "@botto/core/pairing";

/** The engine's saved settings. BottoMac kept the same values in `t3ExecutableOverride` and `t3CustomTunnelOrigin`. */
export interface EngineSettings {
  readonly executableOverride: string;
  setExecutableOverride(path: string): void;
  /** The HTTPS tunnel origin phones may pair over; empty when there is none. */
  readonly pairingTunnel: string;
  setPairingTunnel(origin: string): void;
}

interface Saved {
  readonly executableOverride: string;
  readonly pairingTunnel: string;
}

/** Settings kept in `engine.json` in the app's settings folder. */
export function engineSettingsFile(userData: string, previousSettings?: () => Saved): EngineSettings {
  const file = join(userData, "engine.json");
  let read: Partial<Record<keyof Saved, unknown>> | null | undefined;
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    read = value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") read = null;
  }
  let saved: Saved = {
    executableOverride: typeof read?.executableOverride === "string" ? read.executableOverride : "",
    pairingTunnel: typeof read?.pairingTunnel === "string" ? read.pairingTunnel : "",
  };
  const write = (next: Saved) => {
    mkdirSync(dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`);
    renameSync(temporary, file);
    saved = next;
  };
  // A saved empty tunnel is an explicit clear. Older Desktop files have no tunnel field.
  if (previousSettings && read !== null && read?.pairingTunnel === undefined) {
    const previous = previousSettings();
    if (read === undefined) saved = { ...saved, executableOverride: previous.executableOverride };
    if (previous.pairingTunnel) {
      write({ ...saved, pairingTunnel: pairingOrigin(previous.pairingTunnel.trim()) ?? "" });
    }
  }
  return {
    get executableOverride() {
      return saved.executableOverride;
    },
    setExecutableOverride(path) {
      write({ ...saved, executableOverride: path });
    },
    get pairingTunnel() {
      return saved.pairingTunnel;
    },
    setPairingTunnel(origin) {
      write({ ...saved, pairingTunnel: origin });
    },
  };
}

/** Settings held in memory, for tests. */
export function memoryEngineSettings(executableOverride = "", pairingTunnel = ""): EngineSettings {
  return {
    get executableOverride() {
      return executableOverride;
    },
    setExecutableOverride(path) {
      executableOverride = path;
    },
    get pairingTunnel() {
      return pairingTunnel;
    },
    setPairingTunnel(origin) {
      pairingTunnel = origin;
    },
  };
}
