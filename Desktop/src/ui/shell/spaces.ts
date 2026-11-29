/**
 * The current Space and its neighbours: the order a switcher walks, and what
 * is before and after the open Space. Pure, so a switcher and its tests agree.
 */
import type { Space } from "../../contract/model.ts";

/**
 * Live Spaces in the order the person meets them: the Main Space, then pinned
 * Spaces, then the rest, each group in the service's order (the T3 client
 * sorts by recent activity, as BottoCore's shelf does). Archived Spaces are left out.
 */
export function spaceOrder(spaces: readonly Space[]): readonly Space[] {
  const live = spaces.filter((space) => !space.isArchived);
  return [
    ...live.filter((space) => space.isMain),
    ...live.filter((space) => !space.isMain && space.isPinned),
    ...live.filter((space) => !space.isMain && !space.isPinned),
  ];
}

export interface SpaceNeighbourhood {
  /** Every live Space, in `spaceOrder`. */
  readonly order: readonly Space[];
  /** The Space the window shows; undefined on Home and other pages. */
  readonly current: Space | undefined;
  /** Its position in `order`, or -1. */
  readonly index: number;
  /** The Space before it, wrapping from the first to the last. Undefined with fewer than two. */
  readonly previous: Space | undefined;
  /** The Space after it, wrapping from the last to the first. */
  readonly next: Space | undefined;
  /** Spaces waiting on the person. */
  readonly needingYou: readonly Space[];
}

export function neighbourhood(spaces: readonly Space[], currentId: string | undefined): SpaceNeighbourhood {
  const order = spaceOrder(spaces);
  const index = currentId === undefined ? -1 : order.findIndex((space) => space.id === currentId);
  const current = index >= 0 ? order[index] : undefined;
  const wrap = (offset: number) =>
    index >= 0 && order.length > 1 ? order[(index + offset + order.length) % order.length] : undefined;
  return {
    order,
    current,
    index,
    previous: wrap(-1),
    next: wrap(1),
    needingYou: order.filter((space) => space.status === "waiting"),
  };
}

/** A Space's plain title: T3's placeholder title reads as "New space". */
export function spaceTitle(space: Pick<Space, "title" | "isMain">): string {
  const trimmed = space.title.replace(/^#+/u, "").trim();
  if (!trimmed || space.title === "New thread") return "New space";
  return trimmed;
}
