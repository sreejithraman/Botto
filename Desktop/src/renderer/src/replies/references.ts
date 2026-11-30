// Syntax and delimiter handling adapted from Hermex TranscriptMedia.swift and FileReference.swift,
// revisions 47809f2cd1f07bcbe592ee8960cf9c63e88b734c and 1a12ab2b90d7459c96c45598936b671af412c04f,
// through BottoCore's ArtifactReferences.swift.
// Copyright (c) 2026 Uzair Ansar. MIT; see LICENSES/Hermex.txt.
/**
 * Files a reply names, found in its prose. A port of BottoCore's
 * `ArtifactReferences` (Sources/BottoCore/ArtifactReferences.swift), whose
 * syntax and delimiter handling are adapted from Hermex: explicit `MEDIA:` and
 * `@file:` references, local `file://` links, and Markdown links to explicit
 * host paths. Ordinary web links and code examples stay text.
 *
 * Paths are opaque host identities. Nothing here resolves or opens a file.
 * It reads the same fixtures as the Swift tests (Tests/BottoCoreTests/Fixtures/ArtifactReferences).
 */
import type { Attachment } from "../../../contract/model.ts";
import { mimeTypeOf } from "./fileKinds.ts";

/** `delivered` names an Output (`MEDIA:`, `@file:`); `referenced` names a Reference (links). */
export type Provenance = "delivered" | "referenced";

export interface FileReference {
  readonly attachment: Attachment;
  readonly provenance: Provenance;
  /** The reference's exact source, `text.slice(start, end)`. */
  readonly start: number;
  readonly end: number;
}

export type ReferencePart =
  | { readonly kind: "text"; readonly text: string }
  | ({ readonly kind: "file" } & FileReference);

const fenceStart = /^ {0,3}(?:`{3,}|~{3,})/u;
const newlines = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/u;
const isNewline = (character: string | undefined) => character !== undefined && newlines.test(character);
const isWhitespace = (character: string | undefined) => character !== undefined && /\s/u.test(character);

/** Splits prose into text and the files it names, in order. Joining every part's source gives `text` back. */
export function referenceParts(text: string): readonly ReferencePart[] {
  if (!text) return [];
  // The caller separates fenced blocks. An unexpected fence keeps everything as one paragraph of source.
  if (text.split(newlines).some((line) => (line.includes("```") || line.includes("~~~")) && fenceStart.test(line))) {
    return [{ kind: "text", text }];
  }
  const parts: ReferencePart[] = [];
  let cursor = 0;
  let textStart = 0;
  while (cursor < text.length) {
    const character = text[cursor];
    if (character === "\\") {
      const escaped = cursor + 1;
      if (escaped < text.length && text.startsWith("![", escaped)) {
        cursor = markdownLink(text, escaped).end;
      } else {
        cursor = escaped < text.length ? escaped + 1 : escaped;
      }
      continue;
    }
    if (character === "`") {
      cursor = codeEnd(text, cursor);
      continue;
    }
    const lineStart = lineStartOf(text, cursor);
    const indented = text.startsWith("    ", lineStart) || text[lineStart] === "\t";
    let found: { readonly path: string; readonly end: number; readonly provenance: Provenance } | undefined;
    if (!indented && (character === "[" || text.startsWith("![", cursor))) {
      const link = markdownLink(text, cursor);
      if (link.path === undefined) {
        cursor = link.end;
        continue;
      }
      found = { path: link.path, end: link.end, provenance: "referenced" };
    } else if (!indented && isBoundary(text, cursor)) {
      found = atFile(text, cursor, lineStart) ?? media(text, cursor) ?? fileURL(text, cursor);
    }
    if (found) {
      if (textStart < cursor) parts.push({ kind: "text", text: text.slice(textStart, cursor) });
      parts.push({ kind: "file", attachment: attachmentFor(found.path), provenance: found.provenance, start: cursor, end: found.end });
      cursor = found.end;
      textStart = cursor;
      continue;
    }
    // A malformed delimited MEDIA value may hold marker-like text; none of it becomes a shorter reference.
    if (text.startsWith("MEDIA:", cursor) && "\"'<`".includes(text[cursor + 6] ?? "x")) {
      cursor = nextNewline(text, cursor);
      continue;
    }
    cursor += 1;
  }
  if (textStart < text.length) parts.push({ kind: "text", text: text.slice(textStart) });
  return parts;
}

/** Just the files, in order. */
export function referencesIn(text: string): readonly FileReference[] {
  return referenceParts(text).filter((part): part is ReferencePart & { kind: "file" } => part.kind === "file");
}

function atFile(text: string, cursor: number, lineStart: number) {
  if (!text.startsWith("@file:", cursor) || !/^\s*$/u.test(text.slice(lineStart, cursor))) return undefined;
  const value = token(text, cursor + 6);
  if (!value || !/^[^\S\n\r\v\f\u0085\u2028\u2029]*$/u.test(text.slice(value.end, nextNewline(text, value.end)))) return undefined;
  const path = localPath(value.value, { relative: true, bareRelative: true });
  return path === undefined ? undefined : { path, end: value.end, provenance: "delivered" as const };
}

function media(text: string, cursor: number) {
  if (!text.startsWith("MEDIA:", cursor)) return undefined;
  const value = token(text, cursor + 6);
  const path = value && localPath(value.value, { relative: false });
  return value && path !== undefined ? { path, end: value.end, provenance: "delivered" as const } : undefined;
}

function fileURL(text: string, cursor: number) {
  if (!text.startsWith("file://", cursor)) return undefined;
  const value = token(text, cursor);
  const path = value && localPath(value.value, { relative: false });
  return value && path !== undefined ? { path, end: value.end, provenance: "referenced" as const } : undefined;
}

function lineStartOf(text: string, index: number): number {
  let start = index;
  while (start > 0 && !isNewline(text[start - 1])) start -= 1;
  return start;
}

function nextNewline(text: string, from: number): number {
  let index = from;
  while (index < text.length && !isNewline(text[index])) index += 1;
  return index;
}

function isBoundary(text: string, index: number): boolean {
  return index === 0 || isWhitespace(text[index - 1]);
}

/** A Markdown link or image starting at `start`: its local path, if any, and where it ends. */
function markdownLink(text: string, start: number): { readonly path?: string; readonly end: number } {
  const lineEnd = nextNewline(text, start);
  const labelStart = text[start] === "!" ? start + 1 : start;
  const labelEnd = balancedClose(text, labelStart, lineEnd, "[", "]");
  if (labelEnd === undefined) return { end: lineEnd };
  let cursor = labelEnd + 1;
  if (!(cursor < lineEnd && text[cursor] === "(")) return { end: cursor };
  cursor = skipSpaces(text, cursor + 1, lineEnd);
  if (cursor >= lineEnd) return { end: lineEnd };
  let destination: string;
  if ("<\"'".includes(text[cursor] ?? "x")) {
    const quoted = enclosed(text, cursor, lineEnd);
    if (!quoted) return { end: lineEnd };
    destination = quoted.value;
    cursor = quoted.end;
  } else {
    const valueStart = cursor;
    let depth = 0;
    while (cursor < lineEnd) {
      const character = text[cursor];
      if (character === "\\") {
        cursor += 1;
        if (cursor >= lineEnd) return { end: lineEnd };
      } else if (character === "(") {
        depth += 1;
      } else if (character === ")") {
        if (depth === 0) break;
        depth -= 1;
      } else if (isWhitespace(character)) {
        break;
      }
      cursor += 1;
    }
    if (depth !== 0) return { end: lineEnd };
    destination = unescaped(text.slice(valueStart, cursor));
  }
  const destinationEnd = cursor;
  cursor = skipSpaces(text, cursor, lineEnd);
  if (cursor < lineEnd && text[cursor] !== ")") {
    // Only a complete optional title can follow the destination.
    if (!(cursor > destinationEnd && "\"'(".includes(text[cursor] ?? "x"))) return { end: lineEnd };
    const title = enclosed(text, cursor, lineEnd);
    if (!title) return { end: lineEnd };
    cursor = skipSpaces(text, title.end, lineEnd);
  }
  if (!(cursor < lineEnd && text[cursor] === ")")) return { end: lineEnd };
  const path = localPath(destination, { relative: true });
  return path === undefined ? { end: cursor + 1 } : { path, end: cursor + 1 };
}

function skipSpaces(text: string, from: number, end: number): number {
  let cursor = from;
  while (cursor < end && isWhitespace(text[cursor])) cursor += 1;
  return cursor;
}

function balancedClose(text: string, start: number, end: number, open: string, close: string): number | undefined {
  let depth = 1;
  let cursor = start + 1;
  while (cursor < end) {
    if (text[cursor] === "\\") {
      cursor += 1;
    } else if (text[cursor] === open) {
      depth += 1;
    } else if (text[cursor] === close) {
      depth -= 1;
      if (depth === 0) return cursor;
    }
    if (cursor < end) cursor += 1;
  }
  return undefined;
}

function enclosed(text: string, start: number, end: number): { readonly value: string; readonly end: number } | undefined {
  const opening = text[start];
  const closing = opening === "<" ? ">" : opening === "(" ? ")" : opening;
  const valueStart = start + 1;
  let cursor = valueStart;
  while (cursor < end) {
    if (text[cursor] === "\\") {
      cursor += 1;
    } else if (text[cursor] === closing) {
      return { value: unescaped(text.slice(valueStart, cursor)), end: cursor + 1 };
    }
    if (cursor < end) cursor += 1;
  }
  return undefined;
}

/** Drops the backslash before ASCII punctuation, as CommonMark does. */
function unescaped(value: string): string {
  return value.replace(/\\([!-/:-@[-`{-~])/gu, "$1");
}

function token(text: string, start: number): { readonly value: string; readonly end: number } | undefined {
  if (start >= text.length) return undefined;
  const closing = ({ '"': '"', "'": "'", "<": ">", "`": "`" } as Readonly<Record<string, string>>)[text[start] ?? ""];
  if (closing !== undefined) {
    for (let cursor = start + 1; cursor < text.length && !isNewline(text[cursor]); cursor += 1) {
      if (text[cursor] !== closing) continue;
      const end = cursor + 1;
      if (!(end === text.length || isWhitespace(text[end]) || ".,;!?".includes(text[end] ?? "x"))) return undefined;
      return { value: text.slice(start + 1, cursor), end };
    }
    return undefined;
  }
  let end = start;
  while (end < text.length && !isWhitespace(text[end])) end += 1;
  while (end > start && ".,;!?".includes(text[end - 1] ?? "x")) end -= 1;
  if (end <= start) return undefined;
  const value = text.slice(start, end);
  return /["'<>`]/u.test(value) ? undefined : { value, end };
}

function codeEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && text[end] === "`") end += 1;
  const length = end - start;
  let cursor = end;
  while (cursor < text.length) {
    if (text[cursor] !== "`") {
      cursor += 1;
      continue;
    }
    let next = cursor;
    while (next < text.length && text[next] === "`") next += 1;
    if (next - cursor === length) return next;
    cursor = next;
  }
  // Incomplete streaming code stays source until its closing delimiter arrives.
  return text.length;
}

/** Decodes valid `%XX` runs; a bare `%` stays, as Foundation re-encodes it. Undefined for invalid UTF-8. */
function percentDecoded(value: string): string | undefined {
  try {
    return value.replace(/(?:%[0-9A-Fa-f]{2})+/gu, (run) => decodeURIComponent(run));
  } catch {
    return undefined;
  }
}

/**
 * A host path from a reference's value, or undefined when it isn't one: web and
 * custom schemes, remote or decorated `file:` URLs, folders and control characters.
 */
export function localPath(
  value: string,
  options: { readonly relative: boolean; readonly bareRelative?: boolean },
): string | undefined {
  let path = value;
  if (value.toLowerCase().startsWith("file://")) {
    // As Foundation's URLComponents reads it: a local host only, no credentials,
    // port, query or fragment; unencoded characters in the path are accepted.
    const rest = value.slice(7);
    if (rest.includes("?") || rest.includes("#")) return undefined;
    const slash = rest.indexOf("/");
    const host = slash === -1 ? rest : rest.slice(0, slash);
    if (host !== "" && host.toLowerCase() !== "localhost") return undefined;
    const decoded = percentDecoded(slash === -1 ? "" : rest.slice(slash));
    if (decoded === undefined) return undefined;
    path = decoded;
  }
  const allowed =
    path.startsWith("/") ||
    options.bareRelative === true ||
    (options.relative && (path.startsWith("./") || path.startsWith("../") || path.startsWith("~/")));
  if (
    !path ||
    path.startsWith("//") ||
    path.startsWith("\\\\") ||
    path.endsWith("/") ||
    /[\p{Cc}\p{Cf}]/u.test(path) ||
    /^[A-Za-z][A-Za-z0-9+.-]*:/u.test(path) ||
    !allowed
  ) {
    return undefined;
  }
  return path;
}

/** The attachment a host path names: its last component and the type its extension implies. */
export function attachmentFor(path: string): Attachment {
  const name = path.split("/").filter(Boolean).at(-1) ?? "File";
  return { name, path, mimeType: mimeTypeOf(name) };
}
