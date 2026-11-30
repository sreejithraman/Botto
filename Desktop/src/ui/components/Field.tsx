import { type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes, useId } from "react";

import { Icon } from "../icons.tsx";
import { cx } from "./cx.ts";
import { Kbd } from "./Marks.tsx";

interface FieldFrame {
  /** Every field has a name. Hide it visually only when a placeholder and context make it plain. */
  readonly label: string;
  readonly labelHidden?: boolean;
  /** Help under the field. */
  readonly hint?: ReactNode;
  /** What's wrong, in plain words, and how to fix it. Marks the field invalid. */
  readonly error?: ReactNode;
}

function useFrame(props: FieldFrame) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errorId = props.error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  const label = (
    <label htmlFor={id} className={cx("b-field__label", props.labelHidden && "b-visually-hidden")}>
      {props.label}
    </label>
  );
  const notes = (
    <>
      {props.error && (
        <p id={errorId} className="b-field__error">
          {props.error}
        </p>
      )}
      {props.hint && (
        <p id={hintId} className="b-field__hint">
          {props.hint}
        </p>
      )}
    </>
  );
  return { id, describedBy, label, notes };
}

export interface TextFieldProps extends FieldFrame, Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  readonly ref?: Ref<HTMLInputElement>;
}

export function TextField(props: TextFieldProps): ReactNode {
  const { label: _label, labelHidden: _hidden, hint: _hint, error, className, ...input } = props;
  const frame = useFrame(props);
  return (
    <div className={cx("b-field", className)}>
      {frame.label}
      <input
        {...input}
        id={frame.id}
        className="b-field__input"
        aria-invalid={error ? true : undefined}
        aria-describedby={frame.describedBy}
      />
      {frame.notes}
    </div>
  );
}

export interface TextAreaProps extends FieldFrame, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> {
  readonly ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea(props: TextAreaProps): ReactNode {
  const { label: _label, labelHidden: _hidden, hint: _hint, error, className, ...area } = props;
  const frame = useFrame(props);
  return (
    <div className={cx("b-field", className)}>
      {frame.label}
      <textarea
        {...area}
        id={frame.id}
        className="b-field__input b-field__input--area"
        aria-invalid={error ? true : undefined}
        aria-describedby={frame.describedBy}
      />
      {frame.notes}
    </div>
  );
}

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  readonly label: string;
  /** The shortcut that focuses this field, shown at its end, such as `⌘K`. */
  readonly shortcut?: string;
  readonly ref?: Ref<HTMLInputElement>;
}

export function SearchField(props: SearchFieldProps): ReactNode {
  const { label, shortcut, className, ...input } = props;
  return (
    <div className={cx("b-search", className)} role="search">
      <Icon name="search" size={15} />
      <input {...input} type="search" aria-label={label} className="b-search__input" />
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </div>
  );
}
