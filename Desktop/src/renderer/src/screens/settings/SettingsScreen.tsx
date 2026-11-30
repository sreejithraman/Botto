/**
 * Settings: how Botto runs on this computer. The engine and the t3 it runs,
 * updates, phone notifications, how a phone reaches this computer, and about.
 * It stands alone, so it opens even while the engine can't start: the fix for
 * an engine that won't start (its executable) lives here.
 */
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";

import type { Place, ScreenRoute } from "../../../../ui/shell/index.ts";
import { AboutSection } from "./AboutSection.tsx";
import { ConnectionSection } from "./ConnectionSection.tsx";
import { EngineSection } from "./EngineSection.tsx";
import { NotificationsSection } from "./NotificationsSection.tsx";
import { UpdatesSection } from "./UpdatesSection.tsx";
import "./settings.css";

export const settingsPlace: Place = { route: "settings", params: {} };

export const settingsRoute: ScreenRoute = {
  id: "settings",
  path: "/settings",
  kind: "page",
  standsAlone: true,
  title: () => "Settings",
  render: () => <SettingsScreen />,
};

function SettingsScreen(): ReactNode {
  return (
    <div className="settings">
      <header className="settings__header">
        <h1 className="settings__title">Settings</h1>
        <p className="settings__lede">How Botto runs on this {computer()}.</p>
      </header>
      <EngineSection />
      <UpdatesSection />
      <NotificationsSection />
      <ConnectionSection />
      <AboutSection />
    </div>
  );
}

/** "Mac" on a Mac; "computer" elsewhere. */
export function computer(): string {
  return window.botto.os === "darwin" ? "Mac" : "computer";
}

/** One group of settings: a heading over a card of rows. */
export function SettingsGroup(props: { readonly id: string; readonly title: string; readonly children: ReactNode }): ReactNode {
  return (
    <section className="settings__group" aria-labelledby={props.id}>
      <h2 id={props.id} className="settings__group-title">
        {props.title}
      </h2>
      <div className="settings__card">{props.children}</div>
    </section>
  );
}

/** One setting: what it is, its value or explanation, and its actions. */
export function SettingRow(props: {
  readonly label: string;
  readonly children?: ReactNode;
  /** Buttons at the row's end. */
  readonly actions?: ReactNode;
  /** A line under the row, such as the outcome of its action. */
  readonly footer?: ReactNode;
}): ReactNode {
  return (
    <div className="settings__row">
      <div className="settings__label">{props.label}</div>
      <div className="settings__value">{props.children}</div>
      {props.actions && <div className="settings__actions">{props.actions}</div>}
      {props.footer && <div className="settings__footer">{props.footer}</div>}
    </div>
  );
}

/** A failure's words, for a message beside the control that failed. */
export function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong. Try again.";
}

/**
 * A busy button is disabled, which drops keyboard focus to the page. When a
 * control that held focus as it went busy is ready again, focus goes back to
 * it, or to `fallback` when it has gone or stays disabled (Remove hides
 * itself, and Save waits for the next change).
 */
export function useHeldFocus(
  busy: boolean,
  control: RefObject<HTMLElement | null>,
  fallback?: RefObject<HTMLElement | null>,
): void {
  const held = useRef(false);
  // Layout effects run before the browser moves focus off a disabled control.
  useLayoutEffect(() => {
    if (busy) {
      held.current = document.activeElement === control.current;
      return;
    }
    if (!held.current) return;
    held.current = false;
    const active = document.activeElement;
    // The person has moved on. (A control still disabled may hold focus until the browser drops it.)
    if (active && active !== document.body && active !== control.current) return;
    const ready = control.current && !control.current.matches(":disabled") ? control.current : undefined;
    (ready ?? fallback?.current)?.focus();
  }, [busy]);
}
