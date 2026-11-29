/** Empty, loading and error states for a whole screen or one region of it. */
import type { ReactNode } from "react";

import type { BotLook } from "../avatar/index.ts";
import { BotFace } from "./BotFace.tsx";
import { BotSays } from "./BotSays.tsx";
import { Beads } from "./Button.tsx";
import { cx } from "./cx.ts";

/** Nothing here yet, and what to do about it. */
export function EmptyState(props: {
  readonly title: string;
  readonly children?: ReactNode;
  /** The bot's face, for a bot-owned place; omit for plain lists. */
  readonly look?: BotLook;
  readonly actions?: ReactNode;
  readonly headingLevel?: 2 | 3;
  readonly compact?: boolean;
}): ReactNode {
  const Heading = props.headingLevel === 3 ? "h3" : "h2";
  return (
    <section className={cx("b-empty", props.compact && "b-empty--compact")} aria-label={props.title}>
      {props.look && <BotFace look={props.look} size={props.compact ? 64 : 120} halo={!props.compact} />}
      <Heading className="b-empty__title">{props.title}</Heading>
      {props.children && <div className="b-empty__body">{props.children}</div>}
      {props.actions && <div className="b-empty__actions">{props.actions}</div>}
    </section>
  );
}

/**
 * Waiting on something the person asked for. Show this only when it blocks
 * what they're doing; quiet background work shows nothing (App/Views/AGENTS.md).
 */
export function LoadingState(props: { readonly label: string; readonly fill?: boolean }): ReactNode {
  return (
    <div className={cx("b-loading", props.fill && "b-loading--fill")} role="status" aria-busy="true">
      <Beads />
      <span className="b-loading__label">{props.label}</span>
    </div>
  );
}

/** Something failed and blocks this place. The bot explains, with one way forward. */
export function ErrorState(props: {
  readonly look: BotLook;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly headingLevel?: 1 | 2;
}): ReactNode {
  return (
    <div className="b-error-state">
      <BotSays
        look={props.look}
        activity="failed"
        size="large"
        role="alert"
        title={props.title}
        headingLevel={props.headingLevel ?? 2}
        actions={props.actions}
      >
        {props.children}
      </BotSays>
    </div>
  );
}
