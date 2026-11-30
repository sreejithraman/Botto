import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

import { Icon, type IconName } from "../icons.tsx";
import { cx } from "./cx.ts";

export type ButtonVariant =
  /** The one main action in a place: action orange. */
  | "primary"
  /** Secondary actions on paper. */
  | "soft"
  /** Quiet actions: toolbar items, "Show details". */
  | "ghost"
  /** An answer on a peach Needs-you card: raised, orange text. */
  | "answer";

export type ButtonSize = "small" | "medium" | "large";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly icon?: IconName;
  /** An icon after the label, such as the answer arrow. */
  readonly trailingIcon?: IconName;
  /**
   * The action this button started is waiting. The button holds its place,
   * shows progress and refuses a second press, so the action can't run twice.
   */
  readonly busy?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function Button(props: ButtonProps): ReactNode {
  const {
    variant = "soft",
    size = "medium",
    icon,
    trailingIcon,
    busy = false,
    className,
    children,
    disabled,
    type = "button",
    onClick,
    ...rest
  } = props;
  // Busy refuses presses without `disabled`, which would drop keyboard focus mid-action. The
  // click's default is cancelled, so a busy submit button also stops a form's implicit submission.
  const holding = busy && !disabled;
  return (
    <button
      {...rest}
      type={type}
      className={cx("b-button", `b-button--${variant}`, `b-button--${size}`, busy && "is-busy", className)}
      disabled={disabled}
      aria-disabled={holding || rest["aria-disabled"] || undefined}
      aria-busy={busy || undefined}
      onClick={holding ? (event) => event.preventDefault() : onClick}
    >
      {icon && <Icon name={icon} size={size === "large" ? 18 : 15} />}
      <span className="b-button__label">{children}</span>
      {trailingIcon && <Icon name={trailingIcon} size={13} className="b-button__trailing" />}
      {busy && <Beads className="b-button__beads" />}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  readonly icon: IconName;
  /** The accessible name. Icon buttons have no visible text, so this is required. */
  readonly label: string;
  /** `action` is the round orange send button; `plain` is a quiet square. */
  readonly variant?: "plain" | "action" | "stop";
  readonly size?: "small" | "medium";
  readonly busy?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function IconButton(props: IconButtonProps): ReactNode {
  const { icon, label, variant = "plain", size = "medium", busy = false, className, disabled, type = "button", ...rest } = props;
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={rest.title ?? label}
      className={cx("b-icon-button", `b-icon-button--${variant}`, `b-icon-button--${size}`, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      <Icon name={icon} size={size === "small" ? 14 : 16} />
    </button>
  );
}

/** A text action inside a sentence or beside a field. */
export function LinkButton(props: ButtonHTMLAttributes<HTMLButtonElement> & { readonly quiet?: boolean }): ReactNode {
  const { quiet = false, className, type = "button", ...rest } = props;
  return <button {...rest} type={type} className={cx("b-link", quiet && "b-link--quiet", className)} />;
}

/** Three dots that breathe: Botto's one progress mark. Decorative; say what is happening in text. */
export function Beads(props: { readonly className?: string; readonly still?: boolean }): ReactNode {
  return (
    <span className={cx("b-beads", props.still && "b-beads--still", props.className)} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
