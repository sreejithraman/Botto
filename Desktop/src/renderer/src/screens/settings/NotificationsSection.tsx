/** Phone notifications: whether the bridge runs, and a code for the network a phone is on. */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { NotificationBridgeStatus, NotificationRoute } from "../../../../contract/model.ts";
import { Button, Dot } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { computer, messageOf, SettingRow, SettingsGroup, useHeldFocus } from "./SettingsScreen.tsx";

const routeNames: Record<NotificationRoute, string> = { lan: "Local network", tailscale: "Tailscale" };

export function NotificationsSection(): ReactNode {
  const { service, snapshot, botName } = useShell();
  const [status, setStatus] = useState<NotificationBridgeStatus>();
  const [looking, setLooking] = useState(false);
  const attempt = useRef(0);
  const lookButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(looking, lookButton);

  // Routes first, as BottoMac's Settings looked for them, so the codes name current addresses.
  const look = useCallback((refresh = true) => {
    const mine = ++attempt.current;
    setLooking(true);
    (refresh ? service.refreshEngineRoutes().catch(() => {}) : Promise.resolve())
      .then(() => service.notificationBridgeStatus())
      .then(
        (read) => mine === attempt.current && setStatus(read),
        () => mine === attempt.current && setStatus({ state: "setupFailed" }),
      )
      .finally(() => mine === attempt.current && setLooking(false));
  }, [service]);

  const connection = snapshot.connection.state;
  useEffect(() => {
    look();
    return () => {
      attempt.current += 1;
    };
  }, [look, connection]);
  // A route found later, such as Tailscale answering after the engine starts, gets its code too.
  const { lan, tailscale } = snapshot.engine.routes;
  const seenRoutes = useRef(`${lan} ${tailscale}`);
  useEffect(() => {
    const now = `${lan} ${tailscale}`;
    if (now === seenRoutes.current) return;
    seenRoutes.current = now;
    look(false);
  }, [look, lan, tailscale]);

  return (
    <SettingsGroup id="settings-notifications" title="Phone notifications">
      <SettingRow
        label="Status"
        actions={
          status?.state === "ready" &&
          status.routes.length === 0 && (
            <Button size="small" variant="soft" busy={looking} onClick={() => look()} ref={lookButton}>
              Look Again
            </Button>
          )
        }
      >
        <StatusWords status={status} botName={botName} />
      </SettingRow>
      {status?.state === "ready" &&
        status.routes.map((route) => (
          <RouteCode key={route} route={route} origin={snapshot.engine.routes[route]} />
        ))}
    </SettingsGroup>
  );
}

function StatusWords(props: { readonly status: NotificationBridgeStatus | undefined; readonly botName: string }): ReactNode {
  const { status, botName } = props;
  const here = `this ${computer()}`;
  const shown = (word: string, detail: string, running = false) => (
    <>
      <span className="settings__status">
        <Dot tone={running ? "running" : "quiet"} />
        <b>{word}</b>
      </span>
      <p className="settings__detail">{detail}</p>
    </>
  );
  switch (status?.state) {
    case undefined:
      return <p className="settings__detail">Looking…</p>;
    case "notConfigured":
      return shown("Off", "Set up a Botto push relay to get notifications on your phone.");
    case "setupFailed":
      return shown("Couldn’t start", "Check the push relay’s configuration, then restart Botto.");
    case "portUnavailable":
      return shown("Couldn’t start", "Botto couldn’t open notification port 3775. Free the port, then restart Botto.");
    case "waitingForConnection":
      return shown("Waiting", `Notifications start once ${botName} is connected.`);
    case "ready":
      return status.routes.length > 0
        ? shown("Ready", "Copy a code for the network your phone is on, then paste it in Notifications in Botto on your phone.", true)
        : shown("No network", `${capital(here)} isn’t on a network your phone can reach. Join Wi‑Fi or turn on Tailscale, then look again.`);
  }
}

function RouteCode(props: { readonly route: NotificationRoute; readonly origin: string | undefined }): ReactNode {
  const { service } = useShell();
  const { route, origin } = props;
  const [copying, setCopying] = useState(false);
  const copyButton = useRef<HTMLButtonElement>(null);
  useHeldFocus(copying, copyButton);
  const [outcome, setOutcome] = useState<{ readonly copied: boolean; readonly message: string }>();
  const copy = () => {
    setCopying(true);
    setOutcome(undefined);
    service
      .createNotificationPairingCode(route)
      .then((code) => navigator.clipboard.writeText(code))
      .then(
        () => setOutcome({ copied: true, message: "Code copied. Paste it in Notifications in Botto on your phone within five minutes." }),
        (error: unknown) => setOutcome({ copied: false, message: messageOf(error) }),
      )
      .finally(() => setCopying(false));
  };
  return (
    <SettingRow
      label={routeNames[route]}
      actions={
        <Button size="small" variant="soft" busy={copying} onClick={copy} aria-label={`Copy ${routeNames[route]} code`} ref={copyButton}>
          Copy Code
        </Button>
      }
      footer={
        <p className={outcome?.copied === false ? "settings__problem" : "settings__note"} role={outcome?.copied === false ? "alert" : "status"}>
          {outcome?.message}
        </p>
      }
    >
      {origin ? <code className="settings__path">{address(origin)}</code> : <p className="settings__detail">This network</p>}
    </SettingRow>
  );
}

/** An origin as a person reads it: the host and port, without the scheme. */
function address(origin: string): string {
  return origin.replace(/^https?:\/\//u, "");
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
