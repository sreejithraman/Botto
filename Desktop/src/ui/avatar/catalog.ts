/**
 * The looks a bot can wear, read from one data file. `catalog.json` holds
 * placeholder definitions from Open Bot Avatar until W20 supplies Botto's own.
 */
import { DEFAULT_COLOR, validateAvatar, type AvatarDefinition } from "open-bot-avatar";

import data from "./catalog.json";

/** A body finish. Stored and passed by name; `materials.ts` maps names to the engine's values. */
export type MaterialName = "flat" | "fluffy" | "glass";
export const materialNames: readonly MaterialName[] = ["flat", "fluffy", "glass"];

export interface CatalogLook {
  readonly id: string;
  readonly color: string;
  readonly definition: AvatarDefinition;
}

/** What a bot looks like: a catalog look by id or a definition of its own, a color and a finish. */
export interface BotLook {
  readonly definition: string | AvatarDefinition;
  /** A CSS color. Defaults to the catalog look's color. */
  readonly color?: string;
  readonly material?: MaterialName;
}

export interface ResolvedLook {
  readonly definition: AvatarDefinition;
  readonly color: string;
  readonly material: MaterialName;
}

function load(raw: unknown): readonly CatalogLook[] {
  const looks = (raw as { looks?: unknown }).looks;
  if (!Array.isArray(looks) || looks.length === 0) throw new Error("The avatar catalog has no looks.");
  const seen = new Set<string>();
  return looks.map((entry: { id?: unknown; color?: unknown; definition?: unknown }) => {
    const result = validateAvatar(entry.definition);
    if (!result.ok) throw new Error(`Avatar catalog look ${String(entry.id)} is invalid: ${result.errors.join("; ")}`);
    if (typeof entry.color !== "string" || entry.id !== result.value.id || seen.has(result.value.id)) {
      throw new Error(`Avatar catalog look ${String(entry.id)} needs a unique id matching its definition and a color.`);
    }
    seen.add(result.value.id);
    return { id: result.value.id, color: entry.color, definition: result.value };
  });
}

export const catalog: readonly CatalogLook[] = load(data);

const byId = new Map(catalog.map((entry) => [entry.id, entry]));
// `load` refuses an empty catalog.
const fallback = catalog[0] as CatalogLook;

export function catalogLook(id: string): CatalogLook | undefined {
  return byId.get(id);
}

const checked = new WeakMap<AvatarDefinition, AvatarDefinition | null>();

/**
 * The definition, color and finish to draw. An unknown catalog id or a
 * definition the engine rejects draws the first catalog look rather than
 * nothing, so a bad saved look never leaves a blank space.
 */
export function resolveLook(look: BotLook): ResolvedLook {
  let entry: CatalogLook | undefined;
  let definition: AvatarDefinition | null;
  if (typeof look.definition === "string") {
    entry = byId.get(look.definition);
    definition = entry?.definition ?? null;
  } else {
    let valid = checked.get(look.definition);
    if (valid === undefined) {
      const result = validateAvatar(look.definition);
      valid = result.ok ? result.value : null;
      checked.set(look.definition, valid);
    }
    definition = valid;
  }
  // A finish this build doesn't know, such as one saved by a newer Botto, draws flat.
  const material = look.material !== undefined && materialNames.includes(look.material) ? look.material : "flat";
  if (!definition) return { definition: fallback.definition, color: look.color ?? fallback.color, material };
  return { definition, color: look.color ?? entry?.color ?? DEFAULT_COLOR, material };
}
