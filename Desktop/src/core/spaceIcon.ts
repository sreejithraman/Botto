import type { SpaceIcon } from "../contract/model.ts";

const maxBytes = 2048;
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
    || (prompt != null && (typeof prompt !== "string" || prompt.length > 1000))) return undefined;
  return { svg: clean, color, origin, ...(typeof prompt === "string" ? { prompt } : {}) };
}

export function decodeSpaceIcon(contents: string | undefined): SpaceIcon | undefined {
  const line = contents?.split("\n", 1)[0];
  if (!line || line.length > 8192) return undefined;
  try { return readSpaceIcon(JSON.parse(line)); } catch { return undefined; }
}
