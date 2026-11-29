import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

import { EngineError } from "./errors.ts";

/** Where the t3 executable came from: Settings, the app bundle, or PATH. */
export type EngineSource = "settings" | "bundled" | "path";

/** The parts of `scripts/t3-engine-pin.json` the bundled engine's log line names. */
export interface EnginePin {
  readonly version: string;
  readonly commit: string;
  readonly runtime: { readonly name: string; readonly version: string };
}

export interface EngineExecutable {
  readonly path: string;
  readonly source: EngineSource;
  /** The bundled engine's pin, when its `pin.json` reads. */
  readonly pin?: EnginePin;
}

export interface ExecutableSearch {
  /** The executable override from Settings. Empty or blank finds it automatically. */
  readonly override: string;
  /** The folder holding `T3Engine/`, when the bundled engine runs on this computer. */
  readonly resources?: string;
  /** Where to look for `t3` on PATH, in order. */
  readonly searchDirectories: readonly string[];
  /** Expands a leading `~`. */
  readonly home: string;
}

/**
 * Picks the t3 executable: the Settings override if set (it must be an
 * executable file), else the bundled engine, else `t3` on PATH.
 */
export function resolveEngineExecutable(search: ExecutableSearch): EngineExecutable {
  const custom = search.override.trim();
  if (custom !== "") {
    const path = custom === "~" || custom.startsWith("~/") ? search.home + custom.slice(1) : custom;
    if (!isAbsolute(path) || !isExecutableFile(path)) throw new EngineError("invalidExecutable");
    return { path, source: "settings" };
  }
  if (search.resources !== undefined) {
    const directory = join(search.resources, "T3Engine");
    const path = findExecutable("t3", [directory]);
    if (path !== undefined) {
      const pin = readPin(join(directory, "pin.json"));
      return pin ? { path, source: "bundled", pin } : { path, source: "bundled" };
    }
  }
  const path = findExecutable("t3", search.searchDirectories);
  if (path === undefined) throw new EngineError("executableNotFound");
  return { path, source: "path" };
}

/** The first executable file called `name` in `directories`. */
export function findExecutable(name: string, directories: readonly string[]): string | undefined {
  return directories.map((directory) => join(directory, name)).find(isExecutableFile);
}

/** PATH's absolute entries, then the platform's own directories. */
export function executableSearchPath(path: string | undefined, fallback: readonly string[]): string[] {
  const entries = (path ?? "").split(delimiter).filter((entry) => isAbsolute(entry));
  return [...new Set([...entries, ...fallback])];
}

/** The server log's first line: which engine runs. */
export function describeEngine(engine: EngineExecutable): string {
  switch (engine.source) {
    case "settings":
      return `T3 engine: Settings override at ${engine.path}`;
    case "path":
      return `T3 engine: PATH fallback at ${engine.path}`;
    case "bundled": {
      const pin = engine.pin;
      return pin
        ? `T3 engine: bundled v${pin.version} (${pin.commit.slice(0, 12)}, ${pin.runtime.name} ${pin.runtime.version})`
        : `T3 engine: bundled at ${engine.path} (pin metadata unavailable)`;
    }
  }
}

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    // statSync follows symlinks, so a link to a regular file counts.
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function readPin(path: string): EnginePin | undefined {
  try {
    const pin = JSON.parse(readFileSync(path, "utf8")) as Partial<EnginePin> | null;
    const runtime = pin?.runtime;
    if (
      typeof pin?.version === "string" &&
      typeof pin.commit === "string" &&
      typeof runtime?.name === "string" &&
      typeof runtime.version === "string"
    ) {
      return { version: pin.version, commit: pin.commit, runtime: { name: runtime.name, version: runtime.version } };
    }
  } catch {
    // A missing or unreadable pin only shortens the log line.
  }
  return undefined;
}
