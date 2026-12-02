import type { Attachment, BottoService, Conversation, Message } from "@botto/core/contract";
import { referencesIn, replyBlocks } from "@botto/core/presentation";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { sameMessage } from "../transcriptPolicy";
import type { CaptureKey } from "./artifactCaptures";

export interface ArtifactSource {
  readonly service: BottoService;
  readonly scope: string;
  readonly spaceId: string;
  readonly focused: boolean;
  readonly conversation?: Conversation;
}

export function messageFiles(message: Message, streaming: boolean): readonly Attachment[] {
  const files = new Map(message.attachments.map((attachment) => [attachment.path, attachment]));
  if (message.role === "assistant" && /(?:MEDIA:|@file:|file:\/\/|\[|::preview\{)/u.test(message.text)) {
    for (const block of replyBlocks(message, streaming)) {
      if (block.kind === "file" && block.isComplete && !files.has(block.file.attachment.path)) {
        files.set(block.file.attachment.path, block.file.attachment);
      }
      if (block.kind === "text") {
        for (const { attachment } of referencesIn(block.source)) {
          if (!files.has(attachment.path)) files.set(attachment.path, attachment);
        }
      }
    }
  }
  return [...files.values()];
}

export function currentFileOrigin(source: ArtifactSource, message: Message) {
  const live = source.conversation;
  if (!source.focused || !live || live.spaceId !== source.spaceId) return undefined;
  const matches = live.messages.filter(({ id }) => id === message.id);
  if (matches.length !== 1 || !sameMessage(matches[0]!, message)) return undefined;
  return { selection: live.selection, messageId: message.id, text: message.text };
}

export async function captureKey(source: ArtifactSource, message: Message, path: string, transient: boolean): Promise<CaptureKey | undefined> {
  // Provisional rows have no durable producing occurrence.
  if (transient || !message.id || message.id === "inflight-user") return undefined;
  const revision = await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([
    message.role, message.timestamp, message.toolName, message.text,
    message.failure?.reason, message.failure?.providerInstanceId, message.failure?.resetAt,
    message.attachments.map((file) => [file.path, file.name, file.mimeType, file.byteCount]),
  ]));
  return { scope: source.scope, spaceId: source.spaceId, messageId: message.id, path, revision };
}
