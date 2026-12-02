import type { Message, PendingRequest } from "@botto/core/contract";
import { attentionChanged, TranscriptScrollPolicy } from "./transcriptPolicy";

const message: Message = { id: "reply", role: "assistant", text: "é", attachments: [] };
const request: PendingRequest = { id: "question", kind: "question", title: "Choose a date", detail: "", choices: [] };
const first = { messages: [message], requests: [request] };

test("working-only publications do not borrow attention from an unchanged request", () => {
  const incoming = { messages: [{ ...message }], requests: [{ ...request }], isWorking: true };
  expect(attentionChanged(first, incoming)).toBe(false);
  expect(attentionChanged(first, { ...incoming, requests: [{ ...request, title: "Choose a time" }] })).toBe(true);
});

test("exact text, timestamp and attachment revisions draw attention", () => {
  for (const change of [
    { text: "e\u0301" },
    { timestamp: "2026-11-30T12:00:00Z" },
    { attachments: [{ name: "Readme", path: "readme", mimeType: "text/plain" }] },
  ]) {
    expect(attentionChanged(first, { ...first, messages: [{ ...message, ...change }] })).toBe(true);
  }
});

test("a reader inspecting history only leaves on Latest or their own return to the bottom", () => {
  const policy = new TranscriptScrollPolicy();
  policy.readerChanged(true, 240);
  policy.contentChanged();
  expect(policy.shouldFollowLatest).toBe(false);
  expect(policy.showsLatest).toBe(true);
  policy.readerChanged(false, 240);
  policy.contentChanged();
  expect(policy.showsLatest).toBe(true);
  policy.requestLatest();
  expect(policy.shouldFollowLatest).toBe(true);
  expect(policy.showsLatest).toBe(false);
  policy.readerChanged(true, 240);
  policy.contentChanged();
  policy.readerChanged(false, 0);
  expect(policy.showsLatest).toBe(false);
});

test("streaming does not take over a drag that starts at the latest text", () => {
  const policy = new TranscriptScrollPolicy();
  policy.readerChanged(true, 0);
  expect(policy.shouldFollowLatest).toBe(false);
  policy.contentChanged();
  policy.readerChanged(true, 140);
  expect(policy.showsLatest).toBe(true);
});
