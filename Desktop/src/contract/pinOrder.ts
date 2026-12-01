/**
 * Where pinned Spaces sit, ordered and rewritten as T3's own clients do, so
 * Botto, T3 web and the phone agree. Ported from T3 v0.1.12 (MIT,
 * vendor/t3-contracts/LICENSE): `packages/shared/src/pinOrderKey.ts` and
 * `planPinnedReorder` and `sortPinnedThreadsByOrderKey` in
 * `packages/client-runtime/src/state/threadSort.ts`. One choice is Botto's own:
 * a new pin goes after the keyed pinned Spaces, where T3's clients put it at
 * the top. Either way it's one write, so no other pin's key changes.
 *
 * Keys are lowercase digit strings compared as plain strings, smallest first.
 * A key with a leading "0" sorts before every plain key.
 */
import type { Space } from "./model.ts";
import { BottoServiceError } from "./service.ts";

const digits = "abcdefghijklmnopqrstuvwxyz";
const leadingTier = "0";

function isValidKey(key: string): boolean {
  if (key.startsWith(leadingTier)) key = key.slice(leadingTier.length);
  if (key.length === 0) return false;
  for (const char of key) if (!digits.includes(char)) return false;
  // A trailing minimum digit leaves no room to sort a key just before it.
  return key.at(-1) !== digits[0];
}

/** Midpoint of two digit strings read as fractions in (0, 1); "" is the open bound. Requires a < b. */
function midpoint(a: string, b: string): string {
  if (b !== "" && a >= b) throw new Error("midpoint: bounds out of order");
  if (b !== "") {
    let n = 0;
    while ((a.charAt(n) || digits[0]) === b.charAt(n)) n += 1;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const digitA = a === "" ? 0 : digits.indexOf(a.charAt(0));
  const digitB = b === "" ? digits.length : digits.indexOf(b.charAt(0));
  if (digitB - digitA > 1) return digits.charAt(Math.round((digitA + digitB) / 2));
  if (b.length > 1) return b.charAt(0);
  return digits.charAt(digitA) + midpoint(a.slice(1), "");
}

/**
 * A key strictly between two neighbours; a missing bound is the open end.
 * Undefined, rather than an error, when a key is corrupt or the two are out of
 * order or equal: callers then rewrite the section or send no key.
 */
export function pinOrderKeyBetween(before?: string, after?: string): string | undefined {
  const a = before ?? "";
  const b = after ?? "";
  if (a !== "" && !isValidKey(a)) return undefined;
  if (b !== "" && !isValidKey(b)) return undefined;
  if (b !== "" && a >= b) return undefined;
  if (b.startsWith(leadingTier)) return leadingTier + midpoint(a.slice(leadingTier.length), b.slice(leadingTier.length));
  if (a.startsWith(leadingTier)) return leadingTier + midpoint(a.slice(leadingTier.length), "");
  return midpoint(a, b);
}

/** `count` evenly spread fresh keys, for rewriting a section. */
export function spreadPinOrderKeys(count: number): string[] {
  let width = 2;
  let space = digits.length ** width;
  while (space <= (count + 1) * 2) {
    width += 1;
    space *= digits.length;
  }
  const step = space / (count + 1);
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let value = Math.round(step * (i + 1));
    if (value % digits.length === 0) value += 1;
    let key = "";
    for (let digit = 0; digit < width; digit += 1) {
      key = digits.charAt(value % digits.length) + key;
      value = Math.floor(value / digits.length);
    }
    keys.push(key);
  }
  return keys;
}

export interface PinAssignment {
  readonly id: string;
  readonly orderKey: string;
}

/**
 * The keys to write so `orderedIds` (already in its new order) holds. Usually
 * one key, for the moved Space alone; when its neighbours have no usable key,
 * the whole section is rewritten, skipping Spaces whose key already matches.
 * `keysById` also carries keys of pinned Spaces not in `orderedIds`, which are
 * kept clear of.
 */
export function planPinnedReorder(input: {
  readonly orderedIds: readonly string[];
  readonly keysById: ReadonlyMap<string, string | undefined>;
  readonly movedId: string;
}): readonly PinAssignment[] {
  const { orderedIds, keysById, movedId } = input;
  const shown = new Set(orderedIds);
  const reserved = new Set([...keysById].flatMap(([id, key]) => (!shown.has(id) && key !== undefined ? [key] : [])));
  const at = orderedIds.indexOf(movedId);
  if (at === -1) return [];
  const beforeId = at > 0 ? orderedIds[at - 1] : undefined;
  const afterId = at < orderedIds.length - 1 ? orderedIds[at + 1] : undefined;
  const beforeKey = beforeId === undefined ? undefined : keysById.get(beforeId);
  const afterKey = afterId === undefined ? undefined : keysById.get(afterId);
  if ((beforeId === undefined || beforeKey !== undefined) && (afterId === undefined || afterKey !== undefined)) {
    let key = pinOrderKeyBetween(beforeKey, afterKey);
    while (key !== undefined && reserved.has(key)) key = pinOrderKeyBetween(key, afterKey);
    if (key !== undefined) return [{ id: movedId, orderKey: key }];
  }
  const keys = spreadPinOrderKeys(orderedIds.length + reserved.size)
    .filter((key) => !reserved.has(key))
    .slice(0, orderedIds.length);
  return orderedIds.flatMap((id, index) => {
    const key = keys[index]!;
    return keysById.get(id) === key ? [] : [{ id, orderKey: key }];
  });
}

type Pinnable = Pick<Space, "id" | "pinOrder" | "createdAt">;

/** T3's order between two pinned Spaces: keyed ones by key, then keyless ones newest first. */
export function comparePinned(left: Pinnable, right: Pinnable): number {
  if (left.pinOrder !== undefined && right.pinOrder !== undefined) {
    if (left.pinOrder !== right.pinOrder) return left.pinOrder < right.pinOrder ? -1 : 1;
  } else if (left.pinOrder !== undefined || right.pinOrder !== undefined) {
    return left.pinOrder === undefined ? 1 : -1;
  } else {
    const made = created(right) - created(left);
    if (made !== 0) return made;
  }
  return left.id.localeCompare(right.id);
}

function created(space: Pinnable): number {
  return (space.createdAt && Date.parse(space.createdAt)) || 0;
}

/** Pinned Spaces in T3's order. */
export function sortPinned<T extends Pinnable>(spaces: readonly T[]): T[] {
  return [...spaces].sort(comparePinned);
}

/**
 * Keys held by pins Botto doesn't plan over: other projects' pins, which T3
 * sorts in the same key space. Botto's keys are only kept clear of them.
 */
export interface PinsAside {
  readonly reservedKeys?: readonly string[];
}

/**
 * The keys that move a pinned Space just before another, or to the end, as
 * T3's own clients plan them: over the pinned Spaces Botto lists, in T3's
 * order, the Main Space included as a neighbour like any other, with keys held
 * elsewhere kept clear of. So a move is usually one write, to the moved Space
 * alone. Botto shows the Main Space first whatever its key. Nothing is written
 * when the order wouldn't change. Throws when either Space isn't a live pinned
 * one other than the Main Space.
 */
export function planPinnedMove(
  spaces: readonly Space[],
  spaceId: string,
  before: string | undefined,
  aside: PinsAside = {},
): readonly PinAssignment[] {
  const pinned = sortPinned(spaces.filter((space) => space.isPinned && !space.isArchived));
  const movable = pinned.filter((space) => !space.isMain);
  if (!movable.some((space) => space.id === spaceId)) throw new BottoServiceError({ code: "invalid", message: "Only a pinned Space can move." });
  if (before !== undefined && (before === spaceId || !movable.some((space) => space.id === before))) {
    throw new BottoServiceError({ code: "invalid", message: "A pinned Space can only move before another pinned Space." });
  }
  const current = pinned.map((space) => space.id);
  const order = current.filter((id) => id !== spaceId);
  order.splice(before === undefined ? order.length : order.indexOf(before), 0, spaceId);
  if (order.every((id, index) => id === current[index])) return [];
  const keysById = new Map<string, string | undefined>(pinned.map((space) => [space.id, space.pinOrder]));
  (aside.reservedKeys ?? []).forEach((key, index) => keysById.set(`\u0000reserved:${index}`, key));
  return planPinnedReorder({ orderedIds: order, keysById, movedId: spaceId });
}

/**
 * The key for a Space pinned now, after the last keyed pin: one write, so no
 * other pin's key changes, and clear of every key held elsewhere. Pins without
 * a key (older data) still sort after every keyed pin, so a new pin lands just
 * before them. None when the last key is corrupt, as T3's own clients do.
 */
export function pinOrderForNewPin(spaces: readonly Space[], spaceId: string, aside: PinsAside = {}): string | undefined {
  const taken = new Set(aside.reservedKeys ?? []);
  const last = sortPinned(spaces.filter((space) => space.isPinned && !space.isArchived && space.id !== spaceId))
    .flatMap((space) => (space.pinOrder === undefined ? [] : [space.pinOrder]))
    .at(-1);
  let key = pinOrderKeyBetween(last, undefined);
  while (key !== undefined && taken.has(key)) key = pinOrderKeyBetween(key, undefined);
  return key;
}
