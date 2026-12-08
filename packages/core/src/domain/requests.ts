/**
 * Rules for answering a request, ported from BottoCore's `RequestChoice` and
 * `PendingRequest` (Sources/BottoCore/Domain.swift) so both clients agree.
 */
import type { PendingRequest, RequestChoice } from "../contract/model.ts";

/**
 * A choice that can let the bot run matching actions again without asking,
 * such as "Always allow". It needs the person's confirmation before it is sent.
 */
export function allowsFutureActions(choice: RequestChoice): boolean {
  const always = (text: string) => text.toLocaleLowerCase().includes("always");
  return always(choice.id) || always(choice.label);
}

export function offersTextAnswer(request: PendingRequest): boolean {
  return request.kind === "question" && (request.allowsTextAnswer ?? request.choices.length === 0);
}

/**
 * The same request, word for word, as the engine sent it: kind, ID, title,
 * detail, text entry and every choice in order. Text compares exactly, with no Unicode
 * normalization, so a request that changed in any way is a different one.
 */
export function hasSameWireRevision(first: PendingRequest, second: PendingRequest): boolean {
  return (
    first.kind === second.kind &&
    first.id === second.id &&
    first.title === second.title &&
    first.detail === second.detail &&
    offersTextAnswer(first) === offersTextAnswer(second) &&
    first.choices.length === second.choices.length &&
    first.choices.every((choice, index) => choice.id === second.choices[index]?.id && choice.label === second.choices[index]?.label)
  );
}
