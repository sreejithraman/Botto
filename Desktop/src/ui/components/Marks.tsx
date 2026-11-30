/** Small marks: counts, tags, dots, keyboard hints, switches and segmented choices. */
import { type ReactNode, useId } from "react";

import { Icon, type IconName } from "../icons.tsx";
import { Beads } from "./Button.tsx";
import { cx } from "./cx.ts";

/** A number of things waiting, such as Needs-you requests. Give it a label when the number alone is unclear. */
export function Count(props: { readonly value: number; readonly label?: string }): ReactNode {
  if (props.value <= 0) return null;
  const shown = props.value > 99 ? "99+" : String(props.value);
  return (
    <>
      <span className="b-count" aria-hidden={props.label ? true : undefined}>
        {shown}
      </span>
      {props.label && <span className="b-visually-hidden">{props.label}</span>}
    </>
  );
}

export type TagTone =
  /** Needs you: filled orange, with the question cue. */
  | "needsYou"
  /** Botto is working: raised, with breathing dots. */
  | "working"
  /** A send that may not have arrived. */
  | "unsure"
  /** Plain information. */
  | "neutral";

export function Tag(props: { readonly tone?: TagTone; readonly children: ReactNode }): ReactNode {
  const { tone = "neutral" } = props;
  return (
    <span className={cx("b-tag", `b-tag--${tone}`)}>
      {tone === "needsYou" && <span className="b-tag__cue" aria-hidden="true">?</span>}
      {tone === "working" && <Beads />}
      {props.children}
    </span>
  );
}

/** A small round mark: unread (orange), or connected (green). Decorative unless labelled. */
export function Dot(props: { readonly tone?: "unread" | "running" | "quiet"; readonly label?: string }): ReactNode {
  const { tone = "unread", label } = props;
  return (
    <span
      className={cx("b-dot", `b-dot--${tone}`)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

/** A keyboard shortcut, such as ⌘K. */
export function Kbd(props: { readonly children: ReactNode }): ReactNode {
  return <kbd className="b-kbd">{props.children}</kbd>;
}

export function Switch(props: {
  readonly label: string;
  /** Hide the label visually when the row around the switch names it, such as a routine's "Morning brief active". */
  readonly labelHidden?: boolean;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
}): ReactNode {
  const id = useId();
  return (
    <span className="b-switch-row">
      <label htmlFor={id} className={cx("b-switch-row__label", props.labelHidden && "b-visually-hidden")}>
        {props.label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={props.checked}
        disabled={props.disabled}
        className="b-switch"
        onClick={() => props.onChange(!props.checked)}
      >
        <i />
      </button>
    </span>
  );
}

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconName;
}

/** A choice of two to four modes, such as "New space" and "Ask in Main Space". Arrow keys move the choice. */
export function Segmented<T extends string>(props: {
  readonly label: string;
  readonly options: readonly SegmentOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}): ReactNode {
  const { options, value, onChange } = props;
  const move = (by: number) => {
    const index = options.findIndex((option) => option.value === value);
    const next = options[(index + by + options.length) % options.length];
    if (next) onChange(next.value);
  };
  return (
    <div
      className="b-segmented"
      role="radiogroup"
      aria-label={props.label}
      onKeyDown={(event) => {
        const group = event.currentTarget;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") move(1);
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(-1);
        else return;
        event.preventDefault();
        requestAnimationFrame(() => (group.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus());
      }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size={12} />}
          {option.label}
        </button>
      ))}
    </div>
  );
}
