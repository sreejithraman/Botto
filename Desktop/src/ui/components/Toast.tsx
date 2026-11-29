/**
 * A short confirmation after something happened ("Archived Garden plan", with
 * Undo). One at a time, at the bottom of the window, read out politely. A
 * plain toast leaves after a few seconds; one with an action stays until it is
 * used, closed, or replaced, so the keyboard can reach it. Not for errors
 * that need a fix: those are spoken by the bot where they happen.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { IconButton, LinkButton } from "./Button.tsx";

export interface ToastAction {
  readonly label: string;
  readonly onAction: () => void;
}

export interface ToastMessage {
  readonly text: string;
  readonly action?: ToastAction;
}

interface Toaster {
  show(message: ToastMessage | string): void;
  dismiss(): void;
}

const ToastContext = createContext<Toaster>({ show: () => {}, dismiss: () => {} });

const visibleMs = 4_000;

export function ToastProvider(props: { readonly children: ReactNode }): ReactNode {
  const [current, setCurrent] = useState<(ToastMessage & { readonly key: number }) | undefined>();
  const counter = useRef(0);
  const dismiss = useCallback(() => setCurrent(undefined), []);
  const show = useCallback((message: ToastMessage | string) => {
    counter.current += 1;
    setCurrent({ ...(typeof message === "string" ? { text: message } : message), key: counter.current });
  }, []);
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {props.children}
      {/* The live region stays mounted so screen readers hear each new message. */}
      <div className="b-toast-region" role="status" aria-live="polite">
        {current && <Toast key={current.key} message={current} onDismiss={dismiss} />}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): Toaster {
  return useContext(ToastContext);
}

/** The toast itself. It stays while the pointer or keyboard focus is on it. */
export function Toast(props: { readonly message: ToastMessage; readonly onDismiss?: () => void; readonly static?: boolean }): ReactNode {
  const { message, onDismiss } = props;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || props.static || !onDismiss || message.action) return;
    const timer = setTimeout(onDismiss, visibleMs);
    return () => clearTimeout(timer);
  }, [held, onDismiss, props.static, message.action]);
  return (
    <div
      className={props.static ? "b-toast b-toast--static" : "b-toast"}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{message.text}</span>
      {message.action && (
        <LinkButton
          className="b-toast__action"
          onClick={() => {
            message.action?.onAction();
            onDismiss?.();
          }}
        >
          {message.action.label}
        </LinkButton>
      )}
      {message.action && onDismiss && (
        <IconButton icon="close" label="Dismiss" size="small" className="b-toast__close" onClick={onDismiss} />
      )}
    </div>
  );
}
