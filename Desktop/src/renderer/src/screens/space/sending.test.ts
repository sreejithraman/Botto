import { describe, expect, it } from "vitest";

import type { Conversation, Message, ModelOption } from "../../../../contract/model.ts";
import { currentModel, hasArrived, repeatedRequestIds, restoredDraft, unconfirmedSend } from "./sending.ts";

const message = (id: string, text: string, role: Message["role"] = "user"): Message => ({ id, role, text, attachments: [] });
const conversation = (messages: Message[], queued: Conversation["queuedMessages"] = []): Conversation => ({
  spaceId: "s",
  selection: "s-1",
  messages,
  hasEarlierMessages: false,
  pendingRequests: [],
  queuedMessages: queued,
  isWorking: false,
});
const file = { name: "notes.txt", path: "uploads/1/notes.txt", mimeType: "text/plain" };

describe("an unconfirmed send", () => {
  const before = conversation([message("m1", "Book it"), message("m2", "Done.", "assistant")]);

  it("arrived when the host shows a new message of the person's with the same words", () => {
    const send = unconfirmedSend("  Book it ", [], before);
    // The same words sent earlier don't count.
    expect(hasArrived(send, before)).toBe(false);
    expect(hasArrived(send, conversation([...before.messages, message("m3", "Book it", "assistant")]))).toBe(false);
    expect(hasArrived(send, conversation([...before.messages, message("m3", "Book it")]))).toBe(true);
    expect(hasArrived(send, conversation(before.messages, [{ id: "q1", text: "Book it", canEdit: true, isSteering: false }]))).toBe(true);
  });

  it("arrived only with the same files", () => {
    const send = unconfirmedSend("Here", [file], before);
    expect(hasArrived(send, conversation([...before.messages, message("m3", "Here")]))).toBe(false);
    expect(hasArrived(send, conversation([...before.messages, { ...message("m3", "Here"), attachments: [file] }]))).toBe(true);
  });

  it("doesn't count a queued copy that starts as a new arrival", () => {
    const queued = conversation(before.messages, [{ id: "run-1", text: "ok", canEdit: true, isSteering: false }]);
    const send = unconfirmedSend("ok", [], queued);
    // The queued one starts: it leaves the queue and shows as a message with a new ID.
    expect(hasArrived(send, conversation([...before.messages, message("m9", "ok")]))).toBe(false);
    expect(hasArrived(send, conversation([...before.messages, message("m9", "ok"), message("m10", "ok")]))).toBe(true);
  });

  it("ignores older copies a reopened window no longer shows", () => {
    const earlier = conversation([message("m0", "yes"), message("m1", "Done.", "assistant")]);
    const send = unconfirmedSend("yes", [], earlier);
    // The reopened window starts later: the old "yes" is gone, and no new one came.
    expect(hasArrived(send, conversation([message("m1", "Done.", "assistant")]))).toBe(false);
    expect(hasArrived(send, conversation([message("m1", "Done.", "assistant"), message("m2", "yes")]))).toBe(true);
  });

  it("comes back to the composer ahead of anything typed since", () => {
    const send = unconfirmedSend("Book it", [], before);
    expect(restoredDraft(send, "")).toBe("Book it");
    expect(restoredDraft(send, "Also Friday")).toBe("Book it\n\nAlso Friday");
    expect(restoredDraft(send, "Book it")).toBe("Book it");
    // Words that merely contain it are a different message.
    expect(restoredDraft(send, "Book it for two")).toBe("Book it\n\nBook it for two");
  });
});

it("finds request IDs that show more than once", () => {
  const request = (id: string) => ({ id, kind: "approval" as const, title: id, detail: "", choices: [] });
  expect([...repeatedRequestIds([request("a"), request("b"), request("a")])]).toEqual(["a"]);
});

describe("a Space's model", () => {
  const models: ModelOption[] = [
    { id: "c", providerInstanceId: "claude", providerName: "Claude", modelId: "opus", label: "Claude Opus" },
    { id: "g", providerInstanceId: "codex", providerName: "Codex", modelId: "gpt", label: "GPT" },
  ];
  it("is the Space's own, else the bot's default", () => {
    const bot = { providerInstanceId: "claude", model: "opus" };
    expect(currentModel(models, undefined, bot)).toMatchObject({ label: "Claude Opus", isDefault: true });
    expect(currentModel(models, { providerInstanceId: "codex", model: "gpt" }, bot)).toMatchObject({ label: "GPT", isDefault: false });
    expect(currentModel(models, { providerInstanceId: "x", model: "unknown" }, bot)).toEqual({ label: "unknown", isDefault: false });
    expect(currentModel(models, undefined, undefined)).toEqual({ label: "Automatic", isDefault: true });
  });
});
