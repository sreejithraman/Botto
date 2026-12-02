import { describe, expect, test } from "vitest";

import type { Conversation, PendingRequest, Space } from "@botto/core/contract";
import { awayNotes, homeSummary, needsYouItems, shortTime } from "./spaceOrder.ts";

const space = (id: string, fields: Partial<Space> = {}): Space => ({
  id,
  title: id,
  isMain: false,
  isPinned: false,
  isArchived: false,
  isUnread: false,
  status: "idle",
  preview: "",
  hasMessages: true,
  pendingRequests: [],
  ...fields,
});
const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`;
const ids = (spaces: readonly Space[]) => spaces.map((entry) => entry.id);

describe("Needs you", () => {
  const approval: PendingRequest = { id: "r1", kind: "approval", title: "Order trays", detail: "$18", choices: [{ id: "accept", label: "Allow" }] };
  const garden = space("garden", { status: "waiting", pendingRequests: [{ id: "r1", kind: "approval", title: "Order trays" }] });
  const quiet = space("quiet", { status: "waiting" });
  const conversation = (spaceId: string, pendingRequests: PendingRequest[]): Conversation => ({
    spaceId,
    selection: `${spaceId}-1`,
    messages: [],
    hasEarlierMessages: false,
    pendingRequests,
    queuedMessages: [],
    isWorking: false,
  });

  test("a closed Space shows its summaries; the open Space shows its full requests", () => {
    expect(needsYouItems([garden, quiet, space("idle")], undefined).map((item) => `${item.kind}:${item.space.id}`)).toEqual([
      "summary:garden",
      "waiting:quiet",
    ]);
    const open = needsYouItems([garden], conversation("garden", [approval]));
    expect(open).toEqual([{ kind: "request", space: garden, request: approval, selection: "garden-1" }]);
  });

  test("an answered request leaves the card at once, before the Space list catches up", () => {
    // The Space list still says it waits, with the request, until its own update arrives.
    expect(needsYouItems([garden], conversation("garden", []))).toEqual([]);
    // A Space that waits with no request listed still shows, open or not.
    const bare = space("bare", { status: "waiting" });
    expect(needsYouItems([bare], conversation("bare", []))).toEqual([{ kind: "waiting", space: bare }]);
  });
});

describe("the greeting and notes", () => {
  test("says what needs you, what's new and what's busy", () => {
    const cards = [
      space("main", { isMain: true }),
      space("Garden", { status: "waiting" }),
      space("Japan", { isUnread: true }),
      space("Running", { status: "working" }),
    ];
    expect(homeSummary(cards)).toBe("Garden needs a decision from you. There’s news in Japan. I’m busy with Running.");
    expect(homeSummary([space("main", { isMain: true })])).toMatch(/^It’s just us so far/u);
    expect(homeSummary([space("main", { isMain: true }), space("x")])).toBe("All caught up. What are we getting into?");
  });

  test("while you were away lists news, then busy Spaces, never what needs you", () => {
    const notes = awayNotes([
      space("waiting", { status: "waiting", isUnread: true, updatedAt: day(29) }),
      space("busy", { status: "working" }),
      space("busy-news", { status: "working", isUnread: true }),
      space("news", { isUnread: true, updatedAt: day(28) }),
      space("archived", { isUnread: true, isArchived: true }),
    ]);
    expect(ids(notes)).toEqual(["news", "busy", "busy-news"]);
  });

  test("short times", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    expect(shortTime("2026-11-29T11:59:40Z", now)).toBe("now");
    expect(shortTime("2026-11-29T11:15:00Z", now)).toBe("45m");
    expect(shortTime("2026-11-29T04:00:00Z", now)).toBe("8h");
    expect(shortTime("2026-11-18T12:00:00Z", now)).toBe("Nov 18");
    expect(shortTime(undefined, now)).toBe("");
  });
});
