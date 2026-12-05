import type { BottoService } from "@botto/core/contract";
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

class SentAttachmentPreviews {
  private entries: ReadonlyMap<string, SentAttachmentPreview> = new Map();
  private readonly listeners = new Set<() => void>();

  snapshot = () => this.entries;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  remember = (staged: readonly StagedAttachment[]) => {
    if (!staged.some(({ thumbnail, excerpt }) => thumbnail || excerpt)) return;
    const next = new Map(this.entries);
    for (const { file, thumbnail, excerpt } of staged) {
      if (!thumbnail && !excerpt) continue;
      next.delete(file.path);
      next.set(file.path, { thumbnail, excerpt });
    }
    while (next.size > previewLimit) next.delete(next.keys().next().value!);
    this.entries = next;
    for (const listener of this.listeners) listener();
  };
}

const previewsByService = new WeakMap<BottoService, Map<string, SentAttachmentPreviews>>();

export function sentAttachmentPreviews(service: BottoService, workspaceScope: string) {
  let workspaces = previewsByService.get(service);
  if (!workspaces) {
    workspaces = new Map();
    previewsByService.set(service, workspaces);
  }
  let previews = workspaces.get(workspaceScope);
  if (!previews) {
    previews = new SentAttachmentPreviews();
    workspaces.set(workspaceScope, previews);
  }
  return previews;
}
