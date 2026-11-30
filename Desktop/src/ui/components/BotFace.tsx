/**
 * The bot's face as the design system frames it: W5's `BotAvatar`, unchanged,
 * with the warm halo behind a big face and Botto's Activity cues beside it.
 */
import type { ReactNode } from "react";

import type { Bot } from "../../contract/model.ts";
import { BotAvatar, type BotActivity, catalogLook, type BotLook } from "../avatar/index.ts";
import { cx } from "./cx.ts";

/** The look a bot wears until W22's look v2 lands: Pip's fluffy orange mug, or a catalog look the bot names. */
export const defaultLook: BotLook = { definition: "mug", color: "#FF6A1A", material: "fluffy" };

/**
 * The look to draw for a bot. Placeholder until W22 replaces the shared look:
 * a shape naming a catalog look is used as it is, anything else draws the default.
 */
export function lookOf(bot: Bot | undefined): BotLook {
  const shape = bot?.appearance?.shape;
  const color = bot?.appearance?.color;
  if (shape && catalogLook(shape)) {
    return { definition: shape, ...(color?.startsWith("#") ? { color } : {}), material: "fluffy" };
  }
  return defaultLook;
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
      <BotAvatar look={look} activity={activity} size={size} {...(still === undefined ? {} : { still })} />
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
