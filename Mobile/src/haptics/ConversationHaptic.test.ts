import { FakeBottoService } from "@botto/core/fake";
import { createConversationHaptics } from "./conversation";
import { createHaptics } from "./policy";

async function fixture() {
  const play = jest.fn();
  const cancel = jest.fn();
  const service = new FakeBottoService();
  const opened = (await service.selectSpace("thread-garden"))!;
  const reader = opened.selection;
  const feedback = createConversationHaptics({ play, cancel });
  feedback.setReader(reader);
  feedback.setVisible(reader, true);
  feedback.observe(reader, { lineage: "live" });

  async function send(text: string, receipt: Promise<void>) {
    const finish = feedback.beginAction(reader);
    await receipt;
    await service.send({ spaceId: opened.spaceId, selection: reader, text, attachments: [] });
    finish("accepted");
  }

  return { play, cancel, feedback, reader, send };
}

test("each accepted send waits for its receipt", async () => {
  const { play, send } = await fixture();
  const receipt = Promise.withResolvers<void>();
  const pending = send("First", receipt.promise);
  expect(play).not.toHaveBeenCalled();
  receipt.resolve();
  await pending;
  await send("Second", Promise.resolve());
  expect(play.mock.calls).toEqual([["accepted"], ["accepted"]]);
});

test.each(["covered", "another Space", "disconnected"] as const)(
  "an old receipt stays quiet once the conversation is %s",
  async (condition) => {
    const { play, feedback, reader, send } = await fixture();
    const receipt = Promise.withResolvers<void>();
    const pending = send("Old reader", receipt.promise);
    if (condition === "covered") feedback.setVisible(reader, false);
    else feedback.setReader(condition === "disconnected" ? null : "another reader");
    receipt.resolve();
    await pending;
    feedback.setReader(reader);
    feedback.setVisible(reader, true);
    expect(play).not.toHaveBeenCalled();
  },
);

test("a refreshed access grant keeps the same reader eligible for feedback", async () => {
  const { play, feedback, reader, send } = await fixture();
  const receipt = Promise.withResolvers<void>();
  const pending = send("Still current", receipt.promise);
  feedback.setReader(reader);
  feedback.observe(reader, { lineage: "live" });
  receipt.resolve();
  await pending;
  expect(play.mock.calls).toEqual([["accepted"]]);
});

test("a receipt still plays if the same reader is visible again before it arrives", async () => {
  const { play, feedback, reader, send } = await fixture();
  const receipt = Promise.withResolvers<void>();
  const pending = send("Still current", receipt.promise);
  feedback.setVisible(reader, false);
  feedback.setVisible(reader, true);
  receipt.resolve();
  await pending;
  expect(play.mock.calls).toEqual([["accepted"]]);
});

test("failure, uncertainty and cancellation reflect the actual outcome once", async () => {
  const { play, feedback, reader } = await fixture();
  const finish = feedback.beginAction(reader);
  finish("uncertain");
  finish("accepted");
  feedback.beginAction(reader)("failed");
  feedback.beginAction(reader)("cancelled");
  expect(play.mock.calls).toEqual([["warning"], ["error"]]);
});

test.each([
  ["succeeded", "replyFinished"],
  ["failed", "error"],
] as const)("a live %s turn is consumed across repeated or covered observations", async (kind, event) => {
  const { play, feedback, reader } = await fixture();
  const update = { lineage: "live", reaction: { id: "turn-1", kind } };
  feedback.observe(reader, update);
  feedback.observe(reader, update);
  feedback.setVisible(reader, false);
  feedback.observe(reader, { lineage: "live", reaction: { id: "turn-2", kind } });
  feedback.setVisible(reader, true);
  feedback.observe(reader, update);
  feedback.observe(reader, { lineage: "live", reaction: { id: "turn-2", kind } });
  expect(play.mock.calls).toEqual([[event]]);
});

test("a restored request stays quiet and a new actionable request knocks once", async () => {
  const { play, feedback, reader } = await fixture();
  const cached = { lineage: "restored", signal: { id: "restored request", kind: "request" as const } };
  feedback.observe(reader, cached);
  feedback.observe(reader, cached);
  feedback.observe(reader, { lineage: "restored", signal: { id: "new request", kind: "request" } });
  feedback.observe(reader, cached);
  expect(play.mock.calls).toEqual([["attention"]]);
});

test.each([false, true])("Stop needs a receipt and a verified outcome, signal first: %s", async (signalFirst) => {
  const { play, feedback, reader } = await fixture();
  const finish = feedback.beginStop(reader, "active turn");
  const stopped = {
    lineage: "live",
    signal: { id: "stop-1", turnId: "active turn", kind: "stopped" as const },
  };
  feedback.observe(reader, {
    lineage: "live",
    signal: { id: "earlier stop", turnId: "earlier turn", kind: "stopped" },
  });
  if (signalFirst) feedback.observe(reader, stopped);
  else finish("accepted");
  feedback.observe(reader, { lineage: "live" }); // An idle snapshot cannot confirm cancellation.
  expect(play).not.toHaveBeenCalled();

  if (signalFirst) finish("accepted");
  else feedback.observe(reader, stopped);
  feedback.observe(reader, stopped);
  expect(play.mock.calls).toEqual([["stopped"]]);
});

test("a stopped signal observed while covered cannot replay with a delayed receipt", async () => {
  const { play, feedback, reader } = await fixture();
  const finish = feedback.beginStop(reader, "active turn");
  feedback.setVisible(reader, false);
  const update = {
    lineage: "live",
    signal: { id: "stop-1", turnId: "active turn", kind: "stopped" as const },
  };
  feedback.observe(reader, update);
  feedback.setVisible(reader, true);
  finish("accepted");
  feedback.observe(reader, update);
  expect(play).not.toHaveBeenCalled();
});

test("a Stop chosen from a covering menu can play when the verified outcome appears", async () => {
  const { play, feedback, reader } = await fixture();
  feedback.setVisible(reader, false);
  const finish = feedback.beginStop(reader, "active turn");
  finish("accepted");
  expect(play).not.toHaveBeenCalled();
  feedback.setVisible(reader, true);
  feedback.observe(reader, {
    lineage: "live",
    signal: { id: "stop-1", turnId: "active turn", kind: "stopped" },
  });
  expect(play.mock.calls).toEqual([["stopped"]]);
});

test("natural completion wins over an outstanding Stop", async () => {
  const { play, feedback, reader } = await fixture();
  const finish = feedback.beginStop(reader, "active turn");
  feedback.observe(reader, { lineage: "live", reaction: { id: "done-1", kind: "succeeded" } });
  finish("accepted");
  feedback.observe(reader, {
    lineage: "live",
    signal: { id: "stop-1", turnId: "active turn", kind: "stopped" },
  });
  expect(play.mock.calls).toEqual([["replyFinished"]]);
});

test("a Stop failure still plays when the current turn already ended naturally", async () => {
  const { play, feedback, reader } = await fixture();
  const finish = feedback.beginStop(reader, "active turn");
  feedback.setVisible(reader, false);
  feedback.observe(reader, { lineage: "live", reaction: { id: "done-1", kind: "succeeded" } });
  feedback.setVisible(reader, true);
  finish("uncertain");
  finish("failed");
  expect(play.mock.calls).toEqual([["warning"]]);
});

test.each([false, true])("a warning reaches playback before a following reply delta, streaming: %s", async (streamingEnabled) => {
  const play = jest.fn();
  const policy = createHaptics({
    output: { play, cancel: jest.fn() },
    readPreferences: () => ({ mode: "playful", streamingEnabled }),
    writePreferences: jest.fn(),
    now: () => 10,
    isActive: () => true,
  });
  const feedback = createConversationHaptics(policy);
  const reader = "selected reader";
  feedback.setReader(reader);
  feedback.setVisible(reader, true);
  feedback.observe(reader, { lineage: "live" });
  feedback.beginAction(reader)("uncertain");
  feedback.observe(reader, { lineage: "live", signal: { id: "delta-1", kind: "replyText" } });
  expect(play.mock.calls).toEqual([[{ kind: "notification", style: "warning" }]]);
});

test("only new answer text in the visible opening requests streaming feedback", async () => {
  const { play, cancel, feedback, reader } = await fixture();
  feedback.observe(reader, { lineage: "live", signal: { id: "work", kind: "turnStarted" } });
  feedback.observe(reader, { lineage: "live" });
  feedback.observe("another reader", { lineage: "live", signal: { id: "other", kind: "replyText" } });
  feedback.setVisible(reader, false);
  const hidden = { lineage: "live", signal: { id: "hidden", kind: "replyText" as const } };
  feedback.observe(reader, hidden);
  feedback.setVisible(reader, true);
  feedback.observe(reader, hidden);
  const shown = { lineage: "live", signal: { id: "shown", kind: "replyText" as const } };
  feedback.observe(reader, shown);
  feedback.observe(reader, shown);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(play.mock.calls).toEqual([["streaming"]]);
});
