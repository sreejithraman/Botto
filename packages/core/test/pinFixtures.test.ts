import { expect, test } from "vitest";
import { fixture } from "../../../scripts/shared-fixtures.ts";
import {
  type Space, type PinAssignment, planNewPin, pinOrderKeyBetween, planPinnedMove,
  planPinnedReorder, sortPinned, spreadPinOrderKeys,
} from "@botto/core/contract";

type FixtureSpace = Pick<Space, "id"> & Partial<Space>;
const rows = JSON.parse(fixture("T3/pin-order.json")) as {
  between: { before: string | null; after: string | null; key: string | null }[];
  inserts: { count: number; gapBefore: string; gapAfter: string };
  spread: { count: number; width: number; keys?: string[] }[];
  reorders: { orderedIds: string[]; keysById: Record<string, string | null>; movedId: string; assignments: PinAssignment[] }[];
  moves: { spaces: FixtureSpace[]; cases: { moving: string; before: string | null; assignments?: PinAssignment[]; error?: string }[] };
  newPins: { spaces: FixtureSpace[]; pinning: string; before?: string; keyFirst: PinAssignment[]; orderKey: string | null }[];
  sort: { spaces: FixtureSpace[]; ids: string[] };
};

function space(row: FixtureSpace): Space {
  return {
    title: row.id, isPinned: true, isMain: false, isArchived: false, isUnread: false,
    status: "idle", preview: "", hasMessages: true, pendingRequests: [], ...row,
  };
}

test.each(rows.between)("key between $before and $after", ({ before, after, key }) => {
  expect(pinOrderKeyBetween(before ?? undefined, after ?? undefined) ?? null).toBe(key);
});

test("repeated insertion leaves a sortable gap", () => {
  const { count, gapBefore, gapAfter } = rows.inserts;
  let after = gapAfter;
  for (let i = 0; i < count; i++) {
    const key = pinOrderKeyBetween(gapBefore, after)!;
    expect(key > gapBefore && key < after).toBe(true);
    after = key;
  }
});

test.each(rows.spread)("spread $count keys", ({ count, width, keys }) => {
  const actual = spreadPinOrderKeys(count);
  expect(actual).toHaveLength(count);
  expect(actual.every(key => key.length === width)).toBe(true);
  expect([...new Set(actual)].sort()).toEqual(actual);
  if (keys) expect(actual).toEqual(keys);
});

test.each(rows.reorders)("reorder $orderedIds", row => {
  const keysById = new Map(Object.entries(row.keysById).map(([id, key]) => [id, key ?? undefined]));
  expect(planPinnedReorder({ ...row, keysById })).toEqual(row.assignments);
});

test.each(rows.moves.cases)("move $moving before $before", row => {
  const move = () => planPinnedMove(rows.moves.spaces.map(space), row.moving, row.before ?? undefined);
  if (row.error) expect(move).toThrow(row.error);
  else expect(move()).toEqual(row.assignments);
});

test.each(rows.newPins)("plan new pin $pinning before $before", row => {
  const plan = planNewPin(row.spaces.map(space), row.pinning, row.before);
  expect(plan.keyFirst).toEqual(row.keyFirst);
  expect(plan.orderKey ?? null).toBe(row.orderKey);
});

test("pinned Spaces sort in the same order on each client", () => {
  expect(sortPinned(rows.sort.spaces.map(space)).map(item => item.id)).toEqual(rows.sort.ids);
});
