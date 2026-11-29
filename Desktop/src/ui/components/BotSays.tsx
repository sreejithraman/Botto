/**
 * The bot speaks. Direction A has one pattern for greetings, guidance and
 * problems: the bot's face beside a speech bubble, with at most one main fix.
 */
import type { ReactNode } from "react";

import type { BotActivity, BotLook } from "../avatar/index.ts";
import { BotFace } from "./BotFace.tsx";
import { cx } from "./cx.ts";

export type BotSaysSize =
  /** Fills a screen: the greeting, an engine that can't start. Title and body. */
  | "large"
  /** One line in a pill, floating over content: a lost connection. */
  | "small"
  /** In a conversation, beside the face, peach: a send that may not have arrived. */
  | "inline";

export interface BotSaysProps {
  readonly look: BotLook;
  readonly activity?: BotActivity;
  readonly size?: BotSaysSize;
  /** The headline. `large` renders it as the page's heading at `headingLevel`. */
  readonly title?: ReactNode;
  readonly headingLevel?: 1 | 2;
  readonly children?: ReactNode;
  /** The fix, and at most one other action. */
  readonly actions?: ReactNode;
  /** Extra content under the actions, such as a server log. */
  readonly footer?: ReactNode;
  /** `alert` for a problem that just happened; `status` for one the person can read at leisure. */
  readonly role?: "alert" | "status";
  readonly className?: string;
}

const faceSize: Record<BotSaysSize, number> = { large: 150, small: 36, inline: 30 };

export function BotSays(props: BotSaysProps): ReactNode {
  const { size = "large", headingLevel = 1, look, activity, title, children, actions, footer, role, className } = props;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className={cx("b-says", `b-says--${size}`, className)} role={role}>
      <BotFace look={look} size={faceSize[size]} halo={size === "large"} {...(activity ? { activity } : {})} />
      <div className="b-says__bubble">
        {title &&
          (size === "large" ? (
            <Heading className="b-says__title">{title}</Heading>
          ) : (
            <p className="b-says__title">{title}</p>
          ))}
        {children && <div className="b-says__body">{children}</div>}
        {actions && <div className="b-says__actions">{actions}</div>}
        {footer}
      </div>
    </div>
  );
}
