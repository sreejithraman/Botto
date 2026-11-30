/**
 * Botto's avatar catalog and look rules, as the window draws them. The data
 * and rules live in `src/core/look.ts` (shared with BottoCore); this adds the
 * engine's own definition check, which only the window and the services may
 * import, and the colour work textures draw with.
 */
import { validateAvatar } from "open-bot-avatar";

import type { AvatarDefinition, BotLook, TextureId } from "../../contract/model.ts";
import { resolveLook as resolveShared, type ResolvedLook, textures, type TextureInfo } from "../../core/look.ts";

export {
  catalogShape,
  chooseLook,
  palette,
  placeholderLook,
  rollLook,
  shapes,
  signature,
  swatch,
  textureIds,
  textures,
  type CatalogShape,
  type KeepParts,
  type ResolvedLook,
  type Swatch,
  type TextureInfo,
} from "../../core/look.ts";

const checked = new WeakMap<object, AvatarDefinition | null>();

/** open-bot-avatar's full check of a definition, remembered per object so a face redrawing doesn't re-check it. */
export function validateDefinition(definition: unknown): AvatarDefinition | undefined {
  if (typeof definition !== "object" || definition === null) return undefined;
  let valid = checked.get(definition);
  if (valid === undefined) {
    const result = validateAvatar(definition);
    valid = result.ok ? (result.value as AvatarDefinition) : null;
    checked.set(definition, valid);
  }
  return valid ?? undefined;
}

/** What to draw for a look; undefined draws the placeholder (the signature bot in Gray). */
export function resolveLook(look: BotLook | undefined): ResolvedLook {
  return resolveShared(look, { validate: validateDefinition });
}

const textureById = new Map(textures.map((texture) => [texture.id, texture]));

export function textureInfo(id: TextureId): TextureInfo {
  // The catalog holds every TextureId.
  return textureById.get(id) as TextureInfo;
}

/** Per-channel sRGB byte interpolation, `a + (b − a)·t`, rounded (look-v2.md, Textures). */
export function mixColor(a: string, b: string, t: number): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const from = channels(a);
  const to = channels(b);
  return `#${from
    .map((value, i) => Math.round(Math.max(0, Math.min(255, value + (to[i]! - value) * t))).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** The engine's own finishes; Sticker and Neon draw on `flat`. */
export type MaterialName = TextureInfo["engine"]["material"];
