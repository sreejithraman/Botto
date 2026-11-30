/**
 * Sheets and dialogs on the platform's modal `<dialog>`: it traps focus, makes
 * the rest of the window inert, closes on Escape and returns focus on close.
 */
import { type ReactNode, useEffect, useId, useRef } from "react";

import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";

export interface SheetProps {
  readonly open: boolean;
  /** Called on Escape, the close button or a click on the scrim. */
  readonly onClose: () => void;
  readonly title: string;
  /** A line under the title. */
  readonly subtitle?: ReactNode;
  readonly children?: ReactNode;
  /** Buttons along the bottom, the main one last. */
  readonly actions?: ReactNode;
  /** `wide` for previews and pickers. */
  readonly width?: "regular" | "wide";
  readonly className?: string;
}

function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  // Whether the dialog should be showing, updated as it is shown or closed rather than at
  // render, so a `close` event from before a reopen can't land between the two.
  const wanted = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    wanted.current = open;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const cancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    // Closed from outside, as the shell does when a window-wide problem covers the screen.
    // The event comes a task after `close()`: if the dialog was opened again meanwhile, it's stale.
    const closed = () => {
      if (wanted.current && !dialog.open) onClose();
    };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", closed);
    return () => {
      dialog.removeEventListener("cancel", cancel);
      dialog.removeEventListener("close", closed);
    };
  }, [onClose]);
  return ref;
}

/** A focused task over the window: a preview, a picker, a form. */
export function Sheet(props: SheetProps): ReactNode {
  const { open, onClose, title, subtitle, children, actions, width = "regular", className } = props;
  const ref = useModal(open, onClose);
  const titleId = useId();
  const pressedScrim = useRef(false);
  return (
    <dialog
      ref={ref}
      className={cx("b-sheet", `b-sheet--${width}`, className)}
      aria-labelledby={titleId}
      // A press that starts and ends on the scrim (the dialog box outside its content) closes the
      // sheet; a text selection that ends there doesn't.
      onPointerDown={(event) => (pressedScrim.current = event.target === event.currentTarget)}
      onClick={(event) => {
        if (pressedScrim.current && event.target === event.currentTarget) onClose();
        pressedScrim.current = false;
      }}
    >
      {open && (
        <div className="b-sheet__content">
          <header className="b-sheet__header">
            <div>
              <h2 id={titleId} className="b-sheet__title">
                {title}
              </h2>
              {subtitle && <p className="b-sheet__subtitle">{subtitle}</p>}
            </div>
            <IconButton icon="close" label="Close" onClick={onClose} />
          </header>
          <div className="b-sheet__body">{children}</div>
          {actions && <footer className="b-sheet__actions">{actions}</footer>}
        </div>
      )}
    </dialog>
  );
}

export interface DialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children?: ReactNode;
  /** The buttons; the safe choice first, the main one last. */
  readonly actions: ReactNode;
}

/** A short question that needs an answer before going on, such as confirming an archive. */
export function Dialog(props: DialogProps): ReactNode {
  const { open, onClose, title, children, actions } = props;
  const ref = useModal(open, onClose);
  const titleId = useId();
  const bodyId = useId();
  return (
    <dialog
      ref={ref}
      className="b-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
    >
      {open && (
        <div className="b-dialog__content">
          <h2 id={titleId} className="b-dialog__title">
            {title}
          </h2>
          {children && (
            <div id={bodyId} className="b-dialog__body">
              {children}
            </div>
          )}
          <div className="b-dialog__actions">{actions}</div>
        </div>
      )}
    </dialog>
  );
}
