import { parseReplyMarkdown } from "@botto/core/presentation";

type JsonValue =
  | { kind: "token"; raw: string }
  | { kind: "array"; items: JsonValue[] }
  | { kind: "object"; fields: Field[] };

interface Field {
  readonly key: string;
  readonly value: JsonValue;
}

interface DetailSection {
  readonly title?: string;
  readonly text: string;
  readonly format: "plain" | "markdown" | "json";
}

const contentKeys = new Set(["content", "text", "output", "result"]);
const maximumJsonBytes = 256 * 1024;
const maximumSectionDepth = 4;

function parse(text: string): JsonValue | undefined {
  const raw = text.trim();
  if (!(raw.startsWith("{") || raw.startsWith("[")) ||
      raw.length > maximumJsonBytes || new TextEncoder().encode(raw).length > maximumJsonBytes) return;

  // Validate strictly, then keep raw tokens for rendering. JSON.parse's result
  // would round large numbers and discard repeated keys from tool output.
  try {
    JSON.parse(raw);
    const tokens = raw.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/gu) ?? [];
    let index = 0;
    function read(depth: number): JsonValue {
      if (index >= tokens.length) throw new SyntaxError("Missing work details token");
      const token = tokens[index++];
      if (token === "{" || token === "[") {
        if (depth === 32) throw new RangeError("Work details nesting limit");
        const end = token === "{" ? "}" : "]";
        const fields: Field[] = [];
        const items: JsonValue[] = [];
        while (tokens[index] !== end) {
          if (token === "{") {
            const key = tokens[index];
            index += 2;
            fields.push({ key, value: read(depth + 1) });
          } else {
            items.push(read(depth + 1));
          }
          if (tokens[index] === ",") index++;
        }
        index++;
        return token === "{" ? { kind: "object", fields } : { kind: "array", items };
      }
      return { kind: "token", raw: token };
    }
    return read(0);
  } catch {
    return undefined;
  }
}

function pretty(value: JsonValue, depth = 0): string {
  if (value.kind === "token") return value.raw;
  const [opening, closing] = value.kind === "object" ? ["{", "}"] : ["[", "]"];
  const items = value.kind === "object"
    ? value.fields.map(({ key, value }) => `${key}: ${pretty(value, depth + 1)}`)
    : value.items.map((item) => pretty(item, depth + 1));
  if (items.length === 0) return opening + closing;
  const indent = "  ".repeat(depth);
  return `${opening}\n${indent}  ${items.join(`,\n${indent}  `)}\n${indent}${closing}`;
}

function decodedString(value: JsonValue): string | undefined {
  return value.kind === "token" && value.raw.startsWith('"') ? JSON.parse(value.raw) as string : undefined;
}

function collectSections(value: JsonValue, result: DetailSection[], title?: string, depth = 0) {
  if (value.kind !== "object" || depth === maximumSectionDepth) {
    result.push({ title, text: pretty(value), format: "json" });
    return;
  }
  const start = result.length;
  const metadata: Field[] = [];
  for (const field of value.fields) {
    const key = JSON.parse(field.key) as string;
    if (!contentKeys.has(key)) {
      metadata.push(field);
      continue;
    }
    const { value } = field;
    const name = key[0].toUpperCase() + key.slice(1);
    const heading = title ? `${title} · ${name}` : name;
    const decoded = decodedString(value);
    if (decoded !== undefined) {
      const nested = parse(decoded);
      if (nested) collectSections(nested, result, heading, depth + 1);
      else result.push({ title: heading, text: decoded, format: "markdown" });
    } else if (value.kind === "object") {
      collectSections(value, result, heading, depth + 1);
    } else if (key === "content" && value.kind === "array" && value.items.length > 0) {
      value.items.forEach((item, index) => collectSections(item, result, `${heading} · ${index + 1}`, depth + 1));
    } else {
      metadata.push(field);
    }
  }
  if (metadata.length > 0 || result.length === start) {
    result.push({ title: result.length > start ? "Details" : title, text: pretty({ kind: "object", fields: metadata }), format: "json" });
  }
}

function failures(value: JsonValue, depth = 0): string[] {
  if (depth === maximumSectionDepth || value.kind === "token") return [];
  if (value.kind === "array") return value.items.flatMap((item) => failures(item, depth + 1));
  return value.fields.flatMap(({ key, value }) => {
    const name = JSON.parse(key) as string;
    if (name === "error") {
      const text = (decodedString(value) ?? pretty(value)).trim();
      return text && !["null", "false", "{}", "[]"].includes(text) ? [`Error: ${text.slice(0, 160)}`] : [];
    }
    if (name === "exit_code" && value.kind === "token") {
      const code = decodedString(value) ?? value.raw;
      return code.trim() && !Number.isNaN(Number(code)) && Number(code) !== 0 ? [`Exit code: ${code}`] : [];
    }
    if (!contentKeys.has(name)) return [];
    const decoded = decodedString(value);
    return failures((decoded !== undefined ? parse(decoded) : undefined) ?? value, depth + 1);
  });
}

function markdownPreview(source: string): string {
  try {
    interface Node {
      readonly type: string;
      readonly value?: string;
      readonly alt?: string | null;
      readonly children?: readonly Node[];
    }
    function words(node: Node): string {
      return node.value ?? node.alt ?? node.children?.map(words).join(" ") ?? "";
    }
    return words(parseReplyMarkdown(source));
  } catch {
    return source;
  }
}

export function readWorkDetails(text: string) {
  const json = parse(text);
  const parts: DetailSection[] = [];
  if (json) collectSections(json, parts);
  else parts.push({ text, format: "plain" });
  const first = parts.find((part) => part.format !== "json" && part.text.trim()) ??
    parts.find((part) => part.text.trim());
  const excerpt = first?.text.trimStart().slice(0, 1024) ?? "";
  const summary = json ? failures(json).join(" · ") : "";
  const preview = first?.format === "markdown" ? markdownPreview(excerpt) : excerpt;
  return {
    sections: parts,
    preview: [summary, summary && first?.format === "json" ? "" : preview].filter(Boolean).join(" · ")
      .trim().replace(/\s+/gu, " ").slice(0, 240),
  };
}

/** Short, line-aligned native text runs. Keep the exact original for Copy. */
export function splitWorkDetails(text: string): string[] {
  const parts: string[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 512, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf("\n", end - 1);
      if (newline >= start) end = newline + 1;
      else if (/^[\uDC00-\uDFFF]$/u.test(text[end])) end--;
    }
    parts.push(text.slice(start, end));
    start = end;
  }
  return parts;
}
