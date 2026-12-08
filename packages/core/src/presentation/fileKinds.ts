/**
 * How Botto shows a file, from its name and type. Follows BottoCore's
 * `FileKind`: Markdown and plain text read as text, pictures show as pictures,
 * HTML and SVG run only in the isolated preview (ADR 0004), and everything
 * else is a file to save.
 */

export type TextPreviewKind = "markdown" | "code" | "text" | "table" | "json";
export type PreviewKind = "image" | "pdf" | "html" | "svg" | TextPreviewKind | "none";

const extensionTypes: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  heic: "image/heic",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  html: "text/html",
  htm: "text/html",
  xhtml: "application/xhtml+xml",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  text: "text/plain",
  log: "text/plain",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  json: "application/json",
  jsonl: "application/jsonl",
  xml: "application/xml",
  yaml: "application/yaml",
  yml: "application/yaml",
  toml: "application/toml",
  js: "text/javascript",
  cjs: "text/javascript",
  mjs: "text/javascript",
  ts: "text/x-typescript",
  cts: "text/x-typescript",
  mts: "text/x-typescript",
  tsx: "text/x-typescript",
  jsx: "text/javascript",
  css: "text/css",
  py: "text/x-python",
  rb: "text/x-ruby",
  go: "text/x-go",
  rs: "text/x-rust",
  swift: "text/x-swift",
  java: "text/x-java",
  kt: "text/x-kotlin",
  c: "text/x-c",
  h: "text/x-c",
  cpp: "text/x-c++",
  sh: "application/x-sh",
  sql: "application/sql",
  zip: "application/zip",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  mov: "video/quicktime",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Code, by extension, with the highlighter's language name. */
const codeLanguages: Readonly<Record<string, string>> = {
  js: "javascript",
  cjs: "javascript",
  mjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  cts: "typescript",
  mts: "typescript",
  tsx: "typescript",
  py: "python",
  rb: "ruby",
  go: "go",
  rs: "rust",
  swift: "swift",
  java: "java",
  kt: "kotlin",
  c: "c",
  h: "c",
  cpp: "cpp",
  css: "css",
  sh: "bash",
  sql: "sql",
  json: "json",
  jsonl: "json",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
  toml: "ini",
};

const plainTextExtensions = new Set(["ini", "conf", "ndjson", "env"]);
const pictures = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"]);

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function mimeTypeOf(name: string): string {
  const extension = extensionOf(name);
  return Object.hasOwn(extensionTypes, extension) ? extensionTypes[extension]! : "application/octet-stream";
}

function baseType(mimeType: string): string {
  return (mimeType.split(";", 1)[0] ?? "").trim().toLowerCase();
}

/** Text file names Botto can preview even when the host only serves the bytes as a download. */
export function namedTextPreviewKind(name: string): TextPreviewKind | undefined {
  if (/\.(md|markdown)$/iu.test(name)) return "markdown";
  const extension = extensionOf(name);
  if (extension === "csv" || extension === "tsv") return "table";
  if (extension === "json") return "json";
  if (extension === "txt" || extension === "text" || extension === "log") return "text";
  return Object.hasOwn(codeLanguages, extension) ? "code" : undefined;
}

export function isTextPreview(kind: PreviewKind): kind is TextPreviewKind {
  return kind === "text" || kind === "code" || kind === "markdown" || kind === "table" || kind === "json";
}

export function tableSeparator(name: string, mimeType: string): "," | "\t" {
  const extension = extensionOf(name);
  return extension === "tsv" || (extension !== "csv" && baseType(mimeType) === "text/tab-separated-values") ? "\t" : ",";
}

export function previewKind(name: string, mimeType: string): PreviewKind {
  const extension = extensionOf(name);
  const type = baseType(mimeType) || mimeTypeOf(name);
  if (["html", "htm", "xhtml"].includes(extension) || type === "text/html" || type === "application/xhtml+xml") return "html";
  if (extension === "svg" || type === "image/svg+xml") return "svg";
  if (extension === "pdf" || type === "application/pdf") return "pdf";
  if (pictures.has(type) || pictures.has(mimeTypeOf(name))) return "image";
  // Rich text needs a viewer that renders it; its source isn't the document.
  if (["rtf", "rtfd"].includes(extension) || ["text/rtf", "application/rtf", "text/richtext", "text/enriched"].includes(type)) return "none";
  if (type === "text/markdown") return "markdown";
  const named = namedTextPreviewKind(name);
  if (named !== undefined) return named;
  if (type === "text/csv" || type === "text/tab-separated-values") return "table";
  if (type === "application/json" || type.endsWith("+json")) return "json";
  if (
    plainTextExtensions.has(extension) ||
    type.startsWith("text/") ||
    type.endsWith("+xml") ||
    ["application/xml", "application/yaml", "application/x-yaml"].includes(type)
  ) {
    return "text";
  }
  return "none";
}

export function codeLanguageOf(name: string): string | undefined {
  const extension = extensionOf(name);
  return Object.hasOwn(codeLanguages, extension) ? codeLanguages[extension] : undefined;
}

export const kindLabels: Readonly<Record<PreviewKind, string>> = {
  image: "Image",
  pdf: "PDF",
  html: "Web page",
  svg: "Drawing",
  markdown: "Document",
  code: "Code",
  text: "Text",
  table: "Table",
  json: "JSON",
  none: "File",
};

/** "2 KB", "1.2 MB": a size for people, in the units Finder uses. */
export function sizeLabel(bytes: number | undefined): string | undefined {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return undefined;
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
