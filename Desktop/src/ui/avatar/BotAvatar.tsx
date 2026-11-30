import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { mountAvatar, type AvatarOptions, type MountedAvatar } from "open-bot-avatar/dom";

import { avatarLook, reactionPlays, type BotActivity } from "./activity.ts";
import { resolveLook, type BotLook } from "./catalog.ts";
import { engineMaterials } from "./materials.ts";
import { usePrefersReducedMotion, useTexture } from "./texture.ts";
import "./avatar.css";

export interface BotAvatarProps {
  readonly look: BotLook;
  readonly activity?: BotActivity;
  /**
   * When `activity` began, in milliseconds since the epoch, if known. Pass the
   * same value on every render. A Turn reaction plays when the avatar sees the
   * turn end, or while this says it is fresh; a newer value replays it for a
   * new turn. See `reactionPlays`.
   */
  readonly activitySince?: number | undefined;
  /** Width and height in CSS pixels. */
  readonly size?: number;
  /** One fixed pose, for thumbnails. */
  readonly still?: boolean;
  /** `"system"` follows the person's Reduce Motion setting. */
  readonly reducedMotion?: boolean | "system";
  /** Accessible name. Empty (the default) hides the avatar from assistive tech. */
  readonly label?: string;
  readonly className?: string;
}

/**
 * A bot's drawn face, live. Every avatar on the page shares the engine's one
 * frame loop; small and offscreen avatars redraw less often or not at all.
 */
export function BotAvatar(props: BotAvatarProps): ReactNode {
  const { look, activity = "idle", size = 56, still = false, reducedMotion = "system", label = "" } = props;
  const host = useRef<HTMLDivElement>(null);
  const avatar = useRef<MountedAvatar | null>(null);
  const shownOptions = useRef<AvatarOptions | null>(null);
  const [tick, redraw] = useReducer((n: number) => n + 1, 0);

  const began = useActivityStart(activity, props.activitySince);
  const elapsed = Math.max(0, (performance.now() - began) / 1000);
  const shown = avatarLook(activity, elapsed);
  const resolved = resolveLook(look);
  const fixed = still || shown.still;
  const systemReduced = usePrefersReducedMotion();
  const finish = useTexture(resolved.material, size, !fixed && !(reducedMotion === true || (reducedMotion === "system" && systemReduced)), host);
  const options: AvatarOptions = {
    definition: resolved.definition,
    color: resolved.color,
    material: engineMaterials[finish],
    state: shown.state,
    mood: shown.mood,
    still: fixed,
    reducedMotion,
    label,
  };

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    shownOptions.current ??= options;
    avatar.current = mountAvatar(element, shownOptions.current);
    return () => {
      avatar.current?.destroy();
      avatar.current = null;
    };
    // Mount once; later changes go through update below.
  }, []);

  useLayoutEffect(() => {
    const last = shownOptions.current;
    shownOptions.current = options;
    if (!avatar.current || (last && sameOptions(last, options))) return;
    avatar.current.update(options);
  });

  // A look that gives way to another (a celebration ending) needs one more render.
  // Each render re-arms from the clock, so an early timer only checks again.
  const until = shown.until;
  useEffect(() => {
    if (until === undefined) return;
    const remaining = until - (performance.now() - began) / 1000;
    const timer = setTimeout(redraw, Math.max(0, remaining * 1000) + 16);
    return () => clearTimeout(timer);
  }, [until, began, activity, tick]);

  return (
    <div
      ref={host}
      className={props.className ? `botto-avatar ${props.className}` : "botto-avatar"}
      style={{ width: size, height: size }}
      data-look={resolved.definition.id}
      data-material={resolved.material}
      data-finish={finish}
      data-state={shown.state}
      data-mood={shown.mood}
      data-still={options.still ? "" : undefined}
    />
  );
}

function sameOptions(a: AvatarOptions, b: AvatarOptions): boolean {
  return (
    a.definition === b.definition &&
    a.color === b.color &&
    a.material === b.material &&
    a.state === b.state &&
    a.mood === b.mood &&
    a.still === b.still &&
    a.reducedMotion === b.reducedMotion &&
    a.label === b.label
  );
}

/**
 * When this avatar started showing `activity`, on the `performance.now()`
 * clock, or `-Infinity` for a Turn reaction that isn't played. Kept as state,
 * so a discarded render changes nothing.
 */
function useActivityStart(activity: BotActivity, since: number | undefined): number {
  const start = (previous: BotActivity | undefined) =>
    avatarLook(activity, 0).until === undefined || reactionPlays({ previous, next: activity, since, now: Date.now() })
      ? performance.now()
      : -Infinity;
  const [seen, setSeen] = useState(() => ({ activity, since, at: start(undefined) }));
  const newer = since !== undefined && (seen.since === undefined || since > seen.since);
  if (seen.activity === activity && !newer) return seen.at;
  // A new activity, or the same reaction again for a newer turn.
  const at = seen.activity === activity ? (reactionPlays({ next: activity, since, now: Date.now() }) ? performance.now() : seen.at) : start(seen.activity);
  setSeen({ activity, since, at });
  return at;
}
