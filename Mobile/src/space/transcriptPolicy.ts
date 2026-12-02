import type { Message, PendingRequest } from "@botto/core/contract";
import { hasSameWireRevision } from "@botto/core/domain";

export function sameMessage(a: Message, b: Message): boolean {
  return a === b || (
    a.id === b.id && a.role === b.role && a.text === b.text && a.timestamp === b.timestamp &&
    a.toolName === b.toolName && a.failure?.reason === b.failure?.reason &&
    a.failure?.providerInstanceId === b.failure?.providerInstanceId && a.failure?.resetAt === b.failure?.resetAt &&
    a.attachments.length === b.attachments.length && a.attachments.every((file, index) => {
      const next = b.attachments[index];
      return file.path === next.path && file.name === next.name && file.mimeType === next.mimeType &&
        file.byteCount === next.byteCount;
    })
  );
}

export interface TranscriptContent {
  readonly messages: readonly Message[];
  readonly requests: readonly PendingRequest[];
}

export function attentionChanged(previous: TranscriptContent, current: TranscriptContent): boolean {
  return (previous.messages !== current.messages && (
    previous.messages.length !== current.messages.length ||
    previous.messages.some((message, index) => !sameMessage(message, current.messages[index]))
  )) || (previous.requests !== current.requests && (
    previous.requests.length !== current.requests.length ||
    previous.requests.some((request, index) => !hasSameWireRevision(request, current.requests[index]))
  ));
}

export const nearLatestPoints = 28;

export class TranscriptScrollPolicy {
  private following = true;
  private scrolling = false;
  private incoming = false;

  get shouldFollowLatest() { return this.following && !this.scrolling; }
  get showsLatest() { return !this.following && this.incoming; }

  readerChanged(scrolling: boolean, distanceFromLatest: number) {
    this.scrolling = scrolling;
    this.following = distanceFromLatest <= nearLatestPoints;
    if (this.following && !scrolling) this.incoming = false;
  }

  contentChanged() {
    if (!this.shouldFollowLatest) this.incoming = true;
  }

  requestLatest() {
    this.scrolling = false;
    this.following = true;
    this.incoming = false;
  }
}

interface CellFrame {
  readonly y: number;
  readonly height: number;
}

/** In an inverted list an anchored row's height contributes to its visual top.
 * Native anchoring handles moved row origins; preserve the text inside a growing row
 * when the row's own origin stayed fixed. */
export function offsetAfterCellResize(offset: number, before: CellFrame, after: CellFrame): number {
  if (Math.abs(before.y - after.y) > 0.5 || offset < before.y || offset >= before.y + before.height) return offset;
  return Math.max(0, offset + after.height - before.height);
}
