/**
 * Conversation presentation and reconciliation of a send whose acknowledgment
 * was lost (ADR 0005).
 */
import type { Attachment, Conversation, ModelOption, ModelRef } from "../contract/index.ts";

/** A send that may or may not have arrived. Only the person sends it again. */
export interface Unconfirmed {
  readonly text: string;
  readonly attachments: readonly Attachment[];
  /** The newest message the conversation held when it was sent; only what comes after it can be this one. */
  readonly after?: string;
  /** How many copies of it were then waiting behind a running turn. */
  readonly queuedBefore: number;
  /** The opening it was sent in. Its uploads belong to that opening. */
  readonly selection: string;
}

/** What the conversation held before a send, for telling later whether it arrived. */
export function unconfirmedSend(text: string, attachments: readonly Attachment[], before: Conversation): Unconfirmed {
  const send = { text: text.trim(), attachments };
  const after = before.messages.at(-1)?.id;
  return { ...send, ...(after ? { after } : {}), queuedBefore: queuedCopies(send, before), selection: before.selection };
}

/**
 * True when the host shows one more copy of the message, after the newest
 * message it held when this was sent, than were waiting then. Counting only
 * after that message ignores older copies a reopened window drops; counting
 * waiting copies keeps a queued one that starts (with a new ID) from counting.
 */
export function hasArrived(send: Unconfirmed, conversation: Conversation): boolean {
  const anchor = send.after === undefined ? -1 : conversation.messages.findIndex((message) => message.id === send.after);
  // Without the anchor in view, every message is newer than what the window held.
  const names = send.attachments.map((attachment) => attachment.name).join("\n");
  const sent = conversation.messages.slice(anchor + 1).filter(
    (message) =>
      message.role === "user" &&
      message.text.trim() === send.text &&
      message.attachments.map((attachment) => attachment.name).join("\n") === names,
  ).length;
  return sent + queuedCopies(send, conversation) > send.queuedBefore;
}

function queuedCopies(send: Pick<Unconfirmed, "text">, conversation: Conversation): number {
  return conversation.queuedMessages.filter((queued) => queued.text.trim() === send.text).length;
}

/** The draft to show after a check found the send never arrived: the lost text first, then anything typed since. */
export function restoredDraft(send: Unconfirmed, current: string): string {
  if (!current.trim() || current.trim() === send.text) return send.text;
  return `${send.text}\n\n${current}`;
}

/** IDs that show more than once, such as a request's or a message's, whose actions are withdrawn (ADR 0015). */
export function repeatedIds(items: readonly { readonly id: string }[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) repeated.add(item.id);
    seen.add(item.id);
  }
  return repeated;
}

/** The model a Space runs on: its own, else the bot's default. */
export function currentModel(
  models: readonly ModelOption[],
  spaceModel: ModelRef | undefined,
  botModel: ModelRef | undefined,
): { readonly option?: ModelOption; readonly label: string; readonly isDefault: boolean } {
  const ref = spaceModel ?? botModel;
  if (!ref) return { label: "Automatic", isDefault: true };
  const option = models.find((candidate) => candidate.providerInstanceId === ref.providerInstanceId && candidate.modelId === ref.model);
  const isDefault = spaceModel === undefined || (botModel !== undefined && sameModel(spaceModel, botModel));
  return option ? { option, label: option.label, isDefault } : { label: ref.model, isDefault };
}

function sameModel(a: ModelRef, b: ModelRef): boolean {
  return a.providerInstanceId === b.providerInstanceId && a.model === b.model;
}
