import { describe, expect, test } from "vitest";

import type { Space } from "./model.ts";
import { pinOrderKeyBetween, planNewPin, planPinnedMove, planPinnedReorder, sortPinned, spreadPinOrderKeys } from "./pinOrder.ts";

const space = (id: string, fields: Partial<Space> = {}): Space => ({
  id,
  title: id,
  isMain: false,
  isPinned: true,
  isArchived: false,
  isUnread: false,
  status: "idle",
  preview: "",
  hasMessages: true,
  pendingRequests: [],
  ...fields,
});

describe("pin order keys", () => {
  test("sort strictly between neighbours, including across T3's leading tier", () => {
    for (const [lower, upper] of [["b", "c"], ["g", "h"], ["g", "gb"], ["0z", "b"], [undefined, "b"], ["y", undefined]] as const) {
      const key = pinOrderKeyBetween(lower, upper)!;
      expect(key).toBeDefined();
      if (lower) expect(lower < key).toBe(true);
      if (upper) expect(key < upper).toBe(true);
    }
  });

  test("stay in order through 200 inserts at the front, the end and one shrinking gap", () => {
    let first = pinOrderKeyBetween()!;
    let last = first;
    let upper = "h";
    for (let index = 0; index < 200; index += 1) {
      const front = pinOrderKeyBetween(undefined, first)!;
      const end = pinOrderKeyBetween(last)!;
      const gap = pinOrderKeyBetween("g", upper)!;
      expect(front < first && last < end && "g" < gap && gap < upper).toBe(true);
      [first, last, upper] = [front, end, gap];
    }
  });

  test("refuse equal, out-of-order and corrupt neighbours instead of throwing", () => {
    expect(pinOrderKeyBetween("m", "m")).toBeUndefined();
    expect(pinOrderKeyBetween("t", "m")).toBeUndefined();
    expect(pinOrderKeyBetween("NOT-A-KEY")).toBeUndefined();
    expect(pinOrderKeyBetween(undefined, "ba")).toBeUndefined();
  });

  test("spread evenly into valid, rising keys", () => {
    const keys = spreadPinOrderKeys(30);
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(30);
    for (const key of keys) expect(pinOrderKeyBetween(key)).toBeDefined();
  });
});

describe("planning a move", () => {
  test("writes one key when both neighbours have keys, clear of hidden pins' keys", () => {
    const plan = planPinnedReorder({
      orderedIds: ["a", "moved", "b"],
      keysById: new Map([["a", "g"], ["moved", "x"], ["b", "i"], ["hidden", "h"]]),
      movedId: "moved",
    });
    expect(plan).toHaveLength(1);
    const key = plan[0]!.orderKey;
    expect("g" < key && key < "i" && key !== "h").toBe(true);
  });

  test("rewrites the section when a neighbour has no key, leaving matching keys alone", () => {
    // T3 spreads three keys as gn, nb, tn; "a" already holds the first, so only the others are written.
    const plan = planPinnedReorder({
      orderedIds: ["a", "moved", "b"],
      keysById: new Map([["a", "gn"], ["moved", "x"], ["b", undefined]]),
      movedId: "moved",
    });
    expect(plan).toEqual([
      { id: "moved", orderKey: "nb" },
      { id: "b", orderKey: "tn" },
    ]);
  });

  test("move pinned Spaces around the Main Space, which keeps its own place", () => {
    // The Main Space holds "d", the very key T3 would put before "g", so the move must step past it.
    const spaces = [space("main", { isMain: true, pinOrder: "d" }), space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" }), space("c", { pinOrder: "t" })];
    const [toFront] = planPinnedMove(spaces, "c", "a");
    expect(toFront!.id).toBe("c");
    expect(toFront!.orderKey < "g" && toFront!.orderKey !== "d").toBe(true);
    expect(() => planPinnedMove(spaces, "main", undefined)).toThrow(/pinned Space/u);
    expect(() => planPinnedMove(spaces, "a", "main")).toThrow(/pinned Space/u);
    expect(() => planPinnedMove([...spaces, space("loose", { isPinned: false })], "a", "loose")).toThrow(/pinned Space/u);
  });

  // The unpositioned new-pin cases of the shared fixture (Tests/BottoCoreTests/Fixtures/T3/pin-order.json, #156).
  test("give a new pin one key after every pin, the Main Space's included, or none after a corrupt one", () => {
    expect(planNewPin([space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" })], "new")).toEqual({ keyFirst: [], orderKey: "t" });
    expect(planNewPin([space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" })], "b")).toEqual({ keyFirst: [], orderKey: "q" });
    expect(planNewPin([space("a", { pinOrder: "b" }), space("main", { isMain: true, pinOrder: "z" })], "new").orderKey! > "z").toBe(true);
    expect(planNewPin([space("a", { pinOrder: "zz-bad" })], "new")).toEqual({ keyFirst: [], orderKey: undefined });
  });

  test("key older pins without one first, so a new pin goes after every pin, as on the phone", () => {
    expect(planNewPin([space("keyless")], "new")).toEqual({ keyFirst: [{ id: "keyless", orderKey: "ir" }], orderKey: "rj" });
    const spaces = [
      space("main", { isMain: true, pinOrder: "d" }),
      space("keyed", { pinOrder: "g" }),
      space("older", { createdAt: "2026-01-01T00:00:00Z" }),
      space("newer", { createdAt: "2026-02-01T00:00:00Z" }),
      space("new", { isPinned: false }),
    ];
    expect(planNewPin(spaces, "new")).toEqual({
      keyFirst: [
        { id: "keyed", orderKey: "ej" },
        { id: "newer", orderKey: "ir" },
        { id: "older", orderKey: "nb" },
      ],
      orderKey: "rj",
    });
  });

  test("use the Main Space's key as a neighbour, so a move next to it is one write", () => {
    const spaces = [space("a", { pinOrder: "b" }), space("b", { pinOrder: "ca" }), space("main", { isMain: true, pinOrder: "p" }), space("c", { pinOrder: "r" }), space("d", { pinOrder: "z" })];
    const writes = planPinnedMove(spaces, "d", "c");
    expect(writes).toHaveLength(1);
    expect(writes[0]!.id).toBe("d");
    expect(writes[0]!.orderKey > "p" && writes[0]!.orderKey < "r").toBe(true);
  });

  test("write nothing for a move that leaves the order as it is", () => {
    const spaces = [space("a", { pinOrder: "b" }), space("b", { pinOrder: "b" }), space("c", { pinOrder: "b" }), space("d", { pinOrder: "b" })];
    const order = sortPinned(spaces).map((item) => item.id);
    // Before the one already after it, or to the end when already last.
    expect(planPinnedMove(spaces, order[1]!, order[2])).toEqual([]);
    expect(planPinnedMove(spaces, order.at(-1)!, undefined)).toEqual([]);
  });

  test("keep clear of keys other projects hold", () => {
    const awake = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" }), space("c", { pinOrder: "t" })];
    // Another project holds "j", the midpoint of "g" and "m": the move steps past it, as T3's planner does.
    const [moved] = planPinnedMove(awake, "c", "b", { reservedKeys: ["j"] });
    expect(moved!.orderKey > "g" && moved!.orderKey < "m" && moved!.orderKey !== "j").toBe(true);
    // A new pin after "m" skips "t" when another project holds it.
    const local = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" })];
    expect(planNewPin(local, "new").orderKey).toBe("t");
    const clear = planNewPin(local, "new", undefined, { reservedKeys: ["t"] }).orderKey!;
    expect(clear > "m" && clear !== "t").toBe(true);
  });

  test("touch only the moved Space when its new neighbours have keys", () => {
    const spaces = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" }), space("c", { pinOrder: "t" }), space("d")];
    // Another client's move of a keyless pin isn't undone: this one writes C alone.
    expect(planPinnedMove(spaces, "c", "b").map(({ id }) => id)).toEqual(["c"]);
  });
});

test("pinned Spaces sort keyed first by key, then keyless newest first", () => {
  const sorted = sortPinned([
    { id: "old", createdAt: "2026-01-01T00:00:00Z" },
    { id: "b", pinOrder: "m" },
    { id: "new", createdAt: "2026-06-01T00:00:00Z" },
    { id: "a", pinOrder: "g" },
  ]);
  expect(sorted.map((item) => item.id)).toEqual(["a", "b", "new", "old"]);
});

describe("pinning a Space at a place among the pins, as W19's pinChannel(threadID:before:) does", () => {
  // The positioned new-pin cases of the shared fixture (Tests/BottoCoreTests/Fixtures/T3/pin-order.json, #156).
  test("takes one key in the gap, keeping the Main Space's key clear", () => {
    const spaces = [
      space("main", { isMain: true, pinOrder: "d" }),
      space("a", { pinOrder: "g" }),
      space("b", { pinOrder: "m" }),
      space("new", { isPinned: false }),
    ];
    expect(planNewPin(spaces, "new", "a")).toEqual({ keyFirst: [], orderKey: "f" });
    expect(planNewPin([space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" })], "new", "b")).toEqual({ keyFirst: [], orderKey: "j" });
  });

  test("keys the section first when a pin has no key", () => {
    const spaces = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" }), space("keyless")];
    expect(planNewPin(spaces, "new", "b")).toEqual({
      keyFirst: [
        { id: "a", orderKey: "ff" },
        { id: "b", orderKey: "pq" },
        { id: "keyless", orderKey: "uv" },
      ],
      orderKey: "kk",
    });
  });

  test("keeps clear of keys held elsewhere", () => {
    const spaces = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" })];
    const { keyFirst, orderKey } = planNewPin(spaces, "new", "b", { reservedKeys: ["j"] });
    expect(keyFirst).toEqual([]);
    expect(orderKey).not.toBe("j");
    expect(orderKey! > "g" && orderKey! < "m").toBe(true);
  });

  test("keeps clear of an archived pin's key, which T3 keeps for a restore", () => {
    const spaces = [space("a", { pinOrder: "g" }), space("b", { pinOrder: "m" }), space("gone", { isArchived: true, pinOrder: "j" })];
    const { orderKey } = planNewPin(spaces, "new", "b");
    expect(orderKey).not.toBe("j");
    expect(orderKey! > "g" && orderKey! < "m").toBe(true);
    const [moved] = planPinnedMove([...spaces, space("c", { pinOrder: "t" })], "c", "b");
    expect(moved!.orderKey).not.toBe("j");
  });

  test("keys the section in an order that, cut short anywhere, leaves no two pins with one key", () => {
    const spaces = [space("a", { pinOrder: "ff" }), space("b", { pinOrder: "kk" }), space("keyless")];
    for (const before of ["a", "b", "keyless", undefined]) {
      const { keyFirst, orderKey } = planNewPin(spaces, "new", before);
      const writes = [...keyFirst, { id: "new", orderKey: orderKey! }];
      for (let done = 0; done <= writes.length; done += 1) {
        const keys = new Map(spaces.flatMap((pin) => (pin.pinOrder === undefined ? [] : [[pin.id, pin.pinOrder] as const])));
        for (const write of writes.slice(0, done)) keys.set(write.id, write.orderKey);
        expect(new Set(keys.values()).size).toBe(keys.size);
      }
    }
  });

  test("goes only before a live pin other than the Main Space", () => {
    const spaces = [space("main", { isMain: true, pinOrder: "d" }), space("a", { pinOrder: "g" }), space("gone", { isArchived: true, pinOrder: "k" })];
    for (const before of ["main", "gone", "missing", "new"]) expect(() => planNewPin(spaces, "new", before)).toThrow();
    expect(() => planNewPin(spaces, "main", "a")).toThrow();
  });
});
