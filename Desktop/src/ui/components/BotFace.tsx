/**
 * The bot's face as the design system frames it: W5's `BotAvatar`, unchanged,
 * with the warm halo behind a big face and Botto's Activity cues beside it.
 */
import type { ReactNode } from "react";

import type { Bot } from "../../contract/model.ts";
import { BotAvatar, type BotActivity, type BotLook, placeholderLook } from "../avatar/index.ts";
import { cx } from "./cx.ts";

/**
 * The look to draw for a bot: its saved look v2, or, with none saved yet,
 * the placeholder (the signature bot in Gray) every client draws until a
 * look is saved.
 */
export function lookOf(bot: Bot | undefined): BotLook {
  return bot?.look ?? placeholderLook;
}

/** What the person reads for an activity, as a status line under a name; nothing when all is quiet. */
export function activityWords(activity: BotActivity): string | undefined {
  switch (activity) {
    case "idle":
    case "succeeded":
      return undefined;
    case "working":
    case "tools":
      return "working";
    case "thinking":
      return "thinking";
    case "replying":
      return "replying";
    case "needsYou":
      return "waiting on you";
    case "failed":
      return "hit a problem";
    case "offline":
      return "offline";
  }
}

export interface BotFaceProps {
  readonly look: BotLook;
  readonly activity?: BotActivity;
  /** When `activity` began, if known; see `BotAvatarProps.activitySince`. */
  readonly activitySince?: number;
  readonly size?: number;
  /** The warm glow behind the hero face on Home and in big messages. */
  readonly halo?: boolean;
  /** Accessible name, such as "Pip, waiting on you". Empty hides the face from assistive tech. */
  readonly label?: string;
  readonly still?: boolean;
  readonly className?: string;
}

export function BotFace(props: BotFaceProps): ReactNode {
  const { look, activity = "idle", size = 56, halo = false, label = "", still, className } = props;
  const cue = cueOf(activity);
  return (
    <span
      className={cx("b-face", halo && "b-face--halo", className)}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
    >
      {halo && <span className="b-face__halo" aria-hidden="true" />}
      <BotAvatar
        look={look}
        activity={activity}
        activitySince={props.activitySince}
        size={size}
        {...(still === undefined ? {} : { still })}
      />
      {cue && size >= 24 && (
        <span
          className={cx("b-face__cue", `b-face__cue--${cue}`, size >= 96 && "b-face__cue--large")}
          aria-hidden="true"
        >
          {cue === "question" ? "?" : cue === "error" ? "!" : ""}
        </span>
      )}
    </span>
  );
}

type Cue = "question" | "error" | "offline";

/** Botto's Activity cues drawn beside the face: the question mark, the error mark and no signal. */
function cueOf(activity: BotActivity): Cue | undefined {
  switch (activity) {
    case "needsYou":
      return "question";
    case "failed":
      return "error";
    case "offline":
      return "offline";
    default:
      return undefined;
  }
}
