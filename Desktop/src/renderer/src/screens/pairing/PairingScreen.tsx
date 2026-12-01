/**
 * Pairing a phone: one QR code that carries every route this computer has
 * (local network, Tailscale, an HTTPS tunnel), each route named with whether
 * it's in the code and, when it isn't, its one fix. The code works once and
 * expires; when a phone uses it the bot says so, and another phone can pair.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { PairingRoute, PairingRouteKind, PhonePairing } from "../../../../contract/model.ts";
import { BottoServiceError } from "../../../../contract/service.ts";
import { BotFace, Button, LinkButton, LoadingState, TextField, useToast } from "../../../../ui/components/index.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { home, type Place, type ScreenRoute, useShell } from "../../../../ui/shell/index.ts";
import { QRCode } from "./QRCode.tsx";
import "./pairing.css";

export const pairPlace: Place = { route: "pair", params: {} };

export const pairingRoute: ScreenRoute = {
  id: "pair",
  path: "/pair",
  kind: "page",
  title: () => "Pair a phone",
  render: () => <PairingScreen />,
};

type Stage =
  | { readonly kind: "making"; readonly last?: PhonePairing }
  | { readonly kind: "ready"; readonly pairing: PhonePairing }
  | {
      readonly kind: "failed";
      readonly message: string;
      readonly unavailable: boolean;
      /** Ask again once the engine runs. An automatic ask that fails while it runs isn't repeated. */
      readonly retryWhenRunning: boolean;
      readonly last?: PhonePairing;
    }
  | { readonly kind: "paired" };

const pairingRequests = new Set<() => void>();

/**
 * A menu's Pair a Phone…: true when this screen is showing and took it,
 * making a fresh code if it has no working one. False when the window
 * should open the screen instead.
 */
export function requestPairing(): boolean {
  pairingRequests.forEach((request) => request());
  return pairingRequests.size > 0;
}

/** "Mac" on a Mac; "computer" elsewhere. */
const computer = () => (window.botto.os === "darwin" ? "Mac" : "computer");

function PairingScreen(): ReactNode {
  const { service, botName, look, snapshot, go } = useShell();
  const [stage, setStage] = useState<Stage>({ kind: "making" });
  const minted = useRef(new Set<string>());
  const engineRunningNow = useRef(false);
  engineRunningNow.current = snapshot.engine.state === "running";
  const attempt = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Where keyboard focus goes once the code is made, for a control that was busy or went away. */
  const focusAfter = useRef<string | undefined>(undefined);

  const make = useCallback(
    (last?: PhonePairing, automatic = false) => {
      const mine = ++attempt.current;
      setStage(last ? { kind: "making", last } : { kind: "making" });
      service.pairPhone().then(
        (pairing) => {
          if (mine !== attempt.current) return;
          if (pairing.link) minted.current.add(pairing.link.id);
          setStage({ kind: "ready", pairing });
        },
        (error: unknown) => {
          if (mine !== attempt.current) return;
          const unavailable = BottoServiceError.is(error, "unavailable");
          setStage({
            kind: "failed",
            message: error instanceof Error ? error.message : String(error),
            unavailable,
            retryWhenRunning: unavailable && !(automatic && engineRunningNow.current),
            ...(last ? { last } : {}),
          });
        },
      );
    },
    [service],
  );

  useEffect(() => {
    make();
    return () => {
      attempt.current += 1;
    };
  }, [make]);

  // Pair a Phone… from a menu while this screen shows: a fresh code when there's no working one to
  // scan (a phone just paired, the code expired, or asking failed), as the screen's own buttons give.
  const needsFresh = useRef(false);
  // What the screen's own Fresh link and Try again pass on, so the tunnel's draft and routes stay.
  const lastPairing = useRef<PhonePairing>(undefined);
  useEffect(() => {
    const again = () => {
      if (!needsFresh.current) return;
      focusAfter.current = "#pairing-title";
      make(lastPairing.current);
    };
    pairingRequests.add(again);
    return () => void pairingRequests.delete(again);
  }, [make]);

  // A phone used a code from this screen.
  useEffect(
    () =>
      service.subscribe((event) => {
        if (event.type !== "phonePaired" || !minted.current.has(event.linkId)) return;
        attempt.current += 1;
        setStage({ kind: "paired" });
      }),
    [service],
  );

  // An engine that wasn't running when the code was asked for: ask again once it runs.
  const engineRunning = snapshot.engine.state === "running";
  const wasRunning = useRef(engineRunning);
  useEffect(() => {
    const started = engineRunning && !wasRunning.current;
    wasRunning.current = engineRunning;
    if (engineRunning && stage.kind === "failed" && stage.unavailable && (started || stage.retryWhenRunning)) make(stage.last, true);
  }, [engineRunning, stage, make]);

  const link = stage.kind === "ready" ? stage.pairing.link : undefined;
  const left = useSecondsLeft(link?.expiresAt);
  const working = link !== undefined && left !== 0;
  needsFresh.current = stage.kind === "paired" || stage.kind === "failed" || (stage.kind === "ready" && !working);
  lastPairing.current = stage.kind === "ready" ? stage.pairing : stage.kind === "paired" ? undefined : stage.last;
  const paired = stage.kind === "paired";
  useEffect(() => {
    if (paired) heading.current?.focus();
  }, [paired]);
  useEffect(() => {
    if (stage.kind === "making" || stage.kind === "paired" || !focusAfter.current) return;
    root.current?.querySelector<HTMLElement>(focusAfter.current)?.focus();
    focusAfter.current = undefined;
  }, [stage]);

  if (stage.kind === "paired") {
    return (
      <div className="pairing">
        <section className="pairing__card pairing__card--done" aria-labelledby="pairing-done">
          <BotFace look={look} size={120} activity="succeeded" />
          <h1 id="pairing-done" className="pairing__title" ref={heading} tabIndex={-1}>
            {botName} is on your phone now
          </h1>
          <p className="pairing__lede">
            Every Space is there too. Close Botto on your phone any time; {botName} keeps working on this {computer()}.
          </p>
          <div className="pairing__done-actions">
            <Button
              onClick={() => {
                focusAfter.current = "#pairing-title";
                make();
              }}
            >
              Pair another phone
            </Button>
            <Button variant="primary" onClick={() => go(home)}>
              Done
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const pairing = stage.kind === "ready" ? stage.pairing : stage.last;
  return (
    <div className="pairing" ref={root}>
      <section className="pairing__card" aria-labelledby="pairing-title">
        <CodePanel
          stage={stage}
          left={left}
          onFresh={() => {
            focusAfter.current = ".pairing__fresh";
            make(pairing);
          }}
        />
        <div className="pairing__info">
          <h1 id="pairing-title" className="pairing__title" tabIndex={-1}>
            Take {botName} with you
          </h1>
          <p className="pairing__lede">
            Open Botto on your phone and scan this code. Your phone talks straight to this {computer()}; nothing goes
            through a cloud.
          </p>
          <h2 className="pairing__heading">How your phone finds {botName}</h2>
          {pairing ? (
            <Routes pairing={pairing} showingCode={working} botName={botName} onTunnelSaved={() => make(pairing)} />
          ) : (
            <p className="pairing__quiet">Looking for this {computer()}’s addresses…</p>
          )}
          {working && pairing && <TypeInstead pairing={pairing} />}
        </div>
      </section>
    </div>
  );
}

/** The code, with how long it works and the actions on it. */
function CodePanel(props: {
  readonly stage: Exclude<Stage, { kind: "paired" }>;
  /** Seconds the code still works. */
  readonly left: number | undefined;
  readonly onFresh: () => void;
}): ReactNode {
  const { stage, left, onFresh } = props;
  const toast = useToast();
  const link = stage.kind === "ready" ? stage.pairing.link : undefined;
  const expired = link !== undefined && left === 0;
  const making = stage.kind === "making";

  let card: ReactNode;
  let note: ReactNode;
  if (making) {
    card = <LoadingState label="Making a code…" />;
    note = <>Works once, for five minutes</>;
  } else if (stage.kind === "failed") {
    card = (
      <div className="pairing__qr-empty" role="alert">
        <Icon name="alert" size={22} />
        <p>{stage.message}</p>
      </div>
    );
    note = stage.unavailable ? <>A code comes as soon as it’s running</> : <>Nothing was paired</>;
  } else if (!link) {
    card = (
      <div className="pairing__qr-empty">
        <Icon name="phone" size={22} />
        <p>No way in yet</p>
      </div>
    );
    note = <>Fix a route, then look again</>;
  } else if (expired) {
    card = (
      <div className="pairing__qr-expired">
        <p>This code expired.</p>
      </div>
    );
    note = <>Expired</>;
  } else {
    card = <QRCode value={link.url} size={188} label="Phone pairing code" />;
    note = (
      <>
        Expires in <b>{clock(left ?? 0)}</b> · works once
      </>
    );
  }

  const freshIsMain = expired || stage.kind === "failed" || (stage.kind === "ready" && !link);
  return (
    <div className="pairing__code">
      <div className="pairing__qr-card">{card}</div>
      <p className="pairing__countdown" role={link && !expired ? "timer" : undefined} aria-live="off">
        {note}
      </p>
      <div className="pairing__code-actions">
        <Button
          size="small"
          variant={freshIsMain ? "primary" : "soft"}
          className={freshIsMain ? "pairing__fresh" : "pairing__fresh pairing__on-peach"}
          busy={making}
          onClick={onFresh}
        >
          {stage.kind === "ready" && !link ? "Look again" : stage.kind === "failed" ? "Try again" : "Fresh link"}
        </Button>
        {link && !expired && (
          <Button
            size="small"
            variant="soft"
            className="pairing__on-peach"
            onClick={() => {
              void navigator.clipboard.writeText(link.url).then(
                () => toast.show("Link copied"),
                () => toast.show("Couldn’t copy the link"),
              );
            }}
          >
            Copy link
          </Button>
        )}
      </div>
    </div>
  );
}

const routeNames: Record<PairingRouteKind, string> = {
  lan: "Local network",
  tailscale: "Tailscale",
  tunnel: "HTTPS tunnel",
};

function Routes(props: {
  readonly pairing: PhonePairing;
  readonly showingCode: boolean;
  readonly botName: string;
  readonly onTunnelSaved: () => void;
}): ReactNode {
  const { pairing, showingCode, botName, onTunnelSaved } = props;
  const [editing, setEditing] = useState(false);
  const tunnelButton = useRef<HTMLButtonElement>(null);
  const closedEditor = useRef(false);
  useEffect(() => {
    if (editing || !closedEditor.current) return;
    closedEditor.current = false;
    tunnelButton.current?.focus();
  }, [editing]);
  const plainHTTP = showingCode && pairing.routes.some((route) => route.origin?.startsWith("http:"));
  return (
    <>
      <ul className="pairing__routes" aria-label="Routes">
        {pairing.routes.map((route) => (
          <li key={route.kind} className="pairing__route">
            <span className={`pairing__mark${route.origin ? " is-ok" : ""}`} aria-hidden="true">
              {route.origin ? <Icon name="check" size={13} /> : <Icon name="close" size={11} />}
            </span>
            <span className="pairing__route-text">
              <b>{routeNames[route.kind]}</b>
              <span>{route.origin ? (showingCode ? "In the code" : "Found") : problem(route, botName)}</span>
              {route.origin && <code className="pairing__address">{address(route.origin)}</code>}
            </span>
            {route.kind === "tunnel" && !editing && (
              <Button size="small" variant="soft" ref={tunnelButton} onClick={() => setEditing(true)}>
                {route.origin ? "Change" : route.problem === "unusable" ? "Change tunnel" : "Add tunnel"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <TunnelEditor
          saved={pairing.tunnel}
          onDone={(changed) => {
            closedEditor.current = true;
            setEditing(false);
            if (changed) onTunnelSaved();
          }}
        />
      )}
      {plainHTTP && (
        <p className="pairing__hint">
          Local network and Tailscale don’t use HTTPS, so your phone asks first. Turn on <b>Allow an HTTP connection</b>{" "}
          there to use them.
        </p>
      )}
    </>
  );
}

/** Why a route isn't in the code, and its one fix. */
function problem(route: PairingRoute, botName: string): string {
  const here = `this ${computer()}`;
  switch (route.kind) {
    case "lan":
      return route.problem === "unusable"
        ? `${capital(here)}’s address isn’t on a home or office network. Join your Wi‑Fi, then look again.`
        : `${capital(here)} isn’t on a network. Join Wi‑Fi, then look again.`;
    case "tailscale":
      return route.problem === "unusable"
        ? `Its address isn’t one a phone accepts. Restart Tailscale, then look again.`
        : `Not on. Turn on Tailscale on ${here} to reach ${botName} away from home.`;
    case "tunnel":
      return route.problem === "unusable"
        ? "The saved tunnel isn’t an HTTPS address. Change it to use it."
        : `Not set up. A tunnel reaches ${botName} from anywhere.`;
  }
}

function TunnelEditor(props: { readonly saved: string; readonly onDone: (changed: boolean) => void }): ReactNode {
  const { service } = useShell();
  const [value, setValue] = useState(props.saved);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const save = (origin: string) => {
    setSaving(true);
    setError(undefined);
    service
      .setPairingTunnel(origin)
      .then(
        () => props.onDone(true),
        (failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setSaving(false));
  };
  return (
    <form
      className="pairing__tunnel"
      onSubmit={(event) => {
        event.preventDefault();
        save(value);
      }}
    >
      <TextField
        label="Tunnel address"
        placeholder="https://botto.example.com"
        value={value}
        autoFocus
        spellCheck={false}
        autoCapitalize="off"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            props.onDone(false);
          }
        }}
        hint="The HTTPS address your tunnel gives this computer. Your phone tries it first."
        {...(error ? { error } : {})}
      />
      <div className="pairing__tunnel-actions">
        {props.saved && (
          <LinkButton type="button" onClick={() => save("")} disabled={saving}>
            Remove tunnel
          </LinkButton>
        )}
        <span className="pairing__grow" />
        <Button size="small" variant="ghost" type="button" onClick={() => props.onDone(false)}>
          Cancel
        </Button>
        <Button size="small" variant="soft" type="submit" busy={saving}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** For a phone that can't scan: an address and the code, typed on the phone. */
function TypeInstead(props: { readonly pairing: PhonePairing }): ReactNode {
  const { pairing } = props;
  const link = pairing.link;
  if (!link) return null;
  return (
    <details className="pairing__type">
      <summary>Can’t scan? Type it instead</summary>
      <p>
        In Botto on your phone, choose <b>Type it instead</b>, then enter one of these addresses and the pairing code.
      </p>
      <dl className="pairing__typed">
        {pairing.routes.flatMap((route) =>
          route.origin
            ? [
                <div key={route.kind}>
                  <dt>{routeNames[route.kind]}</dt>
                  <dd>
                    <code>{route.origin}</code>
                  </dd>
                </div>,
              ]
            : [],
        )}
        <div>
          <dt>Pairing code</dt>
          <dd>
            <code className="pairing__code-text">{link.code}</code>
          </dd>
        </div>
      </dl>
    </details>
  );
}

/** Seconds until `expiresAt`, ticking each second; undefined without one. */
function useSecondsLeft(expiresAt: string | undefined): number | undefined {
  const deadline = expiresAt === undefined ? undefined : Date.parse(expiresAt);
  // Read on every render, so a new code never shows the last one's time; the tick only re-renders.
  const left = deadline === undefined ? undefined : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const [, tick] = useState(0);
  useEffect(() => {
    if (deadline === undefined || left === 0) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [deadline, left === 0]);
  return left;
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** An origin as a person reads it: the host and port, without the scheme. */
function address(origin: string): string {
  return origin.replace(/^https?:\/\//u, "");
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
