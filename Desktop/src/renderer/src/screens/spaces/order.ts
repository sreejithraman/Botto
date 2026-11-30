/**
 * How Home reads the bot's Spaces: what waits on the person and what happened
 * while they were away. Pure, on top of the shelf rules both clients share
 * (src/core/shelf.ts), whose `placeOrder` orders Home's cards and the sidebar.
 */
import type { Conversation, PendingRequest, PendingRequestSummary, Space } from "../../../../contract/model.ts";
import { displayTitle, needsYou, whileYouWereAway } from "../../../../core/shelf.ts";

/** One thing on Home that waits on the person. */
export type NeedsYouItem =
  /** A full request, from the Space's open conversation: answerable on the card, in that opening (ADR 0003). */
  | { readonly kind: "request"; readonly space: Space; readonly request: PendingRequest; readonly selection: string }
  /** A request as the Space list knows it: opening it in place shows its choices. */
  | { readonly kind: "summary"; readonly space: Space; readonly summary: PendingRequestSummary }
  /** A Space waiting on the person with no request listed. */
  | { readonly kind: "waiting"; readonly space: Space };

/** Everything waiting on the person, in card order, oldest request first within a Space. */
export function needsYouItems(cards: readonly Space[], conversation: Conversation | undefined): NeedsYouItem[] {
  return cards.flatMap((space): NeedsYouItem[] => {
    const open = conversation?.spaceId === space.id ? conversation : undefined;
    if (open && open.pendingRequests.length > 0) {
      return open.pendingRequests.map((request) => ({ kind: "request", space, request, selection: open.selection }));
    }
    if (space.pendingRequests.length > 0) {
      // The open conversation is fresher than the Space list: an answered request leaves at once.
      return open ? [] : space.pendingRequests.map((summary) => ({ kind: "summary", space, summary }));
    }
    return needsYou(space) ? [{ kind: "waiting", space }] : [];
  });
}

/** "While you were away": news in Spaces, then what the bot is still busy with. */
export function awayNotes(spaces: readonly Space[], limit = 4): readonly Space[] {
  const news = whileYouWereAway(spaces, Number.POSITIVE_INFINITY).filter((space) => !needsYou(space));
  const busy = spaces.filter((space) => !space.isArchived && space.status === "working");
  return [...news, ...busy].slice(0, limit);
}

/** What the bot says under its greeting: what needs you, what's new, what it's busy with. */
export function homeSummary(cards: readonly Space[]): string {
  const names = (list: readonly Space[]) => {
    const titles = list.map(displayTitle);
    if (titles.length <= 2) return titles.join(" and ");
    return `${titles.slice(0, 2).join(", ")} and ${titles.length - 2} more`;
  };
  const waiting = cards.filter(needsYou);
  const unread = cards.filter((space) => space.isUnread && space.status === "idle");
  const working = cards.filter((space) => space.status === "working");
  const parts = [
    waiting.length > 0 && `${names(waiting)} ${waiting.length === 1 ? "needs" : "need"} a decision from you.`,
    unread.length > 0 && `There’s news in ${names(unread)}.`,
    working.length > 0 && `I’m busy with ${names(working)}.`,
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  if (cards.every((space) => space.isMain)) return "It’s just us so far. Tell me what you’re working on and I’ll give it its own Space.";
  return "All caught up. What are we getting into?";
}

/** A short time for a card or row: "now", "5m", "3h", "Yesterday", "Nov 18". */
export function shortTime(iso: string | undefined, now: Date): string {
  if (!iso) return "";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 12 || sameDay(then, now)) return `${Math.floor(minutes / 60)}h`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(then, yesterday)) return "Yesterday";
  return then.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(then.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

function sameDay(lhs: Date, rhs: Date): boolean {
  return lhs.getFullYear() === rhs.getFullYear() && lhs.getMonth() === rhs.getMonth() && lhs.getDate() === rhs.getDate();
}
