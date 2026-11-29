import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The engine's saved settings. BottoMac kept the same value in `t3ExecutableOverride`. */
export interface EngineSettings {
  readonly executableOverride: string;
  setExecutableOverride(path: string): void;
}

/** Settings kept in `engine.json` in the app's settings folder. */
export function engineSettingsFile(userData: string): EngineSettings {
  const file = join(userData, "engine.json");
  let executableOverride = "";
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as { executableOverride?: unknown } | null;
    if (typeof saved?.executableOverride === "string") executableOverride = saved.executableOverride;
  } catch {
    // No settings yet, or unreadable ones: find the engine automatically.
  }
  return {
    get executableOverride() {
      return executableOverride;
    },
    setExecutableOverride(path) {
      mkdirSync(dirname(file), { recursive: true });
      const next = `${file}.${process.pid}.tmp`;
      writeFileSync(next, `${JSON.stringify({ executableOverride: path }, null, 2)}\n`);
      renameSync(next, file);
      executableOverride = path;
    },
  };
}

/** Settings held in memory, for tests. */
export function memoryEngineSettings(executableOverride = ""): EngineSettings {
  return {
    get executableOverride() {
      return executableOverride;
    },
    setExecutableOverride(path) {
      executableOverride = path;
    },
  };
}
