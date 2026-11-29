/**
 * How the Spaces list, the new-Space page and launch read one bot's Spaces,
 * ported from BottoCore's `T3ChatShelf` so the phone and the desktop order and
 * summarize Spaces the same way. Pure, and free of T3: it reads only Botto's
 * own `Space` values.
 */
import type { OutputFile, Space } from "../contract/model.ts";
import { compareSpaces, untitledWireTitle } from "./projection.ts";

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
function fold(value: string): string {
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
