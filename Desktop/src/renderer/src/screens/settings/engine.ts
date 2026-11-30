/**
 * Which t3 the engine runs, read from the first line of its server log, where
 * the supervisor names it (`describeEngine` in src/main/engine/executable.ts).
 */
import type { Engine } from "../../../../contract/model.ts";

export type EngineInUse =
  | { readonly kind: "bundled"; readonly version?: string }
  | { readonly kind: "override" | "path"; readonly path: string };

const prefix = "T3 engine: ";

/** The engine the current or last run used; undefined when no run has named one. */
export function engineInUse(log: readonly string[]): EngineInUse | undefined {
  const first = log[0];
  if (!first?.startsWith(prefix)) return undefined;
  const line = first.slice(prefix.length);
  const at = (label: string) => (line.startsWith(label) ? line.slice(label.length) : undefined);
  const override = at("Settings override at ");
  if (override) return { kind: "override", path: override };
  const path = at("PATH fallback at ");
  if (path) return { kind: "path", path };
  if (!line.startsWith("bundled")) return undefined;
  const version = /^bundled v(\S+)/u.exec(line)?.[1];
  return version ? { kind: "bundled", version } : { kind: "bundled" };
}

/** Whether the running engine isn't the one Settings now chooses, so a restart would change it. */
export function restartChangesEngine(engine: Engine, inUse: EngineInUse | undefined): boolean {
  if (engine.state !== "running" || !inUse) return false;
  // The engine trims the saved path before running it.
  const chosen = engine.executableOverride.trim();
  if (!chosen) return inUse.kind === "override";
  return inUse.kind !== "override" || !samePath(chosen, inUse.path);
}

/** A saved path against the one the engine ran, which expands a leading `~/` to the home folder. */
function samePath(chosen: string, ran: string): boolean {
  if (!chosen.startsWith("~/")) return chosen === ran;
  const rest = chosen.slice(1);
  if (!ran.endsWith(rest)) return false;
  // What's left must be a home folder, such as /Users/alice, not any folder that shares the tail.
  return /^\/(?:Users|home)\/[^/]+$|^\/(?:var\/)?root$/u.test(ran.slice(0, ran.length - rest.length));
}
