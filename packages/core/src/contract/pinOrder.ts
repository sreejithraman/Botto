/**
 * Where pinned Spaces sit, ordered and rewritten as T3's own clients do, so
 * Botto, T3 web and the phone agree. Ported from T3 v0.1.12 (MIT,
 * vendor/t3-contracts/LICENSE): `packages/shared/src/pinOrderKey.ts` and
 * `planPinnedReorder` and `sortPinnedThreadsByOrderKey` in
 * `packages/client-runtime/src/state/threadSort.ts`. Where a new pin goes is
 * Botto's own, shared with the phone (W19's `T3PinOrder.planNewPin`): after
 * every pin, or before a chosen one, where T3's clients put it at the top.
 *
 * Keys are lowercase digit strings compared as plain strings, smallest first.
 * A key with a leading "0" sorts before every plain key.
 */
import { text, type JsonObject } from "../json.ts";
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
  return rewriteSection(orderedIds, keysById);
}

/**
 * Fresh keys for the whole section, in order, clear of the keys `keysById` holds outside it; Spaces whose key
 * already matches are left out. The writes come in an order where each takes a key no other pin holds then, so
 * one cut short leaves no two pins sharing a key. The new keys keep the pins' order, so a pin taking another's
 * key never needs that one to take its own first: there's always such an order.
 */
function rewriteSection(orderedIds: readonly string[], keysById: ReadonlyMap<string, string | undefined>): readonly PinAssignment[] {
  const shown = new Set(orderedIds);
  const reserved = new Set([...keysById].flatMap(([id, key]) => (!shown.has(id) && key !== undefined ? [key] : [])));
  const keys = spreadPinOrderKeys(orderedIds.length + reserved.size)
    .filter((key) => !reserved.has(key))
    .slice(0, orderedIds.length);
  const writes = orderedIds.flatMap((id, index) => {
    const key = keys[index]!;
    return keysById.get(id) === key ? [] : [{ id, orderKey: key }];
  });
  const holder = new Map(orderedIds.flatMap((id) => {
    const key = keysById.get(id);
    return key === undefined ? [] : [[key, id] as const];
  }));
  const ordered: PinAssignment[] = [];
  const left = [...writes];
  while (left.length > 0) {
    const free = left.findIndex((write) => (holder.get(write.orderKey) ?? write.id) === write.id);
    const [next] = left.splice(Math.max(free, 0), 1);
    const was = keysById.get(next!.id);
    if (was !== undefined && holder.get(was) === next!.id) holder.delete(was);
    holder.set(next!.orderKey, next!.id);
    ordered.push(next!);
  }
  return ordered;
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

function pinKey(row: JsonObject): string | undefined {
  return row["pinnedAt"] == null ? undefined : text(row["pinOrderKey"]);
}

function indexPinKeys(rows: readonly JsonObject[]): Map<string, string> {
  const keys = new Map<string, string>();
  for (const row of rows) {
    const id = text(row["id"]);
    const key = pinKey(row);
    if (id && key) keys.set(id, key);
  }
  return keys;
}

/** One engine session's pins. The active stream and the archive reads share T3's sequence numbers. */
export class PinReservations {
  private active = new Map<string, string>();
  private archived = new Map<string, string>();
  // Archive changes newer than the last listing. An active removal is ambiguous until a listing
  // at or after that event distinguishes an archive (keep its key) from a deletion (release it).
  private readonly pending = new Map<string, { sequence: number; key: string | undefined }>();
  private archiveSequence = -1;

  get hasArchive(): boolean {
    return this.archiveSequence >= 0;
  }

  resetActive(rows: readonly JsonObject[]): void {
    this.active = indexPinKeys(rows);
  }

  update(row: JsonObject, sequence: number): void {
    const id = text(row["id"]);
    if (!id) return;
    const key = pinKey(row);
    const archived = row["archivedAt"] != null;
    if (!archived && key) this.active.set(id, key);
    else this.active.delete(id);
    if (archived || this.archived.has(id) || this.pending.has(id)) {
      this.noteArchive(id, archived ? key : undefined, sequence);
    }
  }

  remove(id: string, location: "active" | "archive", sequence: number): void {
    if (location === "archive") {
      this.noteArchive(id, undefined, sequence);
    } else {
      const key = this.active.get(id);
      this.active.delete(id);
      if (key !== undefined) this.noteArchive(id, key, sequence);
    }
  }

  private noteArchive(id: string, key: string | undefined, sequence: number): void {
    if (sequence > this.archiveSequence) this.pending.set(id, { sequence, key });
  }

  readArchive(sequence: number, rows: readonly JsonObject[]): boolean {
    if (sequence <= this.archiveSequence) return false;
    this.archiveSequence = sequence;
    this.archived = indexPinKeys(rows);
    for (const [id, change] of this.pending) {
      if (change.sequence <= sequence) this.pending.delete(id);
    }
    return true;
  }

  aside(spaces: readonly Space[], unshown: readonly string[]): { reservedKeys: string[] } {
    const listed = new Map(spaces.filter((space) => space.isPinned && !space.isArchived).map((space) => [space.id, space.pinOrder]));
    const reservedKeys = [...unshown];
    for (const [id, key] of this.active) if (listed.get(id) !== key) reservedKeys.push(key);
    for (const [id, key] of this.archived) if (!this.pending.has(id)) reservedKeys.push(key);
    for (const { key } of this.pending.values()) if (key !== undefined) reservedKeys.push(key);
    return { reservedKeys };
  }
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
  heldKeys(spaces, aside).forEach((key, index) => keysById.set(`\u0000reserved:${index}`, key));
  return planPinnedReorder({ orderedIds: order, keysById, movedId: spaceId });
}

/** Keys to keep clear of: those held elsewhere, and archived pins', which T3 keeps for a restore. */
function heldKeys(spaces: readonly Space[], aside: PinsAside): readonly string[] {
  const archived = spaces.flatMap((space) => (space.isPinned && space.isArchived && space.pinOrder !== undefined ? [space.pinOrder] : []));
  return [...(aside.reservedKeys ?? []), ...archived];
}

export interface NewPinPlan {
  /** Keys other pins take first, so the new one has a place: the whole section, when a pin has none. */
  readonly keyFirst: readonly PinAssignment[];
  /** The new pin's own key; none after a corrupt key, as T3's own clients do. */
  readonly orderKey: string | undefined;
}

/**
 * Where a Space pinned now goes, as W19's `T3PinOrder.planNewPin` plans it for
 * the phone, so both pin it to the same place: just before the live pin
 * `before`, or after every pin. The Main Space's key, and keys held elsewhere,
 * are kept clear of. Usually one key, the new pin's own; when a pin other
 * than the Main Space has no key (older data), the section is keyed first.
 * Throws when `before` isn't a live pin other than the Main Space, or the
 * Main Space is the one placed.
 */
export function planNewPin(spaces: readonly Space[], spaceId: string, before?: string, aside: PinsAside = {}): NewPinPlan {
  const pinned = spaces.filter((space) => space.isPinned && !space.isArchived && space.id !== spaceId);
  const movable = sortPinned(pinned.filter((space) => !space.isMain));
  const rewrite = movable.some((space) => space.pinOrder === undefined);
  const order = movable.map((space) => space.id);
  if (before === undefined) {
    if (!rewrite) {
      const taken = new Set(heldKeys(spaces, aside));
      const last = pinned.flatMap((space) => (space.pinOrder === undefined ? [] : [space.pinOrder])).sort().at(-1);
      let key = pinOrderKeyBetween(last, undefined);
      while (key !== undefined && taken.has(key)) key = pinOrderKeyBetween(key, undefined);
      return { keyFirst: [], orderKey: key };
    }
    order.push(spaceId);
  } else {
    if (spaces.some((space) => space.id === spaceId && space.isMain) || !order.includes(before)) {
      throw new BottoServiceError({ code: "invalid", message: "A Space can only be pinned before another pinned Space." });
    }
    order.splice(order.indexOf(before), 0, spaceId);
  }
  const keysById = new Map<string, string | undefined>(pinned.map((space) => [space.id, space.pinOrder]));
  heldKeys(spaces, aside).forEach((key, index) => keysById.set(`\u0000reserved:${index}`, key));
  const plan = rewrite ? rewriteSection(order, keysById) : planPinnedReorder({ orderedIds: order, keysById, movedId: spaceId });
  return { keyFirst: plan.filter((entry) => entry.id !== spaceId), orderKey: plan.find((entry) => entry.id === spaceId)?.orderKey };
}
