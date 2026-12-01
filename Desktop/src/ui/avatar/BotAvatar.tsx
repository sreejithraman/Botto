import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DEFAULT_DEPTH, DEFAULT_EYE_COLOR } from "open-bot-avatar";
import { mountAvatar, type AvatarOptions, type MountedAvatar } from "open-bot-avatar/dom";

import type { BotLook } from "../../contract/model.ts";
import { avatarLook, reactionPlays, type BotActivity } from "./activity.ts";
import { mixColor, resolveLook, smallEdge, textureInfo } from "./catalog.ts";
import { engineMaterials } from "./materials.ts";
import { usePixelRatio, usePrefersReducedMotion, useTexture } from "./texture.ts";
import "./avatar.css";

export interface BotAvatarProps {
  /** A saved or proposed look v2. Undefined draws the placeholder: the signature bot in Gray. */
  readonly look: BotLook | undefined;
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
 *
 * Textures (look-v2.md, Textures): Flat, Fluffy and Glass are the engine's own
 * materials. Sticker draws flat with no depth, and `avatar.css` adds its white
 * edge and soft shadow. Neon darkens the body and lights the eyes in the
 * bot's colour, and `avatar.css` adds the glow. A small face nearly as light
 * as the paper gets a hairline rim (`smallEdge`, W37-D1), drawn by
 * `avatar.css` inside any texture's own edge. The constants are the catalog's.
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
  const texture = textureInfo(resolved.texture);
  const fixed = still || shown.still;
  const systemReduced = usePrefersReducedMotion();
  const pixelRatio = usePixelRatio();
  const finish = useTexture(texture.engine.material, size, !fixed && !(reducedMotion === true || (reducedMotion === "system" && systemReduced)), host);
  const body = texture.host?.body ? mixColor(resolved.color, texture.host.body.mix, texture.host.body.amount) : resolved.color;
  const options: AvatarOptions = {
    definition: resolved.definition,
    color: body,
    // Always given, so an update from another texture resets them.
    eyeColor: texture.host?.eyes ? mixColor(resolved.color, texture.host.eyes.mix, texture.host.eyes.amount) : DEFAULT_EYE_COLOR,
    depth: texture.engine.depth ?? DEFAULT_DEPTH,
    material: engineMaterials[finish],
    state: shown.state,
    // An activity's own mood wins; at rest the bot keeps the look's.
    mood: shown.mood === "neutral" ? resolved.mood : shown.mood,
    still: fixed,
    reducedMotion,
    label,
  };

  const edge = smallEdge(body, size);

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
      style={
        {
          width: size,
          height: size,
          "--avatar-unit": `${Math.max(1, size * 0.025)}px`,
          "--avatar-color": resolved.color,
          ...(edge ? { "--avatar-edge": edge, "--avatar-hairline": `${1 / pixelRatio}px` } : {}),
        } as CSSProperties
      }
      data-look={resolved.definition.id}
      data-texture={resolved.texture}
      data-edge={edge ? "" : undefined}
      data-finish={finish}
      data-state={shown.state}
      data-mood={options.mood}
      data-still={options.still ? "" : undefined}
    />
  );
}

function sameOptions(a: AvatarOptions, b: AvatarOptions): boolean {
  return (
    a.definition === b.definition &&
    a.color === b.color &&
    a.eyeColor === b.eyeColor &&
    a.depth === b.depth &&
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
