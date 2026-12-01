// Sanitizer for agent-drawn Space icons (PROTOTYPE, W6-D5 option d).
// Parses nothing as HTML: it tokenizes the SVG text itself, rebuilds a fresh
// document from allowlisted parts, and rejects (never repairs) anything else.
// Output is a string safe to inline: only these elements and attributes survive,
// every value is checked against a pattern, and the root is fixed.

export const MAX_BYTES = 2048;
const MAX_ELEMENTS = 12;
const MAX_DEPTH = 2; // svg > g > shape

const NUM = String.raw`-?(?:\d+\.?\d*|\.\d+)`;
const num = new RegExp(`^${NUM}$`);
const points = new RegExp(`^(?:${NUM}[ ,]+${NUM}[ ,]*)+$`);
// Path data: commands and numbers only. No letters outside the SVG command set.
const pathData = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const fill = /^(?:none|currentColor)$/;

const SHAPES = {
  path: { d: pathData },
  circle: { cx: num, cy: num, r: num },
  rect: { x: num, y: num, width: num, height: num, rx: num, ry: num },
  line: { x1: num, y1: num, x2: num, y2: num },
  polyline: { points },
  g: {},
};
const COMMON = { fill, stroke: /^none$/ }; // stroke="none" only, for solid dots

const ROOT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ' +
  'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';

const TAG = /<\s*(\/?)\s*([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+\s*=\s*"[^"]*")*)\s*(\/?)\s*>/y;
const ATTR = /\s+([^\s=/>]+)\s*=\s*"([^"]*)"/g;

export class IconRejected extends Error {}

const reject = (why) => {
  throw new IconRejected(why);
};

/** Returns a clean SVG string or throws IconRejected with the reason. */
export function sanitizeIcon(input) {
  if (typeof input !== 'string') reject('not text');
  const text = input.trim();
  if (new TextEncoder().encode(text).length > MAX_BYTES) reject(`over ${MAX_BYTES} bytes`);
  if (/<!|<\?|&/.test(text)) reject('comments, doctype, entities or processing instructions');

  const out = [];
  const stack = [];
  let count = 0;
  let pos = 0;
  let sawRoot = false;

  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    if (lt === -1) {
      if (text.slice(pos).trim()) reject('text outside tags');
      break;
    }
    if (text.slice(pos, lt).trim()) reject('text content');
    TAG.lastIndex = lt;
    const m = TAG.exec(text);
    if (!m) reject(`unparseable tag at ${lt}`);
    pos = TAG.lastIndex;
    const [, closing, rawName, rawAttrs, selfClosing] = m;
    const name = rawName.toLowerCase();

    if (closing) {
      if (stack.pop() !== name) reject(`mismatched </${name}>`);
      if (name !== 'svg') out.push(`</${name}>`);
      continue;
    }

    if (!sawRoot) {
      if (name !== 'svg') reject('root must be <svg>');
      // Root attributes are discarded; the fixed root replaces them.
      const vb = /\sviewBox\s*=\s*"([^"]*)"/.exec(rawAttrs);
      if (vb && vb[1].trim().replace(/\s+/g, ' ') !== '0 0 24 24') reject('viewBox must be 0 0 24 24');
      sawRoot = true;
      if (selfClosing) reject('empty icon');
      stack.push('svg');
      continue;
    }
    if (stack.length === 0) reject('content after </svg>');

    const allowed = SHAPES[name];
    if (!allowed) reject(`element <${name}> not allowed`);
    if (++count > MAX_ELEMENTS) reject(`more than ${MAX_ELEMENTS} elements`);
    if (stack.length > MAX_DEPTH) reject('nested too deep');
    if (stack.at(-1) !== 'svg' && stack.at(-1) !== 'g') reject(`<${name}> inside <${stack.at(-1)}>`);

    const attrs = [];
    const seen = new Set();
    for (const [, rawKey, value] of rawAttrs.matchAll(ATTR)) {
      const key = rawKey; // case-sensitive on purpose: viewBox-style tricks fail closed
      const pattern = allowed[key] ?? COMMON[key];
      if (!pattern) reject(`attribute ${key} on <${name}> not allowed`);
      if (seen.has(key)) reject(`duplicate ${key}`);
      seen.add(key);
      if (!pattern.test(value.trim())) reject(`bad ${key}="${value.slice(0, 40)}"`);
      attrs.push(` ${key}="${value.trim()}"`);
    }
    if (name !== 'g' && Object.keys(allowed).some((k) => k !== 'rx' && k !== 'ry' && !seen.has(k))) {
      reject(`<${name}> missing geometry`);
    }

    out.push(`<${name}${attrs.join('')}${selfClosing ? '/>' : '>'}`);
    if (!selfClosing) stack.push(name);
  }

  if (!sawRoot) reject('no <svg>');
  if (stack.length) reject('unclosed tags');
  if (count === 0) reject('empty icon');
  return `${ROOT}${out.join('')}</svg>`;
}

/** Pulls the first <svg>…</svg> out of a model reply (which may wrap it in a code fence). */
export function extractSvg(reply) {
  const m = /<svg\b[\s\S]*?<\/svg>/i.exec(reply ?? '');
  return m ? m[0] : null;
}
