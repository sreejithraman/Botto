import { describe, expect, it } from "vitest";

import { FakeBottoService } from "../fake/fakeService.ts";
import type { Conversation, ServiceSnapshot } from "./model.ts";
import { applyEvent, emptySnapshot, watchSnapshot } from "./snapshot.ts";

const conversation = (spaceId: string): Conversation => ({
  spaceId,
  selection: `${spaceId}-1`,
  messages: [],
  hasEarlierMessages: false,
  pendingRequests: [],
  queuedMessages: [],
  isWorking: false,
});

it("shows a live change before the first snapshot resolves and retires the selection on loss", async () => {
  const service = new FakeBottoService();
  const seen: ServiceSnapshot[] = [];
  const stop = watchSnapshot(service, (snapshot) => seen.push(snapshot), (error) => { throw error; });
  await service.renameBot("Renamed before load");
  expect(seen[0]?.bot?.name).toBe("Renamed before load");

  const id = seen[0]!.spaces[0]!.id;
  await service.selectSpace(id);
  expect(seen.at(-1)?.conversation?.spaceId).toBe(id);
  const beforeLoss = seen.length;
  await service.disconnect();
  expect(seen[beforeLoss]?.connection.state).toBe("disconnected");
  expect(seen[beforeLoss]?.conversation).toBeUndefined();
  expect(seen[beforeLoss]?.selectedSpaceId).toBeUndefined();
  stop();
  await service.connect();
  expect(seen.at(-1)?.connection.state).toBe("disconnected");
});

describe("applyEvent", () => {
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
