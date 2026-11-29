// Ports BottoCore's T3ChatShelfTests.
import { describe, expect, test } from "vitest";

import type { BotStatus, OutputFile, Space } from "../contract/model.ts";
import { displayTitle, greeting, initialSpace, liveSpaces, search, shelf, whileYouWereAway } from "./shelf.ts";

const now = Date.UTC(2026, 10, 18, 12);

function space(
  id: string,
  hoursAgo: number | undefined,
  options: { main?: boolean; pinned?: boolean; archived?: boolean; unread?: boolean; status?: BotStatus; preview?: string } = {},
): Space {
  return {
    id,
    title: id,
    isMain: options.main ?? false,
    isPinned: options.pinned ?? false,
    isArchived: options.archived ?? false,
    isUnread: options.unread ?? false,
    status: options.status ?? "idle",
    preview: options.preview ?? "",
    ...(hoursAgo === undefined ? {} : { updatedAt: new Date(now - hoursAgo * 3_600_000).toISOString() }),
    hasMessages: false,
  };
}

const ids = (spaces: readonly Space[]) => spaces.map((entry) => entry.id);

describe("the Spaces shelf", () => {
  test("keeps the Main Space on top and never buckets by time", () => {
    const value = shelf([
      space("old", 24 * 300),
      space("week", 24 * 3),
      space("today", 1),
      space("home", 24 * 90, { main: true }),
      space("pinned", 24 * 40, { pinned: true }),
      space("gone", 0.5, { archived: true }),
      space("undated", undefined),
    ]);
    expect(value.main?.id).toBe("home");
    expect(ids(value.pinned)).toEqual(["pinned"]);
    // However old, an ongoing Space stays in the one list, newest first.
    expect(ids(value.spaces)).toEqual(["today", "week", "old", "undated"]);
    expect(ids(value.archived)).toEqual(["gone"]);
    expect(ids(liveSpaces(value))).toEqual(["home", "pinned", "today", "week", "old", "undated"]);

    const pinnedMain = shelf([space("home", 1, { main: true, pinned: true })]);
    expect(pinnedMain.main?.id).toBe("home");
    expect([...pinnedMain.pinned, ...pinnedMain.spaces]).toEqual([]);
    const withoutMain = shelf([space("only", 1)]);
    expect(withoutMain.main).toBeUndefined();
    expect(ids(liveSpaces(withoutMain))).toEqual(["only"]);
  });

  test("launch opens an active Space, else the Main Space", () => {
    const home = space("home", 24 * 9, { main: true });
    expect(initialSpace([space("recent", 1), home])?.id).toBe("home");
    const working = space("working", 1, { status: "working" });
    expect(initialSpace([home, working])?.id).toBe("working");
    expect(initialSpace([home, working, space("waiting", 30, { status: "waiting" })])?.id).toBe("waiting");
    expect(initialSpace([home, space("gone", 1, { archived: true, status: "waiting" })])?.id).toBe("home");
    expect(initialSpace([space("stale", 80), space("recent", 30)])?.id).toBe("recent");
    expect(initialSpace([space("gone", 1, { archived: true })])).toBeUndefined();
  });

  test("while you were away shows at most two quiet notes", () => {
    const spaces = [
      space("read", 1),
      space("result", 3, { unread: true }),
      space("ask", 5, { status: "waiting" }),
      space("newer-result", 2, { unread: true }),
      space("working", 1, { unread: true, status: "working" }),
    ];
    expect(ids(whileYouWereAway(spaces))).toEqual(["ask", "newer-result"]);
    expect(whileYouWereAway([space("read", 1)])).toEqual([]);
  });

  test("greets by time of day", () => {
    expect(greeting(8)).toBe("Morning.");
    expect(greeting(13)).toBe("Afternoon.");
    expect(greeting(21)).toBe("Evening.");
    expect(greeting(2)).toBe("Evening.");
  });

  test("search covers Spaces and files", () => {
    const spaces = [space("Kyoto trip", 1, { preview: "Book the 8:12?" }), space("Bike light", 2)];
    const files: OutputFile[] = [
      { name: "kyoto-plan.md", relativePath: "outputs/kyoto-plan.md", mimeType: "text/markdown" },
      { name: "release.md", relativePath: "outputs/release.md", mimeType: "text/markdown" },
    ];
    const results = search("kyoto", spaces, files);
    expect(ids(results.spaces)).toEqual(["Kyoto trip"]);
    expect(results.files.map((file) => file.name)).toEqual(["kyoto-plan.md"]);
    expect(ids(search("8:12", spaces, files).spaces)).toEqual(["Kyoto trip"]);
    expect(search("KYÔTO", spaces, files).files.map((file) => file.name)).toEqual(["kyoto-plan.md"]);
    expect(search("  ", spaces, files)).toEqual({ spaces: [], files: [] });
  });

  test("display titles drop the # and name untitled Spaces", () => {
    expect(displayTitle({ title: "#general" })).toBe("general");
    expect(displayTitle({ title: "New thread" })).toBe("New space");
    expect(displayTitle({ title: "  " })).toBe("New space");
  });
});
