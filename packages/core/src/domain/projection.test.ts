// Ports BottoCore's T3ProjectionMapperTests, with the same wire JSON.
import { describe, expect, test } from "vitest";

import { compareSpaces, pendingRequest, space, ThreadProjection, titleSeed } from "./projection.ts";
import { requestAnswers } from "./requests.ts";
import { displayTitle, needsYou } from "./shelf.ts";
import type { JsonObject } from "../t3/wire.ts";

const json = (source: string) => JSON.parse(source) as JsonObject;
const spaces = (shells: JsonObject[], main?: string, previews = new Map<string, string>()) =>
  shells.flatMap((shell) => space(shell, main, previews) ?? []).sort(compareSpaces);
const event = (type: string, payload: string) =>
  json(`{"id":"event-${type}","threadId":"thread","type":"${type}","occurredAt":"2026-11-24T12:01:04Z","payload":${payload}}`);

test("publishes live reply and stopped signals from the thread event and never from history replay", () => {
  const initial = json(`{"thread":{"id":"thread"},"runs":[{"id":"working-turn","status":"running","ordinal":1}]}`);
  const projection = new ThreadProjection(initial, 10, false);
  const chunk = event("turn-item.updated",
    `{"id":"reply","type":"assistant_message","text":"Hello","runId":"working-turn","streaming":true,"ordinal":1}`);
  const stop = event("run.updated", `{"id":"working-turn","status":"interrupted","ordinal":1}`);
  expect(projection.conversation()).toMatchObject({ activeTurnId: "working-turn" });
  expect(projection.conversation().signal).toBeUndefined();
  projection.apply(chunk, 11, true);
  expect(projection.conversation().signal).toEqual({ id: "event-turn-item.updated", kind: "replyText" });
  projection.apply(stop, 12, true);
  expect(projection.conversation().signal).toEqual({ id: "event-run.updated", kind: "stopped", turnId: "working-turn" });
  expect(projection.conversation().activeTurnId).toBeUndefined();

  const reopened = new ThreadProjection(initial, 10, false);
  reopened.apply(chunk, 11, false);
  reopened.apply(stop, 12, false);
  expect(reopened.conversation().signal).toBeUndefined();
});

describe("Spaces from thread shells", () => {
  const shells = JSON.parse(`[
    {"id":"archive","title":"Done","archivedAt":"2026-11-24T12:00:00Z","status":"completed","updatedAt":"2026-11-24T12:10:00Z"},
    {"id":"legacy","title":"#general","status":"running","pinnedAt":"2026-11-23T12:00:00Z","updatedAt":"2026-11-20T12:00:00Z",
     "latestVisibleMessage":{"text":"Current work","updatedAt":"2026-11-24T12:00:00Z"}},
    {"id":"ask","title":"Question","status":"running","pendingRuntimeRequest":{"id":"request","kind":"command"},
     "updatedAt":"2026-11-24T11:00:00Z","modelSelection":{"instanceId":"codex-2","model":"gpt-test"}},
    {"id":"fresh","title":"New thread","status":"idle","updatedAt":"2026-11-24T11:30:00Z","modelSelection":{"provider":"claude","model":"claude-test"}}
  ]`) as JsonObject[];

  test("maps flags, status and models, pinned first, then most recent, then the archive", () => {
    const mapped = spaces(shells);
    expect(mapped.map((entry) => entry.id)).toEqual(["legacy", "fresh", "ask", "archive"]);
    const [legacy] = mapped;
    expect(legacy).toMatchObject({ isPinned: true, isUnread: true, preview: "Current work", status: "working" });
    expect(legacy && displayTitle(legacy)).toBe("general");
    expect(mapped.at(-1)?.isArchived).toBe(true);
    const ask = mapped.find((entry) => entry.id === "ask");
    expect(ask?.status).toBe("waiting");
    expect(ask && needsYou(ask)).toBe(true);
    expect(ask?.model).toEqual({ providerInstanceId: "codex-2", model: "gpt-test" });
    const fresh = mapped.find((entry) => entry.id === "fresh");
    expect(fresh && displayTitle(fresh)).toBe("New space");
    expect(fresh?.model).toEqual({ providerInstanceId: "claude", model: "claude-test" });
    expect(legacy?.model).toBeUndefined();
    expect(mapped.every((entry) => !entry.isMain)).toBe(true);
    const anchored = spaces(shells, "ask");
    expect(anchored.map((entry) => entry.id)).toEqual(["ask", "legacy", "fresh", "archive"]);
    expect(anchored.filter((entry) => entry.isMain).map((entry) => entry.id)).toEqual(["ask"]);
  });

  test("each Space carries the request its shell is waiting on, and when it was made (W7-F1)", () => {
    const shell = (id: string, request: string) =>
      json(`{"id":"${id}","title":"${id}","status":"running","createdAt":"2026-11-20T09:00:00Z","pendingRuntimeRequest":${request}}`);
    const [command, question, link, none] = spaces([
      shell("a-command", `{"id":"r1","kind":"command","createdAt":"2026-11-24T12:00:00Z"}`),
      shell("b-question", `{"id":"r2","kind":"user_input"}`),
      shell("c-other", `{"id":"r3","kind":"auth_refresh"}`),
      shell("d-none", "null"),
    ]).sort((lhs, rhs) => lhs.id.localeCompare(rhs.id));
    expect(command?.pendingRequests).toEqual([
      { id: "r1", kind: "approval", title: "Run a command", createdAt: "2026-11-24T12:00:00.000Z" },
    ]);
    expect(command?.createdAt).toBe("2026-11-20T09:00:00.000Z");
    expect(question?.pendingRequests).toEqual([{ id: "r2", kind: "question", title: "A question for you" }]);
    expect(link?.pendingRequests).toEqual([{ id: "r3", kind: "unsupported", title: "Request requires T3 Code" }]);
    expect(none?.pendingRequests).toEqual([]);
    expect(none?.status).toBe("working");
    // The shell's summary uses the same ID the opened thread's full request has.
    const legacy = spaces(shells).find((entry) => entry.id === "legacy");
    expect(legacy?.createdAt).toBeUndefined();
  });

  test("a Space with no message text falls back to the preview Botto last saw", () => {
    const shell = json(`{"id":"main","title":"#general","status":"idle","latestVisibleMessage":null,
      "latestRunCompletedAt":"2026-11-24T12:05:00Z","lastVisitedAt":"2026-11-24T12:00:00Z"}`);
    const [mapped] = spaces([shell], undefined, new Map([["main", "Hey Sree!"]]));
    expect(mapped).toMatchObject({ preview: "Hey Sree!", isUnread: true });
  });

  test("pinned Spaces keep their stored keys and sort by them before activity", () => {
    const pinnedAt = "2026-11-24T12:00:00Z";
    const mapped = spaces([
      { id: "recent-pin", pinnedAt, pinOrderKey: "t", updatedAt: "2026-11-24T12:10:00Z" },
      { id: "earlier-pin", pinnedAt, pinOrderKey: "f", updatedAt: "2026-11-24T12:05:00Z" },
      { id: "legacy-pin", pinnedAt, pinOrderKey: "", updatedAt: pinnedAt },
      { id: "unpinned", pinOrderKey: null, updatedAt: "2026-11-24T12:15:00Z" },
    ]);

    expect(mapped.map((entry) => entry.id)).toEqual(["earlier-pin", "recent-pin", "legacy-pin", "unpinned"]);
    expect(mapped.slice(0, 2).map((entry) => entry.pinOrder)).toEqual(["f", "t"]);
    expect(mapped[2]).not.toHaveProperty("pinOrder");
    expect(mapped[3]).not.toHaveProperty("pinOrder");
  });

  /** T3 sends no message text with a Space, and opening one marks it read. */
  test("a Space remembers it was talked in", () => {
    const mapped = spaces(
      JSON.parse(`[
      {"id":"used","title":"Botto","status":"idle","latestVisibleMessage":null,"updatedAt":"2026-11-24T12:06:00Z",
       "latestUserMessageAt":"2026-11-24T12:00:00Z","lastVisitedAt":"2026-11-24T12:06:00Z"},
      {"id":"routine","title":"Botto","status":"idle","latestVisibleMessage":null,"updatedAt":"2026-11-24T12:05:00Z",
       "latestRunCompletedAt":"2026-11-24T12:00:00Z","latestUserMessageAt":null,"lastVisitedAt":"2026-11-24T12:06:00Z"},
      {"id":"fresh","title":"Botto","status":"idle","latestVisibleMessage":null,"updatedAt":"2026-11-24T12:04:00Z",
       "latestRunCompletedAt":null,"latestUserMessageAt":null,"lastVisitedAt":"2026-11-24T12:06:00Z"}]`) as JsonObject[],
    );
    expect(mapped.map((entry) => entry.id)).toEqual(["used", "routine", "fresh"]);
    expect(mapped.every((entry) => !entry.isUnread && entry.preview === "")).toBe(true);
    expect(mapped.map((entry) => entry.hasMessages)).toEqual([true, true, false]);
  });

  test("title seeds are one short line", () => {
    expect(titleSeed("  Plan\n the   Kyoto trip ")).toBe("Plan the Kyoto trip");
    expect(titleSeed(" \n ")).toBeUndefined();
    const long = titleSeed("word ".repeat(40));
    expect(long && [...long].length).toBe(50);
    expect(long?.endsWith("…")).toBe(true);
  });
});

describe("a thread projection", () => {
  test("maps requests, work phases and a live completion", () => {
    const initial = json(`{"thread":{"id":"thread"},"runs":[
        {"id":"old","status":"completed","ordinal":1,"completedAt":"2026-11-24T12:00:00Z"},
        {"id":"run","status":"running","ordinal":2,"startedAt":"2026-11-24T12:01:00Z"},
        {"id":"queued","status":"queued","ordinal":3,"userMessageId":"queued-message","queuePosition":1}],
       "messages":[{"id":"queued-message","text":"Next"}],
       "runtimeRequests":[{"id":"approval","kind":"command","status":"pending"},
                          {"id":"question","kind":"user_input","status":"pending"},
                          {"id":"secret","kind":"secret","status":"pending"}],
       "turnItems":[
         {"id":"u","type":"user_message","text":"Hello","runId":"run","ordinal":1},
         {"id":"r","type":"reasoning","streaming":true,"runId":"run","ordinal":2,"updatedAt":"2026-11-24T12:01:01Z"},
         {"id":"a","type":"approval_request","requestId":"approval","prompt":"Run tests?"},
         {"id":"secret-card","type":"secret_request","secretStatus":"pending","label":"API credential"},
         {"id":"q","type":"user_input_request","requestId":"question",
          "questions":[{"id":"language","header":"Language","question":"Which language?","options":[{"label":"Swift","value":"swift"}]}]}],
       "visibleTurnItems":[{"position":0,"item":{"id":"u","type":"user_message","text":"Hello","runId":"run","ordinal":1}}]}`);
    const projection = new ThreadProjection(initial, 10, false);
    expect(projection.conversation().messages.map((message) => message.text)).toEqual(["Hello"]);
    expect(projection.conversation().queuedMessages[0]?.text).toBe("Next");
    expect(projection.pendingRequests.map((request) => request.kind)).toEqual(["approval", "question", "unsupported", "unsupported"]);
    expect(projection.pendingRequests.at(-1)?.id).toBe("secret-card");
    expect(projection.pendingRequests[0]).toMatchObject({ title: "Run tests?", choices: [{ id: "accept" }, { id: "decline" }] });
    expect(projection.pendingRequests[1]?.choices).toEqual([{ id: "swift", label: "Swift" }]);
    expect(projection.activity.phase).toBe("thinking");
    expect(projection.activity.reaction).toBeUndefined();

    projection.apply(
      event("turn-item.updated", `{"id":"c","type":"command_execution","status":"running","runId":"run","ordinal":3,"updatedAt":"2026-11-24T12:01:02Z"}`),
      11,
      true,
    );
    expect(projection.activity.phase).toBe("tools");
    projection.apply(
      event(
        "turn-item.updated",
        `{"id":"reply","type":"assistant_message","text":"Hi","streaming":true,"runId":"run","ordinal":4,"updatedAt":"2026-11-24T12:01:03Z"}`,
      ),
      12,
      true,
    );
    expect(projection.activity.phase).toBe("replying");
    expect(projection.conversation().messages.at(-1)?.text).toBe("Hi");

    const completed = event("run.updated", `{"id":"run","status":"completed","ordinal":2,"completedAt":"2026-11-24T12:01:04Z"}`);
    const failed = new ThreadProjection(initial, 10, false);
    failed.apply(event("run.updated", `{"id":"run","status":"failed","ordinal":2}`), 13, true);
    expect(failed.activity.reaction).toBe("failed");
    const replay = new ThreadProjection(initial, 10, false);
    replay.apply(completed, 13, false);
    expect(replay.activity.reaction).toBeUndefined();
    projection.apply(completed, 13, true);
    expect(projection.activity.reaction).toBe("succeeded");
    expect(projection.activity.phase).toBeUndefined();
    expect(projection.conversation().isWorking).toBe(false);
    // A repeated sequence changes nothing.
    expect(projection.apply(completed, 13, true)).toBe(false);
  });

  test("a live reaction stays until the next turn starts or a request appears, as the fake keeps it", () => {
    const projection = new ThreadProjection(json(`{"thread":{"id":"thread"},"runs":[{"id":"run","status":"running","ordinal":1}]}`), 1, false);
    projection.apply(event("run.updated", `{"id":"run","status":"completed","ordinal":1,"completedAt":"2026-11-24T12:01:00Z"}`), 2, true);
    expect(projection.activity.reaction).toBe("succeeded");
    projection.apply(event("thread.visited", `{"id":"thread","lastVisitedAt":"2026-11-24T12:02:00Z"}`), 3, true);
    expect(projection.activity.reaction).toBe("succeeded");
    projection.apply(event("run.updated", `{"id":"next","status":"running","ordinal":2,"startedAt":"2026-11-24T12:03:00Z"}`), 4, true);
    expect(projection.activity.reaction).toBeUndefined();
    expect(projection.activity.phase).toBeDefined();
  });

  test("resolves deduped text-omitted messages", () => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},"runs":[{"id":"run","status":"running","ordinal":1}],
       "messages":[{"id":"m1","role":"user","text":"Deduped prompt"}],
       "turnItems":[{"id":"u1","type":"user_message","messageId":"m1","text":"","textOmitted":true,"runId":"run","ordinal":1}],
       "visibleTurnItems":[{"position":0,"item":{"id":"u1","type":"user_message","messageId":"m1","text":"","textOmitted":true,"runId":"run","ordinal":1}}]}`),
      1,
      false,
    );
    expect(projection.conversation().messages.map((message) => message.text)).toEqual(["Deduped prompt"]);
    projection.apply(event("message.updated", `{"id":"m2","role":"assistant","text":"Deduped answer"}`), 2, true);
    projection.apply(
      event("turn-item.updated", `{"id":"a1","type":"assistant_message","messageId":"m2","text":"","textOmitted":true,"streaming":true,"runId":"run","ordinal":2}`),
      3,
      true,
    );
    expect(projection.conversation().messages.map((message) => message.text)).toEqual(["Deduped prompt", "Deduped answer"]);
    expect(projection.hasUserMessages).toBe(true);
  });

  test("orders live local turns and hides rolled-back or undelivered rows", () => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},
       "runs":[{"id":"old","status":"completed","ordinal":1},{"id":"current","status":"running","ordinal":2}],
       "visibleTurnItems":[
         {"position":0,"visibility":"inherited","item":{"id":"parent","type":"assistant_message","text":"Shared context","runId":"old","ordinal":1000}},
         {"position":1,"visibility":"local","item":{"id":"prompt","type":"user_message","text":"Current prompt","runId":"current","ordinal":200}},
         {"position":2,"visibility":"local","item":{"id":"answer","type":"assistant_message","text":"Current answer","runId":"current","ordinal":220}}]}`),
      1,
      true,
    );
    projection.apply(event("turn-item.updated", `{"id":"active","type":"assistant_message","text":"Unfinished work","runId":"current","ordinal":100}`), 2, true);
    projection.apply(event("turn-item.updated", `{"id":"late","type":"assistant_message","text":"Older work","runId":"old","ordinal":110}`), 3, true);
    projection.apply(event("turn-item.updated", `{"id":"early","type":"assistant_message","text":"First reply","runId":"current","ordinal":210}`), 4, true);
    expect(projection.conversation().messages.map((message) => message.text)).toEqual([
      "Shared context",
      "Unfinished work",
      "Current prompt",
      "First reply",
      "Current answer",
    ]);
    expect(projection.conversation().hasEarlierMessages).toBe(true);

    projection.apply(event("run.created", `{"id":"queued","status":"queued","ordinal":3}`), 5, true);
    projection.apply(
      event("turn-item.updated", `{"id":"held","type":"user_message","inputIntent":"queued_turn","text":"Never delivered","runId":"queued","ordinal":300}`),
      6,
      true,
    );
    projection.apply(event("run.updated", `{"id":"queued","status":"cancelled","ordinal":3,"startedAt":null}`), 7, true);
    expect(projection.conversation().messages.some((message) => message.text === "Never delivered")).toBe(false);

    projection.apply(event("run.updated", `{"id":"current","status":"rolled_back","ordinal":2}`), 8, true);
    expect(projection.conversation().messages.map((message) => message.text)).toEqual(["Shared context"]);
  });

  test("a snapshot's visit mark is the newest host time it shows", () => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},
       "runs":[{"id":"run","status":"completed","ordinal":1,"completedAt":"2026-11-24T12:00:03.250Z"}],
       "visibleTurnItems":[
         {"position":0,"item":{"id":"prompt","type":"user_message","text":"Hi","runId":"run","ordinal":1,"updatedAt":"2026-11-24T12:00:01.000Z"}},
         {"position":1,"item":{"id":"answer","type":"assistant_message","text":"Hello","runId":"run","ordinal":2,"updatedAt":"2026-11-24T12:00:03.100Z"}}]}`),
      1,
      false,
    );
    // The host's unread mark compares the run's completion, which follows its reply's last update.
    expect(projection.visitMark()).toBe("2026-11-24T12:00:03.250Z");
    projection.apply(event("run.created", `{"id":"next","status":"running","ordinal":2}`), 2, true);
    projection.apply(
      event("turn-item.updated", `{"id":"next","type":"user_message","text":"Again","runId":"next","ordinal":3,"updatedAt":"2026-11-24T12:00:07.000Z"}`),
      3,
      true,
    );
    expect(projection.visitMark()).toBe("2026-11-24T12:00:07.000Z");
    projection.apply(event("run.created", `{"id":"queued","status":"queued","ordinal":3}`), 4, true);
    projection.apply(
      event(
        "turn-item.updated",
        `{"id":"held","type":"user_message","inputIntent":"queued_turn","text":"Later","runId":"queued","ordinal":4,"updatedAt":"2026-11-24T12:00:09.000Z"}`,
      ),
      5,
      true,
    );
    expect(projection.visitMark()).toBe("2026-11-24T12:00:07.000Z");
    projection.apply(
      event("run.updated", `{"id":"queued","status":"cancelled","ordinal":3,"startedAt":null,"completedAt":"2026-11-24T12:00:10.000Z"}`),
      6,
      true,
    );
    expect(projection.conversation().isWorking).toBe(true);
    // A queued cancellation doesn't supersede the run that is still working.
    expect(projection.visitMark()).toBe("2026-11-24T12:00:07.000Z");
    projection.apply(event("run.updated", `{"id":"next","status":"completed","ordinal":2,"completedAt":"2026-11-24T12:00:11.000Z"}`), 7, true);
    expect(projection.visitMark()).toBe("2026-11-24T12:00:11.000Z");
  });

  test.each(["cancelled", "rolled_back"])("reopening a settled Space visits through its %s change", (status) => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},
       "runs":[{"id":"earlier","status":"completed","ordinal":1,"completedAt":"2026-11-24T12:00:05.000Z"},
               {"id":"latest","status":"${status}","ordinal":2,"startedAt":null,"completedAt":"2026-11-24T12:00:10.000Z"}],
       "visibleTurnItems":[]}`),
      1,
      false,
    );
    const opened = projection.conversation();
    expect(opened.isWorking).toBe(false);
    expect(opened.messages).toEqual([]);
    const mark = projection.visitMark() ?? "";
    const unread = (visited: string) =>
      space(
        json(`{"id":"thread","status":"${status}","latestRunCompletedAt":"2026-11-24T12:00:10.000Z","lastVisitedAt":"${visited}"}`),
        undefined,
        new Map(),
      )?.isUnread;
    expect(unread("2026-11-24T12:00:05.000Z")).toBe(true);
    expect(unread(mark)).toBe(false);
  });

  test("delivery restores a held prompt loaded in the snapshot", () => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},"runs":[{"id":"queued","status":"queued","ordinal":1}],
       "turnItems":[{"id":"held","type":"user_message","inputIntent":"queued_turn","text":"Held","runId":"queued","ordinal":100}],
       "visibleTurnItems":[]}`),
      1,
      false,
    );
    expect(projection.conversation().messages).toEqual([]);
    projection.apply(event("run.updated", `{"id":"queued","status":"preparing","ordinal":1}`), 2, true);
    expect(projection.conversation().messages.map((message) => message.text)).toEqual(["Held"]);
  });

  test("attachments and tools read as Botto's messages", () => {
    const projection = new ThreadProjection(
      json(`{"thread":{"id":"thread"},"runs":[],
       "visibleTurnItems":[
         {"position":0,"item":{"id":"u","type":"user_message","text":"See file","ordinal":1,
           "attachments":[{"type":"file","id":"att-1","name":"notes.txt","mimeType":"text/plain","sizeBytes":5}]}},
         {"position":1,"item":{"id":"c","type":"command_execution","input":"ls","output":"a b","ordinal":2}},
         {"position":2,"item":{"id":"s","type":"file_search","patterns":["*.md","*.txt"],"ordinal":3}},
         {"position":3,"item":{"id":"x","type":"reasoning","text":"hidden","ordinal":4}}]}`),
      1,
      false,
    );
    const messages = projection.conversation().messages;
    expect(messages.map((message) => message.role)).toEqual(["user", "tool", "tool"]);
    expect(messages[0]?.attachments).toEqual([{ name: "notes.txt", path: "t3-attachment:att-1", mimeType: "text/plain", byteCount: 5 }]);
    expect(messages[1]).toMatchObject({ text: "ls\na b", toolName: "Command" });
    expect(messages[2]).toMatchObject({ text: "*.md, *.txt", toolName: "file search" });
  });
});

describe("a failed run says why (W34)", () => {
  // The engine's own words for a run that failed without a provider, as the pinned engine writes them.
  const noProvider =
    "Claude Code process exited with code 127 before it started. Check the server logs for the provider's output, then retry the turn.";
  const error = (id: string, failure: string, extra = "") =>
    `{"id":"${id}","type":"error","runId":"run","status":"failed","title":"Provider error","ordinal":2,
      "updatedAt":"2026-11-24T12:01:03Z","failure":${failure}${extra}}`;
  const failedRun = (items: string, status = "failed") =>
    json(`{"thread":{"id":"thread"},"runs":[{"id":"run","status":"${status}","ordinal":1,"providerInstanceId":"claudeAgent"}],
      "visibleTurnItems":[{"position":0,"item":{"id":"u","type":"user_message","text":"Hello","runId":"run","ordinal":1}}${items}]}`);

  // BottoCore's one failure case (T3ProjectionMapperTests): a live failed run reacts with "failed".
  test("a live failed run reacts", () => {
    const projection = new ThreadProjection(json(`{"thread":{"id":"thread"},"runs":[{"id":"run","status":"running","ordinal":1}]}`), 1, false);
    projection.apply(event("run.updated", `{"id":"run","status":"failed","ordinal":1,"completedAt":"2026-11-24T12:01:04Z"}`), 2, true);
    expect(projection.activity.reaction).toBe("failed");
  });

  test("the engine's error item reads as a failure, its words kept as text and its class as the reason", () => {
    const projection = new ThreadProjection(
      failedRun(`,{"position":1,"item":${error("e", `{"class":"provider_error","message":"${noProvider}","code":null,"retryable":null}`)}}`),
      1,
      false,
    );
    const [, failure] = projection.conversation().messages;
    expect(failure).toEqual({
      id: "e",
      role: "failure",
      text: noProvider,
      timestamp: "2026-11-24T12:01:03.000Z",
      attachments: [],
      failure: { reason: "provider", providerInstanceId: "claudeAgent" },
    });
  });

  test.each([
    ["usage_limit", "usageLimit"],
    ["provider_error", "provider"],
    ["transport_error", "connection"],
    ["permission_error", "permission"],
    ["validation_error", "request"],
    ["unknown", "unknown"],
    ["a_class_from_a_newer_engine", "unknown"],
  ])("T3's %s class is the %s reason", (failureClass, reason) => {
    const projection = new ThreadProjection(
      failedRun(`,{"position":1,"item":${error("e", `{"class":"${failureClass}","message":"Words","code":null,"retryable":null}`)}}`),
      1,
      false,
    );
    expect(projection.conversation().messages.at(-1)?.failure?.reason).toBe(reason);
  });

  test("a usage limit says when it resets", () => {
    const projection = new ThreadProjection(
      failedRun(
        `,{"position":1,"item":${error("e", `{"class":"usage_limit","message":"Limit","code":"rate_limit","retryable":false,"resetAt":"2026-11-24T15:40:00Z"}`)}}`,
      ),
      1,
      false,
    );
    expect(projection.conversation().messages.at(-1)?.failure).toEqual({
      reason: "usageLimit",
      providerInstanceId: "claudeAgent",
      resetAt: "2026-11-24T15:40:00.000Z",
    });
  });

  test("an error the provider retries through stays out while the run works, and a failed run shows its last error once", () => {
    const retrying = `,{"position":1,"item":${error(
      "first",
      `{"class":"transport_error","message":"Socket closed","code":null,"retryable":true}`,
      `,"retry":{"attempt":1,"maxAttempts":3,"retryDelayMs":1000}`,
    )}}`;
    const working = new ThreadProjection(failedRun(retrying, "running"), 1, false);
    expect(working.conversation().messages.map((message) => message.role)).toEqual(["user"]);
    expect(working.conversation().isWorking).toBe(true);

    const last = `,{"position":2,"item":${error("last", `{"class":"transport_error","message":"Gave up","code":null,"retryable":false}`).replace('"ordinal":2', '"ordinal":3')}}`;
    const failed = new ThreadProjection(failedRun(retrying + last), 1, false);
    expect(failed.conversation().messages.map((message) => [message.role, message.text])).toEqual([
      ["user", "Hello"],
      ["failure", "Gave up"],
    ]);
  });

  test.each(["completed", "interrupted", "cancelled"])("an error in a run that %s isn't why it stopped", (status) => {
    const item = `,{"position":1,"item":${error("e", `{"class":"provider_error","message":"Hiccup","code":null,"retryable":null}`)}}`;
    expect(new ThreadProjection(failedRun(item, status), 1, false).conversation().messages.map((message) => message.role)).toEqual(["user"]);
  });

  test("a retried error shows once its run fails live, even with no final error", () => {
    const retrying = `,{"position":1,"item":${error(
      "only",
      `{"class":"transport_error","message":"Socket closed","code":null,"retryable":true}`,
      `,"retry":{"attempt":3,"maxAttempts":3,"retryDelayMs":1000}`,
    )}}`;
    const projection = new ThreadProjection(failedRun(retrying, "running"), 1, false);
    expect(projection.conversation().messages.map((message) => message.role)).toEqual(["user"]);
    projection.apply(event("run.updated", `{"id":"run","status":"failed","ordinal":1,"providerInstanceId":"claudeAgent"}`), 2, true);
    expect(projection.conversation().messages.at(-1)).toMatchObject({ role: "failure", text: "Socket closed", failure: { reason: "connection" } });
  });

  test("an error that arrives live joins the conversation", () => {
    const projection = new ThreadProjection(failedRun("", "running"), 1, false);
    projection.apply(event("turn-item.updated", error("e", `{"class":"permission_error","message":"401","code":"auth","retryable":false}`).replaceAll("\n", "")), 2, true);
    projection.apply(event("run.updated", `{"id":"run","status":"failed","ordinal":1,"providerInstanceId":"claudeAgent"}`), 3, true);
    expect(projection.conversation().messages.at(-1)).toMatchObject({ role: "failure", text: "401", failure: { reason: "permission" } });
    expect(projection.activity.reaction).toBe("failed");
  });
});

describe("answers to a question request", () => {
  test.each([
    ["Codex's choices with no custom-answer flag", { options: [{ label: "Swift" }] }, false],
    ["explicitly choice-only", { options: [{ label: "Swift" }], allowCustomAnswer: false }, false],
    ["choices and a custom answer", { options: [{ label: "Swift" }], allowCustomAnswer: true }, true],
    ["free text without choices", { options: [] }, true],
  ])("projects text entry for %s", (_name, fields, allowsTextAnswer) => {
    const request = { id: "question", kind: "user_input", status: "pending" };
    const item = { questions: [{ id: "language", header: "Language", question: "Which language?", ...fields }] };
    const projected = pendingRequest(request, item)!;
    expect(projected).toMatchObject({ kind: "question", allowsTextAnswer });
    expect(requestAnswers({ kind: "text", text: "Kotlin" }, projected)).toEqual(
      allowsTextAnswer ? { language: "Kotlin" } : undefined,
    );
  });

  test("hands off a question that disallows text and supplies no choices", () => {
    const request = { id: "question", kind: "user_input", status: "pending" };
    const questions = [{ id: "language", header: "Language", question: "Which language?", options: [], allowCustomAnswer: false }];
    const projected = pendingRequest(request, { questions })!;
    expect(projected).toMatchObject({ kind: "unsupported" });
    expect(requestAnswers({ kind: "text", text: "Kotlin" }, projected)).toBeUndefined();
  });

  const questions = JSON.parse(`[
    {"id":"language","header":"Language","question":"Which language?","options":[{"label":"Swift","value":"swift"},{"label":"Rust","value":"rust"}]},
    {"id":"tools","question":"Which tools?","multiSelect":true,"required":true,"options":[{"label":"Git and grep","value":"git,grep"},{"label":"Make","value":"make"}]},
    {"id":"note","question":"Anything else?","required":false}
  ]`) as JsonObject[];
  const runtime = { id: "ask", kind: "user_input", status: "pending" };

  test.each([
    ["omitted", {}, { tools: [] }],
    ["optional", { required: false }, { tools: [] }],
    ["required", { required: true }, undefined],
  ] as const)("handles an empty multi-select whose required flag is %s", (_name, flag, expected) => {
    const question = { id: "tools", question: "Which tools?", multiSelect: true, options: [{ label: "Make", value: "make" }] };
    const request = pendingRequest(runtime, { questions: [{ ...question, ...flag }] })!;
    expect(requestAnswers({ kind: "answers", answers: {} }, request)).toEqual(expected);
    expect(requestAnswers({ kind: "answers", answers: { tools: [] } }, request)).toEqual(expected);
    expect(requestAnswers({ kind: "answers", answers: { tools: ["make"] } }, request)).toEqual({ tools: ["make"] });
  });

  test("hands off a group with a question that provides no answer controls", () => {
    const optional = { id: "note", question: "Anything else?", required: false, allowCustomAnswer: false, options: [] };
    const request = pendingRequest(runtime, { questions: [questions[0], optional] });
    expect(request).toMatchObject({ kind: "unsupported" });
  });

  test("exposes each question and submits selections and free text by question ID", () => {
    const request = pendingRequest(runtime, { questions })!;
    expect(request).toMatchObject({
      kind: "question",
      questions: [
        { id: "language", header: "Language", prompt: "Which language?", choices: [{ id: "swift", label: "Swift" }, { id: "rust", label: "Rust" }], allowsTextAnswer: false },
        { id: "tools", prompt: "Which tools?", multiSelect: true, allowsTextAnswer: false },
        { id: "note", prompt: "Anything else?", required: false, allowsTextAnswer: true },
      ],
    });
    expect(requestAnswers({ kind: "answers", answers: { tools: ["git,grep", "make"], language: ["swift"], note: "Line one.\nLine two." } }, request)).toEqual({
      language: "swift", tools: ["git,grep", "make"], note: "Line one.\nLine two.",
    });
    expect(requestAnswers({ kind: "answers", answers: { language: ["rust"], tools: ["make"] } }, request)).toEqual({
      language: "rust", tools: ["make"],
    });
  });

  test("only offers custom answers to the Claude questions that permit them", () => {
    const claude = { ...runtime, nativeRequestRef: { driver: "claudeAgent" } };
    const group = [{ ...questions[0], allowCustomAnswer: false }, questions[1]];
    const request = pendingRequest(claude, { questions: group })!;
    expect(request.questions?.map(({ allowsTextAnswer }) => allowsTextAnswer)).toEqual([false, true]);
    expect(requestAnswers({ kind: "answers", answers: { language: ["swift"], tools: "An editor" } }, request)).toEqual({
      language: "swift", tools: "An editor",
    });
  });

  test("refuses incomplete answers, unknown IDs and text for a choice-only question", () => {
    const request = pendingRequest(runtime, { questions })!;
    expect(requestAnswers({ kind: "answers", answers: { language: ["swift"] } }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "answers", answers: { tools: ["make"] } }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "answers", answers: { language: "Kotlin", tools: ["make"] } }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "answers", answers: { language: ["swift"], tools: ["make"], other: "Unexpected" } }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "answers", answers: { language: ["swift", "rust"], tools: ["make"] } }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "choice", choiceId: "swift" }, request)).toBeUndefined();
    expect(requestAnswers({ kind: "choice", choiceId: "rust" }, pendingRequest(runtime, { questions: questions.slice(0, 1) })!)).toEqual({ language: "rust" });
  });
});
