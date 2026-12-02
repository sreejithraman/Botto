import type { BotStatus, Conversation } from "@botto/core/contract";
import { AvatarPresentationTracker, type AvatarPresentationInput } from "./presentation";

const start = 1_000;
const idle = { activity: "idle", enteredAt: 0 };
const main = (activity?: BotStatus | "unavailable", observedAt = start) => ({ id: "main", activity, observedAt });
const sibling = (activity?: BotStatus | "unavailable", observedAt = start) => ({ id: "sibling", activity, observedAt });
const live = (patch: Partial<Conversation> = {}): Conversation => ({
  spaceId: "main", selection: "main-opening", messages: [], hasEarlierMessages: false,
  pendingRequests: [], queuedMessages: [], isWorking: false, ...patch,
});

function workspace(patch: Partial<AvatarPresentationInput> = {}) {
  const tracker = new AvatarPresentationTracker();
  let input: AvatarPresentationInput = {
    connection: "connected", profileId: "bot", spaces: [main(), sibling()], openingSpaceId: "main", ...patch,
  };
  const update = (patch: Partial<AvatarPresentationInput> = {}, now = start) => {
    input = { ...input, ...patch };
    return tracker.update(input, now);
  };
  return { update };
}

test("startup and restored activity use the neutral face until activity is observed", () => {
  const { update } = workspace({ connection: "disconnected" });
  expect(update()).toEqual({ profile: idle, selectedSpace: idle });
  expect(update({ connection: "connected" })).toEqual({ profile: idle, selectedSpace: idle });
});

test.each(["idle", "working", "waiting"] as const)("opening preserves the target's observed %s and clock", (activity) => {
  const { update } = workspace({ spaces: [main(activity), sibling("idle")] });
  const before = update().selectedSpace;
  expect(before.activity).toBe(activity === "waiting" ? "needsYou" : activity);
  expect(before.workStartedAt).toBe(activity === "working" ? start : undefined);
  expect(update({}, start + 5).selectedSpace).toEqual(before);
  expect(update({ spaces: [main("waiting", start + 5), sibling("idle")] }, start + 5).selectedSpace.activity).toBe("needsYou");
  expect(update({ conversation: live() }, start + 5).selectedSpace.activity).toBe("idle");
});

test("roster activity fills incomplete coverage and explicit failure sleeps until recovery", () => {
  const { update } = workspace({ rosterStatus: "waiting", directoryComplete: true, conversation: live(), spaces: [main(), sibling("idle")] });
  expect(update().profile.activity).toBe("idle");
  expect(update({ directoryComplete: false, spaces: [main(), sibling()] }).profile.activity).toBe("needsYou");
  expect(update({ rosterStatus: "idle", directoryComplete: true, spaces: [main(), sibling("unavailable")] }).profile.activity).toBe("unavailable");
  const bothUnavailable = update({ conversation: undefined, spaces: [main("unavailable"), sibling()] });
  expect(bothUnavailable.profile.activity).toBe("unavailable");
  expect(bothUnavailable.selectedSpace.activity).toBe("unavailable");
  const working = update({ spaces: [main("working", start + 5), sibling()] }, start + 5);
  expect(working.profile.activity).toBe("working");
  expect(working.selectedSpace.activity).toBe("working");
  expect(update({ connection: "connecting" })).toEqual({ profile: idle, selectedSpace: idle });
  expect(update({ connection: "connected", spaces: [main(), sibling()] })).toEqual({ profile: idle, selectedSpace: idle });
});

test("switching Spaces preserves the old selection until opening completes without lending work to the new selection", () => {
  const { update } = workspace({ conversation: live({ isWorking: true }) });
  expect(update().selectedSpace.activity).toBe("working");
  expect(update({ openingSpaceId: "sibling" }).selectedSpace.activity).toBe("working");
  const switched = update({ spaces: [main("working"), sibling()], conversation: live({ spaceId: "sibling", selection: "sibling-opening" }) });
  expect(switched.selectedSpace.activity).toBe("idle");
  expect(switched.profile.activity).toBe("working");
});

test.each(["succeeded", "failed"] as const)("a %s reaction requires current idle across the profile", (reaction) => {
  const { update } = workspace({ conversation: live() });
  expect(update().profile.activity).toBe("idle");
  const reacted = update({ conversation: live({ activity: { reaction } }) }, start + 5);
  expect(reacted.profile.activity).toBe("idle");
  expect(reacted.selectedSpace).toMatchObject({ activity: reaction, enteredAt: start + 5 });
  const covered = update({ spaces: [main(), sibling("idle")] }, start + 10);
  expect(covered.profile).toEqual(reacted.selectedSpace);
});

test("work and phase clocks are shared across scopes and sibling attention takes precedence", () => {
  const { update } = workspace({
    spaces: [main(), sibling("idle")],
    conversation: live({ isWorking: true, activity: { phase: "thinking", workStartedAt: new Date(start).toISOString() } }),
  });
  expect(update().selectedSpace).toEqual({ activity: "thinking", enteredAt: start, workStartedAt: start });
  const tools = live({ isWorking: true, activity: {
    phase: "tools", workStartedAt: new Date(start).toISOString(), phaseStartedAt: new Date(start + 5).toISOString(),
  } });
  const next = update({ conversation: tools }, start + 5);
  expect(next.profile).toEqual(next.selectedSpace);
  expect(next.profile).toEqual({ activity: "tools", enteredAt: start + 5, workStartedAt: start });
  const attention = update({ spaces: [main(), sibling("waiting", start + 10)] }, start + 10);
  expect(attention.profile.activity).toBe("needsYou");
  expect(attention.selectedSpace).toEqual(next.selectedSpace);
  expect(update({ spaces: [main(), sibling("idle", start - 5)] }, start + 15)).toEqual(attention);
});

test("completion retains its time through refresh and retires on new work, selection or reconnection", () => {
  const { update } = workspace({ conversation: live(), spaces: [main(), sibling("idle")] });
  update();
  const completed = update({ conversation: live({ activity: { reaction: "succeeded" } }) }, start + 5).selectedSpace;
  expect(completed.activity).toBe("succeeded");
  expect(update({ conversation: live() }, start + 30).selectedSpace).toEqual(completed);
  expect(update({ conversation: live({ isWorking: true }) }).selectedSpace.activity).toBe("working");
  expect(update({ conversation: live() }).selectedSpace.activity).toBe("idle");
  expect(update({ conversation: live({ activity: { reaction: "failed" } }) }).selectedSpace.activity).toBe("failed");
  expect(update({ conversation: live({ selection: "second", activity: { reaction: "failed" } }) }).selectedSpace.activity).toBe("idle");
  expect(update({ connection: "disconnected" }).selectedSpace.activity).toBe("offline");
  expect(update({ connection: "connected" }).selectedSpace.activity).toBe("idle");
  expect(update({
    profileId: "other", spaces: [], openingSpaceId: undefined, conversation: live({ isWorking: true }),
  }).selectedSpace.activity).toBe("idle");
});

test("repeated sibling work observations keep the profile work clock", () => {
  const { update } = workspace({ conversation: live(), spaces: [main(), sibling("working")] });
  const first = update();
  expect(first.selectedSpace).toEqual(idle);
  expect(first.profile).toEqual({ activity: "working", enteredAt: start, workStartedAt: start });
  expect(update({ spaces: [main(), sibling("working", start + 10)] }, start + 10)).toEqual(first);
});

test("opening a working Space keeps both observed clocks when the live phase has no start time", () => {
  const { update } = workspace({ spaces: [main("working"), sibling("idle")] });
  const before = update().selectedSpace;
  expect(update({ conversation: live({ isWorking: true }) }, start + 5).selectedSpace).toEqual(before);
});
