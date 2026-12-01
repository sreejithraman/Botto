/**
 * The sidebar's groups and the current Space's neighbours, in the places Home
 * uses too (`placeOrder`). Pure, so the sidebar, the shell's shortcuts and
 * their tests agree.
 */
import type { Space } from "../../contract/model.ts";
import { placeOrder } from "../../core/shelf.ts";

export interface SpaceGroups {
  /** The Main Space and then pinned Spaces in pin order. ⌘1–9 reach these. */
  readonly pinned: readonly Space[];
  /** Every other live Space, in the order they were made. */
  readonly others: readonly Space[];
}

/** The sidebar's groups. Archived Spaces are left out. */
export function spaceGroups(spaces: readonly Space[]): SpaceGroups {
  const { live } = placeOrder(spaces);
  return {
    pinned: live.filter((space) => space.isMain || space.isPinned),
    others: live.filter((space) => !space.isMain && !space.isPinned),
  };
}

export interface SpaceNeighbourhood extends SpaceGroups {
  /** Every live Space, pinned then the others. */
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
  const groups = spaceGroups(spaces);
  const order = [...groups.pinned, ...groups.others];
  const index = currentId === undefined ? -1 : order.findIndex((space) => space.id === currentId);
  const current = index >= 0 ? order[index] : undefined;
  const wrap = (offset: number) =>
    index >= 0 && order.length > 1 ? order[(index + offset + order.length) % order.length] : undefined;
  return {
    ...groups,
    order,
    current,
    index,
    previous: wrap(-1),
    next: wrap(1),
    needingYou: order.filter((space) => space.status === "waiting"),
  };
}
