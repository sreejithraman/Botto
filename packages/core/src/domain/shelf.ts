/**
 * How the Spaces list, the new-Space page and launch read one bot's Spaces,
 * ported from BottoCore's `T3ChatShelf` so the phone and the desktop order and
 * summarize Spaces the same way. Pure, and free of T3: it reads only Botto's
 * own `Space` values, so the window's screens use it too.
 */
import type { OutputFile, Space } from "../contract/model.ts";
import { comparePinned } from "../contract/pinOrder.ts";

/** The title T3 gives a thread until its first message names it. */
export const untitledWireTitle = "New thread";

/** Live Spaces first: the Main Space, then pinned ones in pin order, then the most recently active. */
export function compareSpaces(lhs: Space, rhs: Space): number {
  if (lhs.isArchived !== rhs.isArchived) return lhs.isArchived ? 1 : -1;
  if (lhs.isMain !== rhs.isMain) return lhs.isMain ? -1 : 1;
  if (lhs.isPinned !== rhs.isPinned) return lhs.isPinned ? -1 : 1;
  if (lhs.isPinned && rhs.isPinned) return comparePinned(lhs, rhs);
  const left = lhs.updatedAt === undefined ? Number.NEGATIVE_INFINITY : instant(lhs.updatedAt);
  const right = rhs.updatedAt === undefined ? Number.NEGATIVE_INFINITY : instant(rhs.updatedAt);
  if (left !== right) return right - left;
  return lhs.id < rhs.id ? -1 : lhs.id > rhs.id ? 1 : 0;
}

function instant(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

export const untitledDisplayTitle = "New space";

/** A plain title: no `#`, and a friendly name while T3 has not titled the Space yet. */
export function displayTitle(space: Pick<Space, "title">): string {
  const trimmed = space.title.replace(/^#+/u, "").trim();
  return !trimmed || space.title === untitledWireTitle ? untitledDisplayTitle : trimmed;
}

export function needsYou(space: Space): boolean {
  return space.status === "waiting" && !space.isArchived;
}

export interface Shelf {
  /** The anchor and coordinator, always first. */
  readonly main: Space | undefined;
  readonly pinned: readonly Space[];
  /** Every other live Space, most recently active first. Never grouped or expired by age. */
  readonly spaces: readonly Space[];
  /** Kept behind the quiet archive link. */
  readonly archived: readonly Space[];
}

export function shelf(all: readonly Space[]): Shelf {
  const ordered = [...all].sort(compareSpaces);
  const main = ordered.find((space) => space.isMain && !space.isArchived);
  const others = ordered.filter((space) => !space.isArchived && space.id !== main?.id);
  return {
    main,
    pinned: others.filter((space) => space.isPinned),
    spaces: others.filter((space) => !space.isPinned),
    archived: ordered.filter((space) => space.isArchived),
  };
}

export interface PlaceOrder {
  /** Live Spaces: the Main Space, pinned Spaces, then the rest. */
  readonly live: readonly Space[];
  readonly archived: readonly Space[];
}

/**
 * Where Home's cards and the sidebar list each Space. Places keep still, never
 * moving with activity, so a Space that starts needing you doesn't jump:
 * pinned Spaces in the person's pin order (T3's, `comparePinned`), and the
 * others in the order they were made. A Space whose host gave no creation
 * time keeps the service's order, after the dated ones. (`shelf` above orders
 * the others by activity, as BottoCore's list does.)
 */
export function placeOrder(spaces: readonly Space[]): PlaceOrder {
  const sorted = shelf(spaces);
  const served = new Map(spaces.map((space, index) => [space.id, index]));
  const made = (lhs: Space, rhs: Space) => {
    const left = created(lhs);
    const right = created(rhs);
    if (left !== undefined && right !== undefined) {
      if (left !== right) return left - right;
    } else if (left !== right) {
      return left === undefined ? 1 : -1;
    }
    return (served.get(lhs.id) ?? 0) - (served.get(rhs.id) ?? 0);
  };
  return {
    live: [...(sorted.main ? [sorted.main] : []), ...sorted.pinned, ...[...sorted.spaces].sort(made)],
    archived: sorted.archived,
  };
}

function created(space: Space): number | undefined {
  if (space.createdAt === undefined) return undefined;
  const at = instant(space.createdAt);
  return at === Number.NEGATIVE_INFINITY ? undefined : at;
}

/** Live Spaces in the order the list shows them. */
export function liveSpaces(value: Shelf): readonly Space[] {
  return [...(value.main ? [value.main] : []), ...value.pinned, ...value.spaces];
}

/**
 * Where launch lands: a Space waiting on you, else one Botto is busy in, else
 * the Main Space, else the latest live Space when no Main Space exists yet.
 */
export function initialSpace(all: readonly Space[]): Space | undefined {
  const live = all.filter((space) => !space.isArchived);
  return (
    newest(live.filter(needsYou)) ??
    newest(live.filter((space) => space.status !== "idle")) ??
    live.find((space) => space.isMain) ??
    newest(live)
  );
}

/** At most a couple of quiet notes for the new-Space page: Spaces that need you, then unread results. */
export function whileYouWereAway(all: readonly Space[], limit = 2): readonly Space[] {
  const live = all.filter((space) => !space.isArchived);
  const waiting = live.filter(needsYou).sort(byNewest);
  const unread = live.filter((space) => space.isUnread && !needsYou(space) && space.status === "idle").sort(byNewest);
  return [...waiting, ...unread].slice(0, limit);
}

export type Greeting = "Morning." | "Afternoon." | "Evening.";

export function greeting(hour: number): Greeting {
  if (hour >= 4 && hour < 12) return "Morning.";
  if (hour >= 12 && hour < 17) return "Afternoon.";
  return "Evening.";
}

export interface SearchResults {
  readonly spaces: readonly Space[];
  readonly files: readonly OutputFile[];
}

/** One search over Space titles and previews and the files Botto made. Every word must match. */
export function search(query: string, spaces: readonly Space[], files: readonly OutputFile[]): SearchResults {
  const terms = query.split(/\s+/u).filter(Boolean).map(fold);
  if (terms.length === 0) return { spaces: [], files: [] };
  const matches = (...fields: string[]) => terms.every((term) => fields.some((field) => fold(field).includes(term)));
  return {
    spaces: spaces.filter((space) => matches(displayTitle(space), space.preview)).sort(compareSpaces),
    files: files.filter((file) => matches(file.name, file.relativePath)),
  };
}

/** Case- and accent-insensitive, like Foundation's `localizedStandardContains`. */
export function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
}

function time(space: Space): number {
  return space.updatedAt === undefined ? Number.NEGATIVE_INFINITY : Date.parse(space.updatedAt);
}

function newest(spaces: readonly Space[]): Space | undefined {
  let best: Space | undefined;
  for (const space of spaces) if (!best || time(space) > time(best)) best = space;
  return best;
}

function byNewest(lhs: Space, rhs: Space): number {
  return time(rhs) - time(lhs);
}
