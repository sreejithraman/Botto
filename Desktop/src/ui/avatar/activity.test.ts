import { DONE_TURN_S, STATES } from "open-bot-avatar";
import { describe, expect, it } from "vitest";

import type { Conversation, Space } from "../../contract/model.ts";
import { activityOf, avatarLook, botActivities } from "./activity.ts";

const connected = { state: "connected" } as const;
const space = (status: Space["status"]): Space => ({
  id: "s",
  title: "Space",
  isMain: false,
  isPinned: false,
  isArchived: false,
  isUnread: false,
  status,
  preview: "",
  hasMessages: true,
});
const conversation = (patch: Partial<Conversation>): Conversation => ({
  spaceId: "s",
  messages: [],
  hasEarlierMessages: false,
  pendingRequests: [],
  queuedMessages: [],
  isWorking: false,
  ...patch,
});

describe("avatarLook", () => {
  it("maps every activity to an engine state, covering all six", () => {
    expect(Object.fromEntries(botActivities.map((activity) => [activity, avatarLook(activity, 0)]))).toEqual({
      idle: { state: "idle", mood: "neutral", still: false },
      working: { state: "working", mood: "neutral", still: false },
      thinking: { state: "thinking", mood: "neutral", still: false },
      tools: { state: "working", mood: "neutral", still: false },
      replying: { state: "working", mood: "happy", still: false },
      needsYou: { state: "waiting", mood: "neutral", still: false },
      succeeded: { state: "done", mood: "happy", still: false, until: DONE_TURN_S },
      failed: { state: "blocked", mood: "neutral", still: false },
      offline: { state: "idle", mood: "neutral", still: true },
    });
    expect(new Set(botActivities.map((activity) => avatarLook(activity, 0).state))).toEqual(new Set(STATES));
  });

  it("celebrates a turn that succeeded once, then rests", () => {
    expect(avatarLook("succeeded", DONE_TURN_S - 0.01).state).toBe("done");
    expect(avatarLook("succeeded", DONE_TURN_S)).toEqual({ state: "idle", mood: "neutral", still: false });
    expect(avatarLook("succeeded", Infinity).state).toBe("idle");
  });

  it("holds a failed turn's mark until the next activity", () => {
    expect(avatarLook("failed", 3600).state).toBe("blocked");
  });
});

describe("activityOf", () => {
  it("shows a lost connection as offline, and a connection in progress as idle", () => {
    expect(activityOf({ connection: { state: "disconnected" }, space: space("working") })).toBe("offline");
    expect(activityOf({ connection: { state: "connecting" }, space: space("working") })).toBe("idle");
  });

  it("reads a Space's coarse status", () => {
    expect(activityOf({ connection: connected, space: space("idle") })).toBe("idle");
    expect(activityOf({ connection: connected, space: space("working") })).toBe("working");
    expect(activityOf({ connection: connected, space: space("waiting") })).toBe("needsYou");
    expect(activityOf({ connection: connected })).toBe("idle");
  });

  it("prefers the open conversation's live state: requests, then the Work phase, then the Turn reaction", () => {
    const request = { id: "r", kind: "approval", title: "Run it?", detail: "", choices: [] } as const;
    expect(
      activityOf({
        connection: connected,
        space: space("working"),
        conversation: conversation({ isWorking: true, pendingRequests: [request], activity: { phase: "tools" } }),
      }),
    ).toBe("needsYou");
    for (const phase of ["working", "thinking", "tools", "replying"] as const) {
      expect(activityOf({ connection: connected, conversation: conversation({ isWorking: true, activity: { phase } }) })).toBe(phase);
    }
    expect(activityOf({ connection: connected, conversation: conversation({ isWorking: true }) })).toBe("working");
    expect(activityOf({ connection: connected, conversation: conversation({ activity: { reaction: "succeeded" } }) })).toBe("succeeded");
    expect(activityOf({ connection: connected, conversation: conversation({ activity: { reaction: "failed" } }) })).toBe("failed");
    expect(activityOf({ connection: connected, space: space("idle"), conversation: conversation({}) })).toBe("idle");
  });
});
