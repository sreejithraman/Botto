/**
 * Settings: how Botto runs on this computer. The engine and the t3 it runs,
 * updates, phone notifications, how a phone reaches this computer, and about.
 * It stands alone, so it opens even while the engine can't start: the fix for
 * an engine that won't start (its executable) lives here.
 */
import type { ReactNode } from "react";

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
