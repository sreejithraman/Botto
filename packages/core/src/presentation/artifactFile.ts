import { runtime } from "../runtime.ts";

type Encoding = "utf8" | "ascii" | "utf16le" | "utf16be" | "utf32le" | "utf32be";
type TextError = "invalidText" | "unsupportedEncoding";
type DecodedText = { readonly text: string } | { readonly error: TextError };

const signatures: readonly [readonly number[], Encoding][] = [
  [[0xff, 0xfe, 0, 0], "utf32le"],
  [[0, 0, 0xfe, 0xff], "utf32be"],
  [[0xef, 0xbb, 0xbf], "utf8"],
  [[0xff, 0xfe], "utf16le"],
  [[0xfe, 0xff], "utf16be"],
];

function declaredEncoding(mimeType: string): Encoding | undefined {
  const charset = /;\s*charset\s*=\s*([^;]*)/iu.exec(mimeType)?.[1]?.trim().replace(/^["']|["']$/gu, "").toLowerCase();
  switch (charset) {
    case undefined:
    case "utf-8":
    case "utf8": return "utf8";
    case "us-ascii":
    case "ascii": return "ascii";
    case "utf-16le":
    case "utf16le": return "utf16le";
    case "utf-16be":
    case "utf16be": return "utf16be";
    case "utf-32le":
    case "utf32le": return "utf32le";
    case "utf-32be":
    case "utf32be": return "utf32be";
    default: return undefined;
  }
}

/** A block ends on a complete Unicode scalar, so both readers share the same strict decoder. */
function* artifactTextParts(bytes: Uint8Array, mimeType: string): Generator<string, TextError | undefined> {
  const signature = signatures.find(([prefix]) => prefix.every((byte, index) => byte === bytes[index]));
  const encoding = signature?.[1] ?? declaredEncoding(mimeType);
  if (!encoding) return "unsupportedEncoding";
  const offset = signature?.[0].length ?? 0;
  const data = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
  const littleEndian = encoding.endsWith("le");
  const width = encoding.startsWith("utf32") ? 4 : encoding.startsWith("utf16") ? 2 : 1;
  if (data.byteLength % width !== 0) return "invalidText";

  const codePoints: number[] = [];
  for (let index = 0; index < data.byteLength; index += width) {
    let point: number;
    if (width === 4) {
      point = data.getUint32(index, littleEndian);
    } else if (width === 2) {
      point = data.getUint16(index, littleEndian);
      if (point >= 0xd800 && point <= 0xdbff) {
        index += width;
        if (index >= data.byteLength) return "invalidText";
        const low = data.getUint16(index, littleEndian);
        if (low < 0xdc00 || low > 0xdfff) return "invalidText";
        point = 0x10000 + ((point - 0xd800) << 10) + low - 0xdc00;
      }
    } else {
      point = data.getUint8(index);
      if (point >= 0x80) {
        if (encoding === "ascii" || point < 0xc2 || point > 0xf4) return "invalidText";
        const length = point < 0xe0 ? 2 : point < 0xf0 ? 3 : 4;
        if (index + length > data.byteLength) return "invalidText";
        point &= 0x7f >> length;
        for (let tail = 1; tail < length; tail++) {
          const continuation = data.getUint8(++index);
          if ((continuation & 0xc0) !== 0x80) return "invalidText";
          point = (point << 6) | (continuation & 0x3f);
        }
        const minimum = length === 2 ? 0x80 : length === 3 ? 0x800 : 0x10000;
        if (point < minimum) return "invalidText";
      }
    }
    if (point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return "invalidText";
    codePoints.push(point);
    if (codePoints.length === 8192) {
      yield String.fromCodePoint(...codePoints);
      codePoints.length = 0;
    }
  }
  if (codePoints.length) yield String.fromCodePoint(...codePoints);
  return undefined;
}

export function decodeArtifactText(bytes: Uint8Array, mimeType: string): DecodedText {
  const decoder = artifactTextParts(bytes, mimeType);
  const parts: string[] = [];
  for (let part = decoder.next(); ; part = decoder.next()) {
    if (part.done) return part.value ? { error: part.value } : { text: parts.join("") };
    parts.push(part.value);
  }
}

/** Decode an active reader's original in bounded turns so gestures and cancellation can run. */
export async function decodeArtifactTextAsync(
  bytes: Uint8Array, mimeType: string, signal: { readonly aborted: boolean },
): Promise<DecodedText> {
  const decoder = artifactTextParts(bytes, mimeType);
  const parts: string[] = [];
  for (;;) {
    if (signal.aborted) throw new Error("Text decoding was cancelled.");
    const part = decoder.next();
    if (part.done) return part.value ? { error: part.value } : { text: parts.join("") };
    parts.push(part.value);
    if (parts.length % 16 === 0) {
      await new Promise<void>((resume) => { runtime.setTimeout(resume, 0); });
    }
  }
}

const reserved = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9¹²³])(?:\.|$)/iu;

function utf8Bytes(value: string): number {
  return new runtime.TextEncoder().encode(value).byteLength;
}

function prefixWithinBytes(value: string, budget: number, maxPoints = Infinity): string {
  let prefix = "";
  for (const point of value) {
    budget -= utf8Bytes(point);
    if (budget < 0 || maxPoints-- <= 0) break;
    prefix += point;
  }
  return prefix;
}

/** A host-supplied name becomes one local path component. Keep its suffix for the system viewer. */
export function safeArtifactFilename(value: string): string {
  const leaf = value.split(/[/\\]/u).filter(Boolean).at(-1) ?? "";
  const clean = leaf.replace(/[\p{Cc}\uD800-\uDFFF:\u202A-\u202E\u2066-\u2069]/gu, "").trim().replace(/[. ]+$/u, "");
  const dot = clean.lastIndexOf(".");
  const extension = dot > 0 ? prefixWithinBytes(clean.slice(dot + 1), 195, 16) : "";
  const suffix = extension ? `.${extension}` : "";
  const stem = prefixWithinBytes(dot > 0 ? clean.slice(0, dot) : clean, 200 - utf8Bytes(suffix)).replace(/[. ]+$/u, "");
  return (!stem || /^[. ]+$/u.test(stem) || reserved.test(stem) ? "File" : stem) + suffix;
}
