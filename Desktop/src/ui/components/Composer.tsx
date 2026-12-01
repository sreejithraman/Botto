/**
 * The frame every message is written in: in a Space, and as Home's "What are
 * we getting into?" field. The frame owns the look, Enter to send and the
 * send or stop button; the conversation (W10) fills the slots.
 */
import { type ReactNode, type Ref, useId } from "react";

import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";

export interface ComposerFrameProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Called on Enter (Shift-Enter adds a line) and the send button. Not called while `sending`. */
  readonly onSubmit: () => void;
  /** The field's name, such as "Message Pip". Also its placeholder unless one is given. */
  readonly label: string;
  readonly placeholder?: string;
  /** Home's larger, rounder field, or a slim pill with the field and buttons on one row (a Space). */
  readonly size?: "regular" | "large" | "pill";
  /** Above the field: attached file chips, a "Name it" row. */
  readonly top?: ReactNode;
  /** Before the send button, on the left: the attach button. */
  readonly leading?: ReactNode;
  /** Before the send button, on the right: the model menu, a hint. */
  readonly trailing?: ReactNode;
  /** Files are attached, so the message can go without text. */
  readonly hasAttachments?: boolean;
  /** A send is on its way: the button waits and Enter does nothing. */
  readonly sending?: boolean;
  /** Botto is working: the button stops the turn instead of sending, and Enter doesn't send. */
  readonly onStop?: () => void;
  /** Files are dragged over: the frame lights up and says so. */
  readonly dropping?: boolean;
  /** Under the field, beside the frame: why sending is blocked, such as "Connecting…". */
  readonly note?: ReactNode;
  readonly disabled?: boolean;
  readonly fieldRef?: Ref<HTMLTextAreaElement>;
  readonly className?: string;
}

export function ComposerFrame(props: ComposerFrameProps): ReactNode {
  const {
    value,
    onChange,
    onSubmit,
    label,
    placeholder = label,
    size = "regular",
    top,
    leading,
    trailing,
    hasAttachments = false,
    sending = false,
    onStop,
    dropping = false,
    note,
    disabled = false,
    fieldRef,
    className,
  } = props;
  const noteId = useId();
  const empty = !value.trim() && !hasAttachments;
  const submit = () => {
    if (!empty && !sending && !disabled && !onStop) onSubmit();
  };
  const field = (
    <textarea
      ref={fieldRef}
      className="b-composer__field"
      aria-label={label}
      aria-describedby={note ? noteId : undefined}
      placeholder={placeholder}
      rows={size === "regular" ? 2 : 1}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          submit();
        }
      }}
    />
  );
  const send = onStop ? (
    <IconButton icon="stop" label="Stop" variant="stop" onClick={onStop} />
  ) : (
    <IconButton icon="arrowUp" label="Send" variant="action" busy={sending} disabled={empty || disabled} onClick={submit} />
  );
  return (
    <div className={cx("b-composer", `b-composer--${size}`, dropping && "is-dropping", className)}>
      {dropping && (
        <div className="b-composer__drop" aria-hidden="true">
          Drop to attach
        </div>
      )}
      {top}
      {size === "pill" ? (
        <div className="b-composer__line">
          {leading && <span className="b-composer__slot">{leading}</span>}
          {field}
          {trailing && <span className="b-composer__slot">{trailing}</span>}
          <span className="b-composer__slot">{send}</span>
        </div>
      ) : (
        <>
          {field}
          <div className="b-composer__row">
            {leading}
            <span className="b-composer__spacer" />
            {trailing}
            {send}
          </div>
        </>
      )}
      {note && (
        <p id={noteId} className="b-composer__note">
          {note}
        </p>
      )}
    </div>
  );
}
