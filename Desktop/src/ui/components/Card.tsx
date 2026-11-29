/** Grouping: a card ground and a section heading. */
import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "./cx.ts";
import { Count } from "./Marks.tsx";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** `surface` sits on paper quietly; `raised` floats; `tint` is peach, for things that need the person. */
  readonly tone?: "surface" | "raised" | "tint";
}

export function Card(props: CardProps): ReactNode {
  const { tone = "surface", className, ...rest } = props;
  return <div {...rest} className={cx("b-card", `b-card--${tone}`, className)} />;
}

/** A section of a screen with a heading and an optional count, such as "Needs you 2". */
export function Section(props: {
  readonly title: string;
  readonly count?: number;
  readonly countLabel?: string;
  /** Things at the heading's end, such as a "Show all" link. */
  readonly accessory?: ReactNode;
  readonly headingLevel?: 2 | 3;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  const Heading = props.headingLevel === 3 ? "h3" : "h2";
  return (
    <section className={cx("b-section", props.className)} aria-label={props.title}>
      <div className="b-section__head">
        <Heading className="b-section__title">{props.title}</Heading>
        {props.count !== undefined && (
          <Count value={props.count} {...(props.countLabel ? { label: props.countLabel } : {})} />
        )}
        {props.accessory && <span className="b-section__accessory">{props.accessory}</span>}
      </div>
      {props.children}
    </section>
  );
}
