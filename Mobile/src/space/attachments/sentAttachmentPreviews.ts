import { decodeArtifactText, previewKind } from "@botto/core/presentation";
import type { StagedAttachment } from "./AttachmentImports";

export interface SentAttachmentPreview {
  readonly thumbnail?: string;
  readonly excerpt?: string;
}

const excerptBytes = 4096;
const previewLimit = 64;

export function attachmentExcerpt(data: Uint8Array, name: string, mimeType: string): string | undefined {
  const kind = previewKind(name, mimeType);
  if (kind !== "text" && kind !== "code" && kind !== "markdown") return;
  const limit = Math.min(data.byteLength, excerptBytes);
  const minimum = limit === excerptBytes ? limit - 3 : limit;
  for (let length = limit; length >= minimum; length--) {
    const result = decodeArtifactText(data.subarray(0, length), mimeType);
    if ("text" in result) return result.text.trim() ? result.text : undefined;
  }
}

export function rememberSentAttachmentPreviews(
  previous: ReadonlyMap<string, SentAttachmentPreview> | undefined, staged: readonly StagedAttachment[],
): ReadonlyMap<string, SentAttachmentPreview> {
  const next = new Map(previous);
  for (const { file, thumbnail, excerpt } of staged) {
    if (!thumbnail && !excerpt) continue;
    next.delete(file.path);
    next.set(file.path, { thumbnail, excerpt });
  }
  while (next.size > previewLimit) next.delete(next.keys().next().value!);
  return next;
}
