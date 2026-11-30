import { describe, expect, it } from "vitest";

import type { Conversation, ServiceSnapshot } from "./model.ts";
import { applyEvent, emptySnapshot } from "./snapshot.ts";

const conversation = (spaceId: string): Conversation => ({
  spaceId,
  selection: `${spaceId}-1`,
  messages: [],
  hasEarlierMessages: false,
  pendingRequests: [],
  queuedMessages: [],
  isWorking: false,
});

describe("applyEvent", () => {
  it("replaces connection, bot and spaces", () => {
    let snapshot: ServiceSnapshot = emptySnapshot;
    snapshot = applyEvent(snapshot, { type: "connection", connection: { state: "connected" } });
    snapshot = applyEvent(snapshot, {
      type: "bot",
      bot: { id: "b", name: "Pip", description: "", status: "idle" },
    });
    expect(snapshot.connection.state).toBe("connected");
    expect(snapshot.bot?.name).toBe("Pip");
    expect(applyEvent(snapshot, { type: "bot", bot: null }).bot).toBeUndefined();
  });

  it("keeps a conversation only for the selected Space", () => {
    let snapshot = applyEvent(emptySnapshot, { type: "selection", spaceId: "a" });
    snapshot = applyEvent(snapshot, { type: "conversation", conversation: conversation("b") });
    expect(snapshot.conversation).toBeUndefined();
    snapshot = applyEvent(snapshot, { type: "conversation", conversation: conversation("a") });
    expect(snapshot.conversation?.spaceId).toBe("a");
    snapshot = applyEvent(snapshot, { type: "selection", spaceId: "b" });
    expect(snapshot).toMatchObject({ selectedSpaceId: "b" });
    expect(snapshot.conversation).toBeUndefined();
    snapshot = applyEvent(snapshot, { type: "selection", spaceId: null });
    expect(snapshot.selectedSpaceId).toBeUndefined();
  });
});
