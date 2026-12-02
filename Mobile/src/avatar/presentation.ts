import type { BotStatus, ConnectionState, Conversation, WorkPhase } from "@botto/core/contract";

export type BotActivity = "idle" | WorkPhase | "needsYou" | "succeeded" | "failed" | "unavailable" | "offline";

export interface AvatarPresentation {
  readonly activity: BotActivity;
  /** Epoch milliseconds, shared by every face showing this activity. */
  readonly enteredAt: number;
  readonly workStartedAt?: number;
}

type CurrentActivity = BotStatus | "unavailable";

export interface AvatarSpaceObservation {
  readonly id: string;
  /** Omit activity until observed in this connection, including when only cached history exists. */
  readonly activity?: CurrentActivity;
  readonly observedAt?: number;
}

export interface AvatarPresentationInput {
  readonly profileId: string;
  readonly connection: ConnectionState;
  /** Known Spaces in this profile, even when their activity has yet to be observed. */
  readonly spaces: readonly AvatarSpaceObservation[];
  readonly directoryComplete?: boolean;
  readonly rosterStatus?: BotStatus;
  readonly openingSpaceId?: string;
  /** The profile's current open Space. Keep it here until a new selection is ready. */
  readonly conversation?: Pick<Conversation, "spaceId" | "selection" | "isWorking" | "pendingRequests" | "activity">;
}

export interface AvatarPresentations {
  readonly profile: AvatarPresentation;
  readonly selectedSpace: AvatarPresentation;
}

export const idleAvatar: AvatarPresentation = { activity: "idle", enteredAt: 0 };
const offlineAvatar: AvatarPresentation = { activity: "offline", enteredAt: 0 };

function coarse(status: CurrentActivity | undefined): BotActivity {
  return status === "waiting" ? "needsYou" : status ?? "idle";
}

function transition(previous: AvatarPresentation, activity: BotActivity, at: number): AvatarPresentation {
  if (previous.activity === activity) return previous;
  return { activity, enteredAt: at, ...(activity === "working" && { workStartedAt: at }) };
}

function phaseTime(date?: string): number | undefined {
  const time = date === undefined ? NaN : Date.parse(date);
  return Number.isFinite(time) ? time : undefined;
}

interface ObservedSpace {
  readonly status: CurrentActivity;
  readonly at: number;
  readonly presentation: AvatarPresentation;
}

/** One per active workspace. It keeps transient presentation clocks while the service refreshes. */
export class AvatarPresentationTracker {
  private profileId?: string;
  private hasConnected = false;
  private observations = new Map<string, ObservedSpace>();
  private roster = idleAvatar;
  private selection?: string;
  private live = idleAvatar;

  update(input: AvatarPresentationInput, now = Date.now()): AvatarPresentations {
    if (this.profileId !== input.profileId) this.hasConnected = false;
    if (this.profileId !== input.profileId || input.connection !== "connected") {
      this.profileId = input.profileId;
      this.observations.clear();
      this.roster = this.live = idleAvatar;
      this.selection = undefined;
    }
    if (input.connection !== "connected") {
      const face = this.hasConnected && input.connection === "disconnected" ? offlineAvatar : idleAvatar;
      return { profile: face, selectedSpace: face };
    }

    this.hasConnected = true;
    const next = new Map<string, ObservedSpace>();
    for (const { id, activity, observedAt = now } of input.spaces) {
      if (activity === undefined) continue;
      const previous = this.observations.get(id);
      next.set(id, previous && previous.at > observedAt ? previous : {
        status: activity, at: observedAt,
        presentation: transition(previous?.presentation ?? idleAvatar, coarse(activity), observedAt),
      });
    }
    this.observations = next;

    const candidate = input.conversation;
    const belongsToProfile = candidate && (
      candidate.spaceId === input.openingSpaceId || input.spaces.some(({ id }) => id === candidate.spaceId)
    );
    const conversation = belongsToProfile ? candidate : undefined;
    const selected = conversation?.spaceId ?? input.openingSpaceId;
    const current = selected === undefined ? undefined : next.get(selected);
    const liveStatus = conversation
      ? conversation.pendingRequests.length > 0 ? "waiting" : conversation.isWorking ? "working" : "idle"
      : undefined;
    const statuses = new Map(input.spaces.map(({ id }) => [id, next.get(id)?.status]));
    if (conversation) statuses.set(conversation.spaceId, liveStatus);
    const observed = [...statuses.values()];
    const covered = input.directoryComplete && observed.every((status) => status !== undefined && status !== "unavailable");
    const roster = covered ? undefined : input.rosterStatus;
    const profileStatus = roster === "waiting" || observed.includes("waiting") ? "waiting"
      : roster === "working" || observed.includes("working") ? "working"
      : observed.includes("unavailable") ? "unavailable"
      : observed.length && observed.every((status) => status === "idle") ? "idle"
      : undefined;
    this.roster = transition(this.roster, coarse(profileStatus), now);

    if (!conversation) {
      this.selection = undefined;
      this.live = idleAvatar;
      return { profile: this.roster, selectedSpace: current?.presentation ?? idleAvatar };
    }
    const sameOpening = this.selection === conversation.selection;
    const previous = sameOpening ? this.live : idleAvatar;
    this.selection = conversation.selection;
    const facts = conversation.activity;
    const observedBeforeOpen = sameOpening ? previous : current?.presentation ?? idleAvatar;
    if (liveStatus === "working") {
      const activity = facts?.phase ?? "working";
      const workStartedAt = phaseTime(facts?.workStartedAt) ?? observedBeforeOpen.workStartedAt ?? now;
      const enteredAt = phaseTime(facts?.phaseStartedAt) ?? (observedBeforeOpen.activity === activity ? observedBeforeOpen.enteredAt : now);
      this.live = { activity, enteredAt, workStartedAt };
    } else if (liveStatus === "waiting") {
      this.live = transition(observedBeforeOpen, "needsYou", now);
    } else if (sameOpening && facts?.reaction) {
      this.live = transition(previous, facts.reaction, now);
    } else if (previous.activity !== "succeeded" && previous.activity !== "failed") {
      this.live = idleAvatar;
    }
    const reaction = this.live.activity === "succeeded" || this.live.activity === "failed";
    const showLive = profileStatus !== "waiting" && (liveStatus === "working" || (reaction && profileStatus === "idle"));
    return { profile: showLive ? this.live : this.roster, selectedSpace: this.live };
  }
}
