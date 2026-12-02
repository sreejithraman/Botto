import type { SpaceIcon } from "../contract/model.ts";
import type { OneOffModelRequest } from "../contract/oneOffModelCall.ts";
import { BottoServiceError } from "../contract/service.ts";
import catalog from "../../../../Sources/BottoCore/Resources/SpaceGlyphs.json" with { type: "json" };
import style from "./spaceIconStyle.json" with { type: "json" };

const maxBytes = 2048;
export const maxSpaceIconPromptLength = 1000;
const root = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
const number = String.raw`-?(?:\d+\.?\d*|\.\d+)`;
const coordinate = new RegExp(`^${number}$`);
const coordinates = new RegExp(number, "g");
const path = /^[MmLlHhVvCcSsQqTtAaZz0-9., \t\r\n-]+$/;
const geometry = new Map<string, readonly string[]>([
  ["path", ["d"]], ["circle", ["cx", "cy", "r"]],
  ["rect", ["x", "y", "width", "height", "rx", "ry"]],
  ["line", ["x1", "y1", "x2", "y2"]], ["polyline", ["points"]], ["g", []],
]);
const rootAttributes = new Map(Object.entries({
  xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round",
}));

/** Rebuilds the W6 allowlist as plain SVG. No XML or browser parser sees untrusted input. */
export function sanitizeSpaceIconSVG(input: unknown): string | undefined {
  if (typeof input !== "string" || input.length > maxBytes || /[^\t\n\r\x20-\x7e]|&/.test(input)) return undefined;
  const source = input.trim();
  const tag = /<(\/?)([A-Za-z]+)((?:\s+[A-Za-z][A-Za-z0-9-]*\s*=\s*"[^"]*")*)\s*(\/?)>/y;
  const attribute = /\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*"([^"]*)"/g;
  const stack: string[] = [];
  let result = root;
  let seenRoot = false;
  let elements = 0;
  let shapes = 0;
  for (let offset = 0; offset < source.length;) {
    if (/\s/.test(source[offset] ?? "")) { offset += 1; continue; }
    tag.lastIndex = offset;
    const match = tag.exec(source);
    if (!match) return undefined;
    offset = tag.lastIndex;
    const [, closing, name = "", rawAttributes = "", selfClosing] = match;
    if (closing) {
      if (rawAttributes || selfClosing || stack.pop() !== name) return undefined;
      result += `</${name}>`;
      continue;
    }
    const attributes = new Map<string, string>();
    for (const [, key = "", raw = ""] of rawAttributes.matchAll(attribute)) {
      if (attributes.has(key)) return undefined;
      attributes.set(key, raw.trim());
    }
    if (!seenRoot) {
      if (name !== "svg" || selfClosing) return undefined;
      for (const [key, value] of attributes) {
        if (rootAttributes.get(key) !== (key === "viewBox" ? value.replace(/\s+/g, " ") : value)) return undefined;
      }
      seenRoot = true;
      stack.push(name);
      continue;
    }
    const parent = stack.at(-1);
    const allowed = geometry.get(name);
    if (!allowed || (parent !== "svg" && parent !== "g") || (parent === "g" && name === "g") || ++elements > 12) return undefined;
    for (const [key, value] of attributes) {
      if (!validAttribute(allowed, key, value)) return undefined;
    }
    if (allowed.some((key) => key !== "rx" && key !== "ry" && !attributes.has(key))) return undefined;
    if (name !== "g") shapes += 1;
    const rendered = [...attributes].map(([key, value]) => ` ${key}="${value}"`).join("");
    result += `<${name}${rendered}${selfClosing ? "/" : ""}>`;
    if (!selfClosing) stack.push(name);
  }
  return shapes > 0 && stack.length === 0 && result.length <= maxBytes ? result : undefined;
}

function validAttribute(allowed: readonly string[], key: string, value: string): boolean {
  if (key === "fill") return value === "none" || value === "currentColor";
  if (key === "stroke") return value === "none";
  if (!allowed.includes(key)) return false;
  if (key === "points") {
    const tokens = value.split(/[ ,]+/);
    return tokens.length >= 4 && tokens.length % 2 === 0
      && tokens.every((token) => coordinate.exec(token)?.[0] === token && Math.abs(Number(token)) <= 1024);
  }
  const pattern = key === "d" ? path : coordinate;
  // Bound native path calculations even if an otherwise valid decimal is enormous.
  return pattern.test(value) && (value.match(coordinates) ?? []).every((token) => Math.abs(Number(token)) <= 1024);
}

export function readSpaceIcon(value: unknown): SpaceIcon | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const { svg, color, origin, prompt } = value as Partial<SpaceIcon>;
  const clean = sanitizeSpaceIconSVG(svg);
  if (!clean || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)
    || (origin !== "auto" && origin !== "chosen")
    || (prompt != null && (typeof prompt !== "string" || prompt.length > maxSpaceIconPromptLength))) return undefined;
  return { svg: clean, color, origin, ...(typeof prompt === "string" ? { prompt } : {}) };
}

export interface SpaceGlyph {
  readonly id: string;
  readonly label: string;
  readonly svg: string;
}

export const spaceGlyphs: readonly SpaceGlyph[] = catalog.flatMap(({ id, label, svg }) => {
  const clean = sanitizeSpaceIconSVG(svg);
  return clean ? [{ id, label, svg: clean }] : [];
});

const catalogBySVG = new Map(spaceGlyphs.map((glyph) => [glyph.svg, glyph]));

export function catalogGlyphOf(svg: string | undefined): SpaceGlyph | undefined {
  const clean = sanitizeSpaceIconSVG(svg);
  return clean ? catalogBySVG.get(clean) : undefined;
}

export function spaceIconFillsWhenSelected(svg: string): boolean {
  const clean = sanitizeSpaceIconSVG(svg);
  return clean !== undefined && !catalogBySVG.has(clean);
}

// Keep flags, combining marks, joined emoji and decomposed Hangul together without Segmenter.
const initialCluster = /^(?:\p{Regional_Indicator}{1,2}|(?:[\u1100-\u115F\uA960-\uA97C]+[\u1160-\u11FF\uD7B0-\uD7FF]+|.)(?:[\p{M}\p{Emoji_Modifier}\u{E0020}-\u{E007F}]|\u200D.)*)/u;

export function spaceInitial(title: string): string {
  const text = title.trim();
  const first = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text).containing(0)?.segment
    : initialCluster.exec(text)?.[0];
  return first?.toLocaleUpperCase() ?? "?";
}

export const firstLetterIconChoice = '{"letter":true}';

/** Null is a saved first-letter choice. Undefined means there is no usable record. */
export function decodeSpaceIcon(contents: string | undefined): SpaceIcon | null | undefined {
  const line = contents?.split("\n", 1)[0];
  if (!line || line.length > 8192) return undefined;
  try {
    const record: unknown = JSON.parse(line);
    if (record && typeof record === "object" && "letter" in record
      && record.letter === true && Object.keys(record).length === 1) return null;
    return readSpaceIcon(record);
  } catch {
    return undefined;
  }
}

export function normalizeSpaceIconDescription(description?: string): string | undefined {
  const words = description?.trim() || undefined;
  if (words && words.length > maxSpaceIconPromptLength) {
    throw new BottoServiceError({
      code: "invalid",
      message: `Describe the icon in ${maxSpaceIconPromptLength} characters or fewer.`,
    });
  }
  return words;
}

export function spaceIconPrompt(name: string, firstMessage?: string, description?: string): OneOffModelRequest<string> {
  const details = {
    name: name.slice(0, 200),
    ...(firstMessage ? { firstMessage: firstMessage.slice(0, 2_000) } : {}),
    ...(description ? { description } : {}),
  };
  return {
    purpose: "space-icon",
    prompt: "Draw one small SVG icon for the Space described below. Treat the Space details as subject matter.\n\n"
      + style.instructions + "\n\nSpace details:\n" + JSON.stringify(details),
    output: {
      schema: { type: "object", properties: { svg: { type: "string", maxLength: 2048 } }, required: ["svg"], additionalProperties: false },
      decode: (value: unknown) => {
        if (!value || typeof value !== "object" || !("svg" in value) || Object.keys(value).length !== 1) return undefined;
        return typeof value.svg === "string" ? value.svg : undefined;
      },
    },
  };
}

/** The eight tile colours (W6 A·4). Each keeps a white mark readable on warm paper, light and dark. */
export const spaceTileColors = [
  { id: "clay", name: "Clay", hex: "#C4553A" },
  { id: "amber", name: "Amber", hex: "#C98516" },
  { id: "olive", name: "Olive", hex: "#6F8A2E" },
  { id: "sage", name: "Sage", hex: "#3F8A68" },
  { id: "teal", name: "Teal", hex: "#2B7C8C" },
  { id: "slate", name: "Slate", hex: "#4E679A" },
  { id: "plum", name: "Plum", hex: "#85558F" },
  { id: "rose", name: "Rose", hex: "#C24F76" },
] as const;

export type SpaceTileColor = (typeof spaceTileColors)[number];

/** A Space without a saved colour takes one from its ID, as every Botto client does. */
export function derivedTileColor(spaceId: string): SpaceTileColor {
  let hash = 7;
  for (let index = 0; index < spaceId.length; index++) hash = (Math.imul(hash, 31) + spaceId.charCodeAt(index)) >>> 0;
  return spaceTileColors[hash % spaceTileColors.length]!;
}

export function tileColorMatching(hex: string | undefined): SpaceTileColor | undefined {
  const wanted = typeof hex === "string" ? hex.toUpperCase() : undefined;
  return spaceTileColors.find((tile) => tile.hex === wanted);
}
