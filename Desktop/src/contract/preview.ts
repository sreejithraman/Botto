import type { DesktopOS } from "./bridge.ts";
import type { ArtifactTextPreview } from "@botto/core/presentation";

/**
 * The isolated preview window (ADR 0004, ADR 0016). Each window has its own
 * in-memory session that serves only this scheme: the viewer page, the
 * file's description, and the file. Every other request is refused.
 */
export const previewScheme = "botto-preview";
export const previewOrigin = `${previewScheme}://preview`;
export const previewPaths = {
  viewer: "/preview.html",
  meta: "/meta.json",
  /** Also served as `/file/<its name>`. */
  file: "/file",
} as const;

/**
 * How the window shows a file. HTML and SVG run sandboxed in a frame with no
 * network; images and PDFs draw as themselves; everything else reads as text.
 */
export type PreviewDocumentKind = "html" | "svg" | "image" | "pdf" | "text";

/** What the viewer reads from `meta.json`. */
export interface PreviewMeta {
  readonly title: string;
  readonly name: string;
  readonly mimeType: string;
  readonly byteCount: number;
  readonly kind: PreviewDocumentKind;
  readonly textPreview?: ArtifactTextPreview;
  readonly os: DesktopOS;
}
