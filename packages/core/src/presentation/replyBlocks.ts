/**
 * An assistant reply, cut into the blocks it renders as. A port of BottoCore's
 * `ReplyContent` (Sources/BottoCore/ReplyContent.swift): contiguous Markdown
 * stays prose; complete fences become code, or a preview when labelled `html`,
 * `htm` or `svg` (`mermaid` too, which Botto Desktop shows as code); a
 * standalone `::preview{file="…"}` line names a file to preview. The message's
 * text is never rewritten: joining every block's `raw` gives it back.
 */
import { fromMarkdown } from "mdast-util-from-markdown";

import type { Attachment, Message } from "../contract/index.ts";
import { runtime } from "../runtime.ts";
import { attachmentFor, localPath } from "./references.ts";

export type PreviewFormat = "html" | "svg" | "mermaid";

/** HTML and SVG fences preview up to 128 KiB of UTF-8, Mermaid up to 16 KiB. Larger ones stay code. */
export function previewByteLimit(format: PreviewFormat): number {
  return format === "mermaid" ? 16_384 : 131_072;
}

export interface FilePreviewDirective {
  readonly attachment: Attachment;
  /** A starting height in points, 120 to 1200. */
  readonly height?: number;
}

export type ReplyBlock = {
  /** Where the block starts in the message, stable while more streaming text arrives. */
  readonly id: number;
  /** Markdown or fence contents, without the fence lines. */
  readonly source: string;
  /** The exact slice of the message, delimiters and line endings included. */
  readonly raw: string;
  readonly isComplete: boolean;
} & (
  | { readonly kind: "text" }
  | { readonly kind: "code"; readonly language?: string }
  | { readonly kind: "preview"; readonly format: PreviewFormat }
  | { readonly kind: "file"; readonly file: FilePreviewDirective }
);

/**
 * The blocks of a message. Only assistant replies parse; every other role is
 * one text block. While streaming, an unclosed fence stays code. A file
 * directive waits (`isComplete` false) until files are settled: by default
 * when the reply stops streaming, but a caller whose conversation is still
 * working says so, since a later tool row may still be writing the file.
 */
export function replyBlocks(
  message: Pick<Message, "role" | "text">,
  isStreaming = false,
  filesSettled = !isStreaming,
): readonly ReplyBlock[] {
  if (message.role !== "assistant") {
    return message.text ? [{ id: 0, kind: "text", source: message.text, raw: message.text, isComplete: true }] : [];
  }
  return parse(message.text, isStreaming, filesSettled);
}

interface Fence {
  readonly marker: string;
  readonly count: number;
  readonly language?: string;
}

function parse(text: string, isStreaming: boolean, filesSettled: boolean): readonly ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  const code = codeRegions(text);
  let offset = 0;
  let textStart = 0;
  let opened: { readonly fence: Fence; readonly start: number; readonly contentStart: number } | undefined;
  const appendText = (end: number) => {
    if (end <= textStart) return;
    const value = text.slice(textStart, end);
    blocks.push({ id: textStart, kind: "text", source: value, raw: value, isComplete: true });
  };
  while (offset < text.length) {
    const lineStart = offset;
    while (offset < text.length && text[offset] !== "\n" && text[offset] !== "\r") offset += 1;
    const lineEnd = offset;
    if (offset < text.length) {
      if (text[offset] === "\r" && text[offset + 1] === "\n") offset += 1;
      offset += 1;
    }
    const line = text.slice(lineStart, lineEnd);
    const markerOffset = lineStart + (/^ */u.exec(line)?.[0].length ?? 0);
    if (opened) {
      if (closes(line, opened.fence) && (!isStreaming || offset > lineEnd)) {
        const source = text.slice(opened.contentStart, lineStart);
        const { language } = opened.fence;
        const named = language === "htm" ? "html" : language;
        const format =
          (named === "html" || named === "svg" || named === "mermaid") &&
          new runtime.TextEncoder().encode(source).byteLength <= previewByteLimit(named)
            ? named
            : undefined;
        const raw = text.slice(opened.start, offset);
        blocks.push(
          format
            ? { id: opened.start, kind: "preview", format, source, raw, isComplete: true }
            : { id: opened.start, kind: "code", ...(language ? { language } : {}), source, raw, isComplete: true },
        );
        opened = undefined;
        textStart = offset;
      }
    } else if (!code.fences.some((range) => inside(range, markerOffset)) && opens(line)) {
      appendText(lineStart);
      opened = { fence: opens(line)!, start: lineStart, contentStart: offset };
    } else if (!code.directives.some((range) => inside(range, markerOffset))) {
      const file = directive(line);
      if (file) {
        appendText(lineStart);
        blocks.push({ id: lineStart, kind: "file", file, source: line, raw: text.slice(lineStart, offset), isComplete: filesSettled });
        textStart = offset;
      }
    }
  }
  if (opened) {
    const { language } = opened.fence;
    blocks.push({
      id: opened.start,
      kind: "code",
      ...(language ? { language } : {}),
      source: text.slice(opened.contentStart),
      raw: text.slice(opened.start),
      isComplete: false,
    });
  } else {
    appendText(text.length);
  }
  return blocks;
}

type MarkdownRoot = ReturnType<typeof fromMarkdown>;
type MarkdownNode = MarkdownRoot | MarkdownRoot["children"][number];

type Range = readonly [start: number, end: number];
const inside = ([start, end]: Range, offset: number) => offset >= start && offset < end;

/**
 * Inline and nested code, where a directive is only an example. Nested fences
 * (in a list or quote) also can't open a top-level fence. Markdown's grammar
 * decides what is code, as Foundation's does for BottoCore.
 */
function codeRegions(text: string): { readonly directives: readonly Range[]; readonly fences: readonly Range[] } {
  if (!text.includes("::preview{")) return { directives: [], fences: [] };
  const directives: Range[] = [];
  const fences: Range[] = [];
  const visit = (node: MarkdownNode, depth: number) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if ((node.type === "inlineCode" || node.type === "code") && start !== undefined && end !== undefined) {
      directives.push([start, end]);
      if (node.type === "inlineCode" || depth > 1) fences.push([start, end]);
    }
    if ("children" in node) {
      for (const child of node.children) visit(child, depth + 1);
    }
  };
  try {
    visit(fromMarkdown(text), 0);
  } catch {
    return { directives: [[0, text.length]], fences: [] };
  }
  return { directives, fences };
}

function unindented(line: string): string | undefined {
  const spaces = /^ */u.exec(line)?.[0].length ?? 0;
  return spaces <= 3 ? line.slice(spaces) : undefined;
}

function opens(line: string): Fence | undefined {
  const rest = unindented(line);
  const marker = rest?.[0];
  if (rest === undefined || (marker !== "`" && marker !== "~")) return undefined;
  const count = rest.length - rest.replace(marker === "`" ? /^`+/u : /^~+/u, "").length;
  if (count < 3) return undefined;
  const info = rest.slice(count);
  if (marker === "`" && info.includes("`")) return undefined;
  const language = info.trim().split(/\s+/u)[0]?.toLowerCase();
  return language ? { marker, count, language } : { marker, count };
}

function closes(line: string, fence: Fence): boolean {
  const rest = unindented(line);
  if (rest === undefined) return false;
  let count = 0;
  while (rest[count] === fence.marker) count += 1;
  return count >= fence.count && /^[ \t]*$/u.test(rest.slice(count));
}

const directiveLine = /^ {0,3}::preview\{([^{}\r\n]{0,2048})\}[ \t]*$/u;
const attributePair = /^([A-Za-z][A-Za-z0-9_-]{0,63})=(?:"([^"\r\n]*)"|'([^'\r\n]*)')/u;

/** `::preview{file="report.html" height="360"}`. A malformed directive stays readable source. */
function directive(line: string): FilePreviewDirective | undefined {
  if (!line.includes("::preview{")) return undefined;
  const body = directiveLine.exec(line)?.[1];
  if (body === undefined) return undefined;
  const attributes = new Map<string, string>();
  let remaining = body;
  while (remaining) {
    remaining = remaining.replace(/^[ \t]+/u, "");
    if (!remaining) break;
    const pair = attributePair.exec(remaining);
    if (!pair) return undefined;
    attributes.set((pair[1] ?? "").toLowerCase(), pair[2] ?? pair[3] ?? "");
    remaining = remaining.slice(pair[0].length);
  }
  const raw = attributes.get("file");
  const path = raw === undefined ? undefined : localPath(raw, { relative: true, bareRelative: true });
  if (path === undefined) return undefined;
  const heightText = attributes.get("height") ?? "";
  // Swift's Int(_:) reads a 64-bit integer; anything longer is no height at all.
  const height = /^[+-]?\d+$/u.test(heightText) && BigInt.asIntN(64, BigInt(heightText)) === BigInt(heightText) ? Number(heightText) : Number.NaN;
  const attachment = attachmentFor(path);
  return Number.isFinite(height) ? { attachment, height: Math.min(1200, Math.max(120, height)) } : { attachment };
}
