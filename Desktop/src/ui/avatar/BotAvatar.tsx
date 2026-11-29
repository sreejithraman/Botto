import { useEffect, useLayoutEffect, useReducer, useRef, type ReactNode } from "react";
import { mountAvatar, type AvatarOptions, type MountedAvatar } from "open-bot-avatar/dom";

import { avatarLook, type BotActivity } from "./activity.ts";
import { resolveLook, type BotLook } from "./catalog.ts";
import { engineMaterials } from "./materials.ts";
import "./avatar.css";

export interface BotAvatarProps {
  readonly look: BotLook;
  readonly activity?: BotActivity;
  /**
   * When `activity` began, in milliseconds since the epoch. Without it, an
   * activity that changes while the avatar is shown begins then, and the one
   * it mounts with began long ago, so an old Turn reaction is not replayed.
   */
  readonly activitySince?: number;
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
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const began = useActivityStart(activity, props.activitySince);
  const elapsed = Math.max(0, (Date.now() - began) / 1000);
  const shown = avatarLook(activity, elapsed);
  const resolved = resolveLook(look);
  const options: AvatarOptions = {
    definition: resolved.definition,
    color: resolved.color,
    material: engineMaterials[resolved.material],
    state: shown.state,
    mood: shown.mood,
    still: still || shown.still,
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
  const until = shown.until;
  useEffect(() => {
    if (until === undefined) return;
    const timer = setTimeout(redraw, Math.max(0, (until - elapsed) * 1000) + 16);
    return () => clearTimeout(timer);
  }, [until, began, activity]);

  return (
    <div
      ref={host}
      className={props.className ? `botto-avatar ${props.className}` : "botto-avatar"}
      style={{ width: size, height: size }}
      data-look={resolved.definition.id}
      data-material={resolved.material}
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

function useActivityStart(activity: BotActivity, given: number | undefined): number {
  const seen = useRef<{ readonly activity: BotActivity; readonly at: number } | null>(null);
  if (seen.current === null) seen.current = { activity, at: -Infinity };
  else if (seen.current.activity !== activity) seen.current = { activity, at: Date.now() };
  return given ?? seen.current.at;
}
