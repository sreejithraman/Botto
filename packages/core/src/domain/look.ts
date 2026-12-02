/**
 * Look v2: Botto's avatar catalog and the rules every client shares for
 * reading, drawing, rolling, migrating and saving a bot's look. A port of
 * BottoCore's `BotLook` (`Sources/BottoCore/BotLook.swift`) and the colour
 * parsing it relies on (`BotAvatarColors.swift`); both pass the same cases in
 * `Tests/BottoCoreTests/Fixtures/look-v2-fixtures.json`.
 *
 * `avatarCatalog.json` is a byte-for-byte copy of
 * `Sources/BottoCore/Resources/BottoAvatarCatalog.json` (a test checks it).
 *
 * Pure and DOM-free: the window uses it to draw and roll, and the services to
 * validate and save. It imports only the contract and the catalog. The
 * engine's own definition check (open-bot-avatar's `validateAvatar`) is passed
 * in as `validate` by whoever may import the engine.
 */
import { runtime } from "../runtime.ts";
import type { AvatarDefinition, BotLook, LookOrigin, TextureId } from "../contract/model.ts";
import data from "./avatarCatalog.json" with { type: "json" };

/** A full engine check of a definition: the validated definition, or undefined when the engine rejects it. */
export type ValidateDefinition = (definition: unknown) => AvatarDefinition | undefined;

export interface CatalogShape {
  readonly id: string;
  readonly name: string;
  /** The shape's own colour, `#rrggbb`. */
  readonly color: string;
  /** Palette ids of the colours that suit it, in file order. */
  readonly colors: readonly string[];
  readonly definition: AvatarDefinition;
}

export interface Swatch {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
}

export interface TextureInfo {
  readonly id: TextureId;
  readonly name: string;
  /** `material` textures need WebGL2 and draw flat without it. */
  readonly tier: "cheap" | "material";
  readonly engine: { readonly material: "flat" | "fluffy" | "glass"; readonly depth?: number };
  /** What the host draws around the engine (sticker's edge, neon's glow); see the catalog file. */
  readonly host?: TextureHost;
}

export interface TextureHost {
  readonly outline?: string;
  readonly outlineUnit?: number;
  readonly shadow?: { readonly y: number; readonly blur: number; readonly color: string };
  readonly body?: { readonly mix: string; readonly amount: number };
  readonly eyes?: { readonly mix: string; readonly amount: number };
  readonly glow?: readonly { readonly radius: number }[];
  readonly glowUnit?: number;
}

/**
 * W37-D1: a small face whose body is nearly as light as Botto's paper gets a
 * rim one device pixel wide (catalog `smallEdge`). `body` is the colour the
 * texture paints (Neon's dark mix, not the bot's colour); `size` is in CSS
 * pixels. Returns the rim's colour, or undefined when the face needs none.
 */
export function smallEdge(body: string, size: number): string | undefined {
  const rule = data.smallEdge;
  if (size >= rule.below || !validHex(body) || contrast(body, rule.ground) >= rule.contrast) return undefined;
  return mixColor(body.toLowerCase(), rule.mix, rule.amount);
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

/** WCAG 2 contrast ratio between two `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** The 26 shapes, in catalog order. */
export const shapes: readonly CatalogShape[] = data.looks as CatalogShape[];
/** The 14 colours, in catalog order. */
export const palette: readonly Swatch[] = data.palette;
/** The 5 textures, in catalog order. */
export const textures: readonly TextureInfo[] = data.textures as TextureInfo[];
export const textureIds: readonly TextureId[] = textures.map(({ id }) => id);
/** The signature shape, `bot`: what draws when nothing else can. */
export const signature: CatalogShape = catalogShape(data.signature)!;
/** What a bot with no saved look draws until a writer saves one: the signature bot in Gray, flat. */
export const placeholderLook: BotLook = {
  v: 2, shape: signature.id, definition: signature.definition, color: "#7a7a7a", texture: "flat", mood: "neutral",
};

export function catalogShape(id: string | undefined): CatalogShape | undefined {
  return shapes.find((entry) => entry.id === id);
}
export function swatch(id: string): Swatch | undefined {
  return palette.find((entry) => entry.id === id);
}

/**
 * Reading rule 1: the saved look in a `bot.json` `look` value, or undefined
 * when there is none (not an object, `v` not an integer of at least 2, or no
 * `shape`). Never throws. Fields this build doesn't know are not returned;
 * writers keep them by merging into the stored value (`mergeLook`).
 */
export function readLook(value: unknown): BotLook | undefined {
  if (!object(value)) return undefined;
  const { v, shape, color, texture, mood, origin } = value;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 2 || typeof shape !== "string" || !shape) return undefined;
  const definition = structural(value["definition"]);
  return {
    v, shape, ...(definition && { definition }),
    ...(typeof color === "string" && { color }),
    ...(typeof texture === "string" && { texture }),
    ...(typeof mood === "string" && { mood }),
    ...(typeof origin === "string" && { origin }),
  };
}

/** What to draw. */
export interface ResolvedLook {
  readonly definition: AvatarDefinition;
  /** Lowercase `#rrggbb`. */
  readonly color: string;
  readonly texture: TextureId;
  readonly mood: "neutral" | "happy";
}

/**
 * Reading rules 2 to 6. A catalog shape draws the local catalog's definition;
 * an unknown shape or `custom` draws its stored definition when `validate`
 * accepts it, otherwise the signature. A colour that isn't `#rrggbb` takes the
 * shape's colour; an unknown texture, or one not in `available`, draws flat;
 * an unknown mood is neutral. Undefined resolves `placeholderLook`.
 * Without `validate`, only the definition's structure is checked.
 */
export function resolveLook(
  look: BotLook | undefined,
  options?: { readonly validate?: ValidateDefinition; readonly available?: readonly TextureId[] },
): ResolvedLook {
  const source = look ?? placeholderLook;
  const entry = catalogShape(source.shape);
  const texture = textureIds.find((id) => id === source.texture);
  return {
    definition: entry?.definition ?? checked(source.definition, options?.validate) ?? signature.definition,
    color: displayColor(source),
    texture: texture && (options?.available ?? textureIds).includes(texture) ? texture : "flat",
    mood: source.mood === "happy" ? "happy" : "neutral",
  };
}

/** Which parts Surprise me keeps. They apply only when there is a current look. */
export interface KeepParts {
  readonly shape?: boolean;
  readonly color?: boolean;
  readonly texture?: boolean;
}

/**
 * A random look (`origin: "random"`), never saved by rolling: a shape other
 * than the current one, one of its suited colours (another than the current
 * colour when it has one), and a texture weighted 3:3:2:1:1. `keep` copies
 * parts from `current`, and is ignored without one. `random` returns a number
 * in [0, 1); tests pass a seeded one.
 */
export function rollLook(options?: {
  readonly current?: BotLook;
  readonly keep?: KeepParts;
  readonly random?: () => number;
}): BotLook {
  const { current, random = Math.random } = options ?? {};
  const keep = current && options?.keep;
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)]!;
  const kept = keep?.shape ? catalogShape(current?.shape) : undefined;
  const entry = kept ?? pick(shapes.filter(({ id }) => id !== current?.shape));
  const colors = entry.colors.map((id) => swatch(id)!.hex);
  const alternatives = colors.filter((color) => color !== current?.color);
  return {
    v: 2, shape: entry.id, definition: entry.definition,
    color: keep?.color ? current?.color ?? colors[0]! : pick(alternatives.length ? alternatives : colors),
    texture: keep?.texture ? current?.texture ?? "flat" : pick(weightedTextures),
    mood: current?.mood ?? "neutral", origin: "random",
  };
}

/**
 * A manual pick (`origin: "chosen"`): `current` with the given shape (and its
 * catalog definition), colour or texture. Parts not given keep what `current`
 * draws.
 */
export function chooseLook(
  current: BotLook | undefined,
  change: { readonly shape?: string; readonly color?: string; readonly texture?: TextureId },
): BotLook {
  const source = current ?? placeholderLook;
  const drawn = resolveLook(source);
  const entry = catalogShape(change.shape);
  return {
    ...source, shape: entry?.id ?? source.shape, definition: entry?.definition ?? drawn.definition,
    color: change.color ?? drawn.color, texture: change.texture ?? source.texture ?? drawn.texture,
    origin: "chosen",
  };
}

/**
 * Migration of a v1 `avatar` value (BottoCore's `BotLook.migrate`): the look
 * it deliberately chose (`origin: "migrated"`), or undefined when it chose
 * none (automatic, Blobatar, an invalid or future recipe, an unknown shape),
 * which then gets a roll. A `botto-path:1:` recipe that decodes to a catalog
 * definition maps back to that catalog id. Colours drop alpha, round to
 * `#rrggbb`, and a v1 preset snaps to the nearest v2 swatch.
 */
export function migrateLook(avatar: unknown, validate?: ValidateDefinition): BotLook | undefined {
  if (!object(avatar) || avatar["custom"] !== true || typeof avatar["shape"] !== "string") return undefined;
  const old = avatar["shape"];
  const legacy: Record<string, string> = data.legacy.shapes;
  let entry = catalogShape(legacy[old]);
  let definition = entry?.definition;
  const recipe = decodeRecipe(old);
  if (recipe) {
    const validated = validate ? structural(validate(recipe)) : recipe;
    if (!validated) return undefined;
    const match = catalogShape(recipe.id);
    if (match && sameDefinition(match.definition, recipe)) entry = match;
    definition = entry?.definition ?? validated;
  }
  if (!definition) return undefined;
  const parsed = typeof avatar["color"] === "string" ? parseColor(avatar["color"]) : undefined;
  const hex = parsed && (preset(parsed) ?? colorHex(parsed)).slice(0, 7);
  const swatchHex = hex && preset(parseHex(hex)!);
  return {
    v: 2, shape: entry?.id ?? "custom", definition,
    color: swatchHex ? nearestSwatch(swatchHex) : hex ?? entry?.color ?? signature.color,
    texture: "flat", mood: avatar["expression"] === "happy" ? "happy" : "neutral", origin: "migrated",
  };
}

/** The v1 `avatar` fields a look writes for clients without look v2: the drawn definition as a recipe, in its colour. */
export interface AvatarMirror {
  readonly shape: string;
  readonly color: string;
  readonly custom: true;
  readonly imageKind: "shape";
}

export function mirrorV1(look: BotLook, definition: AvatarDefinition): AvatarMirror {
  return { shape: encodeRecipe(definition), color: displayColor(look), custom: true, imageKind: "shape" };
}

/** ADR 0011's `botto-path:1:` recipe, as BottoCore's `BotAvatarGeometry.recipe` writes it. */
export function encodeRecipe(definition: AvatarDefinition): string {
  if (!structural(definition)) throw new TypeError("Invalid avatar definition.");
  const bytes = new runtime.TextEncoder().encode(definitionJSON(definition));
  return prefix + runtime.btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
/** Undefined for anything that isn't a well-formed `botto-path:1:` recipe of a structurally valid definition. */
export function decodeRecipe(raw: string | undefined): AvatarDefinition | undefined {
  if (!raw?.startsWith(prefix) || raw.length > 11_000) return undefined;
  const payload = raw.slice(prefix.length);
  if (!payload || /[^A-Za-z0-9_-]/.test(payload)) return undefined;
  try {
    const binary = runtime.atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
    if (binary.length > 8192) return undefined;
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return structural(JSON.parse(new runtime.TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    return undefined;
  }
}

/**
 * BottoCore's `prepareLook`: checks a look someone asks to save and returns
 * what to write, or undefined when it can't be saved (the service rejects
 * with `invalid`). A catalog shape must carry exactly its catalog
 * definition; any other shape's definition must pass `validate`. The colour
 * must be `#rrggbb` (it is lowercased), the texture a shipped one or the one
 * already stored, and the origin `random` or `chosen`.
 */
export function prepareLook(
  look: BotLook,
  stored: BotLook | undefined,
  validate?: ValidateDefinition,
): { readonly look: BotLook; readonly mirror: AvatarMirror } | undefined {
  const source = readLook(look);
  if (!source?.definition || !validHex(source.color)) return undefined;
  if (source.origin !== "random" && source.origin !== "chosen") return undefined;
  const keepsTexture = stored && stored.texture === source.texture;
  if (!keepsTexture && !textureIds.some((id) => id === source.texture)) return undefined;
  const entry = catalogShape(source.shape);
  if (entry && !sameDefinition(entry.definition, source.definition)) return undefined;
  const definition = entry?.definition ?? checked(source.definition, validate);
  if (!definition) return undefined;
  const saved = { ...source, definition, color: source.color.toLowerCase(), texture: source.texture ?? "flat" };
  return { look: saved, mirror: mirrorV1(saved, definition) };
}

/**
 * The `bot.json` values after saving `look`: the stored `look` object with
 * the look's fields replaced and unknown keys kept, and the stored `avatar`
 * with the mirror's four keys replaced and its other keys kept.
 */
export function mergeLook(
  stored: { readonly look?: unknown; readonly avatar?: unknown },
  look: BotLook,
  mirror: AvatarMirror,
): { readonly look: Record<string, unknown>; readonly avatar: Record<string, unknown> } {
  const previous = object(stored.look) ? { ...stored.look } : {};
  for (const key of ["v", "shape", "definition", "color", "texture", "mood", "origin"]) delete previous[key];
  const avatar = object(stored.avatar) ? stored.avatar : {};
  return { look: { ...look, ...previous }, avatar: { ...avatar, ...mirror } };
}

export type { LookOrigin };

const prefix = "botto-path:1:";
const weightedTextures = textureIds.flatMap((id) => Array<TextureId>(data.random.textureWeights[id]).fill(id));

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keys(value: unknown, names: readonly string[]): value is Record<string, unknown> {
  return object(value) && Object.keys(value).length === names.length && names.every((key) => Object.hasOwn(value, key));
}

function structural(value: unknown): AvatarDefinition | undefined {
  if (!keys(value, ["version", "id", "name", "body", "eyes"])) return undefined;
  const { version, id, name, body, eyes } = value;
  if (version !== 1 || typeof id !== "string" || typeof name !== "string" ||
      !keys(body, ["path"]) || typeof body["path"] !== "string" ||
      !keys(eyes, ["x", "y", "spacing", "scale"]) || !Object.values(eyes).every(Number.isFinite)) return undefined;
  const encoder = new runtime.TextEncoder();
  if (body["path"].length > 6000 || encoder.encode(body["path"]).length > 6000 ||
      id.length + name.length > 8192) return undefined;
  const definition = value as unknown as AvatarDefinition;
  return encoder.encode(definitionJSON(definition)).length <= 8192 ? definition : undefined;
}

function checked(value: unknown, validate?: ValidateDefinition): AvatarDefinition | undefined {
  const definition = structural(value);
  if (!definition || !validate) return definition;
  try {
    return structural(validate(definition));
  } catch {
    return undefined;
  }
}

// Recipe JSON uses sorted keys at every level, including the eye coordinates.
function definitionJSON({ body, eyes, id, name, version }: AvatarDefinition): string {
  const eyeJSON = (["scale", "spacing", "x", "y"] as const).map((key) => `"${key}":${swiftNumber(eyes[key])}`).join(",");
  return `{"body":{"path":${JSON.stringify(body.path)}},"eyes":{${eyeJSON}},"id":${JSON.stringify(id)},"name":${JSON.stringify(name)},"version":${version}}`;
}

// Foundation and JavaScript choose scientific notation at different magnitudes.
function swiftNumber(value: number): string {
  if (Object.is(value, -0)) return "-0";
  const magnitude = Math.abs(value);
  if (magnitude === 0 || (magnitude >= 1e-4 && magnitude < 1e16)) return String(value);
  return value.toExponential().replace(/e([+-])(\d)$/, (_, sign, digit) => `e${sign}0${digit}`);
}

function sameDefinition(left: AvatarDefinition, right: AvatarDefinition): boolean {
  return definitionJSON(left) === definitionJSON(right);
}

function validHex(value: unknown): value is string {
  return typeof value === "string" && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value);
}

function displayColor(look: BotLook): string {
  return validHex(look.color) ? look.color.toLowerCase() : (catalogShape(look.shape) ?? signature).color;
}

type RGBA = readonly [number, number, number, number];
const named: Record<string, string> = {
  black: "#000000", silver: "#c0c0c0", gray: "#808080", grey: "#808080", white: "#ffffff",
  maroon: "#800000", red: "#ff0000", purple: "#800080", fuchsia: "#ff00ff", magenta: "#ff00ff",
  green: "#008000", lime: "#00ff00", olive: "#808000", yellow: "#ffff00", navy: "#000080",
  blue: "#0000ff", teal: "#008080", aqua: "#00ffff", cyan: "#00ffff", orange: "#ffa500",
  rebeccapurple: "#663399", transparent: "#00000000",
};

function parseHex(text: string): RGBA | undefined {
  let digits = text.slice(1);
  if (![3, 4, 6, 8].includes(digits.length) || /[^0-9a-f]/.test(digits)) return undefined;
  if (digits.length < 5) digits = digits.replace(/./g, "$&$&");
  const byte = (offset: number) => parseInt(digits.slice(offset, offset + 2), 16) / 255;
  return [byte(0), byte(2), byte(4), digits.length === 8 ? byte(6) : 1];
}

function colorHex(rgba: RGBA): string {
  return "#" + rgba.slice(0, rgba[3] < 1 ? 4 : 3).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

const trim = (s: string) => s.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, "");
function number(text: string): number {
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/.test(text) ? Number(text) : NaN;
}

function component(text: string, scale: number): number {
  const percent = text.endsWith("%");
  const maximum = percent ? 100 : scale;
  const value = number(percent ? text.slice(0, -1) : text);
  return Number.isFinite(value) ? Math.max(0, Math.min(value, maximum)) / maximum : NaN;
}

function hue(text: string): number {
  const periods = { turn: 1, grad: 400, rad: 2 * Math.PI, deg: 360 };
  for (const [unit, period] of Object.entries(periods)) {
    if (text.endsWith(unit)) return (number(text.slice(0, -unit.length)) % period) / period * 360;
  }
  return number(text) % 360;
}

function hsl(degrees: number, saturation: number, lightness: number, alpha: number): RGBA {
  const h = degrees < 0 ? degrees + 360 : degrees;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs((h / 60) % 2 - 1));
  const m = lightness - chroma / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g] = [chroma, x];
  else if (h < 120) [r, g] = [x, chroma];
  else if (h < 180) [g, b] = [chroma, x];
  else if (h < 240) [g, b] = [x, chroma];
  else if (h < 300) [r, b] = [x, chroma];
  else [r, b] = [chroma, x];
  return [r + m, g + m, b + m, alpha];
}

function parseColor(source: string): RGBA | undefined {
  if (source.length > 512 || /[^\x00-\x7f]/.test(source)) return undefined;
  const text = trim(source).toLowerCase();
  if (text.startsWith("#")) return parseHex(text);
  if (Object.hasOwn(named, text)) return parseHex(named[text]!);
  const match = /^(rgba?|hsla?)\(([\s\S]*)\)$/.exec(text);
  if (!match) return undefined;
  const body = match[2]!;
  const legacy = body.includes(",");
  const parts = body.split(legacy ? "," : "/").map(trim);
  if (legacy && (body.includes("/") || parts.length < 3 || parts.length > 4)) return undefined;
  if (!legacy && parts.length > 2) return undefined;
  const channels = legacy ? parts.slice(0, 3) : parts[0]!.split(/[ \t\n\r\f]+/);
  if (channels.length !== 3) return undefined;
  const [r, g, b] = channels as [string, string, string];
  const token = parts[legacy ? 3 : 1];
  const alpha = token === undefined ? 1 : component(token, 1);
  let result: RGBA;
  if (match[1]!.startsWith("rgb")) {
    if (legacy && new Set(channels.map((c) => c.endsWith("%"))).size > 1) return undefined;
    result = [component(r, 255), component(g, 255), component(b, 255), alpha];
  } else {
    const degrees = hue(r);
    if (!Number.isFinite(degrees) || !g.endsWith("%") || !b.endsWith("%")) return undefined;
    result = hsl(degrees, component(g, 1), component(b, 1), alpha);
  }
  return result.every(Number.isFinite) ? result : undefined;
}

const oldPalette = [
  "#ef4444", "#f97316", "#facc15", "#84cc16", "#22c55e", "#34d399",
  "#14b8a6", "#38bdf8", "#6366f1", "#8b5cf6", "#d946ef", "#ec4899",
];
const presets = oldPalette.flatMap((hex, i) => {
  const shared = parseColor(`hsl(${i * 30} 68% 58%)`)!;
  return [shared, parseHex(colorHex(shared))!, parseHex(hex)!].map((rgba) => ({ rgba, hex }));
});
presets.push({ rgba: parseHex("#f59e0b")!, hex: oldPalette[2]! });

// At these nonnegative channel values, the binary exponent determines the distance to the next Double.
function ulp(value: number): number {
  return Math.max(Number.MIN_VALUE, 2 ** (Math.floor(Math.log2(value)) - 52));
}

function preset(color: RGBA): string | undefined {
  if (color[3] !== 1) return undefined;
  return presets.find(({ rgba }) => rgba.every((c, i) => {
    const other = color[i]!;
    return Math.abs(c - other) <= 4 * Math.max(ulp(c), ulp(other));
  }))?.hex;
}

function oklab(hex: string): readonly number[] {
  const linear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const rgb = parseHex(hex)!;
  const r = linear(rgb[0]), g = linear(rgb[1]), b = linear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function nearestSwatch(hex: string): string {
  const point = oklab(hex);
  let nearest = signature.color;
  let best = Infinity;
  for (const swatch of palette) {
    const distance = oklab(swatch.hex).reduce((sum, c, i) => sum + (point[i]! - c) ** 2, 0);
    if (distance < best) {
      best = distance;
      nearest = swatch.hex;
    }
  }
  return nearest;
}
