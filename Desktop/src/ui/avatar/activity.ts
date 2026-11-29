/**
 * What a bot is doing, in Botto's words, and how its avatar shows it.
 *
 * This is the one place that maps Botto's Activity cues, Work phases and Turn
 * reactions (GLOSSARY.md) onto Open Bot Avatar's states and moods. W20 may
 * revise the mapping; screens only ever pass a `BotActivity`.
 */
import { DONE_TURN_S, type AvatarMood, type AvatarState } from "open-bot-avatar";

import type { Connection, Conversation, Space } from "../../contract/model.ts";

export type BotActivity =
  /** Nothing running. */
  | "idle"
  /** Work phases of a running turn. */
  | "working"
  | "thinking"
  | "tools"
  | "replying"
  /** A question or approval waits on the person. */
  | "needsYou"
  /** Turn reactions: how the last turn ended. */
  | "succeeded"
  | "failed"
  /** The engine is unreachable. */
  | "offline";

export const botActivities: readonly BotActivity[] = [
  "idle",
  "working",
  "thinking",
  "tools",
  "replying",
  "needsYou",
  "succeeded",
  "failed",
  "offline",
];

/** How the avatar draws an activity. */
export interface AvatarLook {
  readonly state: AvatarState;
  readonly mood: AvatarMood;
  /** A fixed pose: no motion until the activity changes. */
  readonly still: boolean;
  /** Seconds after the activity began when this look gives way to another, if it does. */
  readonly until?: number;
}

const look = (state: AvatarState, mood: AvatarMood = "neutral", still = false): AvatarLook => ({ state, mood, still });

/**
 * The avatar's look `elapsed` seconds after `activity` began. A turn that
 * succeeded celebrates once, then the bot rests; a failed turn holds its
 * exclamation mark until the next activity, as the iPhone holds its error cue.
 */
export function avatarLook(activity: BotActivity, elapsed: number): AvatarLook {
  switch (activity) {
    case "idle":
      return look("idle");
    case "working":
    case "tools":
      return look("working");
    case "thinking":
      return look("thinking");
    case "replying":
      return look("working", "happy");
    case "needsYou":
      return look("waiting");
    case "succeeded":
      return elapsed < DONE_TURN_S ? { ...look("done", "happy"), until: DONE_TURN_S } : look("idle");
    case "failed":
      return look("blocked");
    case "offline":
      return look("idle", "neutral", true);
  }
}

const aheadToleranceMs = 10_000;

const workPhases: ReadonlySet<BotActivity> = new Set(["working", "thinking", "tools", "replying", "needsYou"]);

/**
 * Whether a time-limited look (a Turn reaction) plays when the avatar comes to
 * show `next`. It plays when the avatar sees a turn end (a Work phase or a
 * request gives way to it), or when `since` (milliseconds since the epoch)
 * says it began less than its look lasts ago, by the `now` clock. A reaction
 * seen any other way (on mount, on reconnecting, on opening a Space) is an old
 * one and isn't replayed. The avatar times the look from when it shows it, so
 * the engine's celebration always plays in full.
 */
export function reactionPlays(input: {
  readonly previous?: BotActivity | undefined;
  readonly next: BotActivity;
  readonly since?: number | undefined;
  readonly now: number;
}): boolean {
  const { previous, next, since, now } = input;
  const until = avatarLook(next, 0).until;
  if (until === undefined) return false;
  const turnEnded = previous !== undefined && workPhases.has(previous);
  // A start time from a clock running a little ahead counts; one far ahead is not trusted.
  const recent = since !== undefined && (now - since) / 1000 < until && since - now < aheadToleranceMs;
  return turnEnded || recent;
}

/**
 * The activity of a bot, or of one Space, from what the service reports.
 * With a conversation, its live state wins over the Space's coarse status.
 */
export function activityOf(input: {
  readonly connection: Connection;
  readonly space?: Space;
  readonly conversation?: Conversation;
}): BotActivity {
  const { connection, space, conversation } = input;
  if (connection.state !== "connected") return connection.state === "connecting" ? "idle" : "offline";
  if (conversation) {
    if (conversation.pendingRequests.length > 0) return "needsYou";
    if (conversation.isWorking) return conversation.activity?.phase ?? "working";
    const reaction = conversation.activity?.reaction;
    if (reaction) return reaction;
  }
  switch (space?.status) {
    case "waiting":
      return "needsYou";
    case "working":
      return "working";
    default:
      return "idle";
  }
}
