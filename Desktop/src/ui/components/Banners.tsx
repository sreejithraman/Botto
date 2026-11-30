/**
 * The problems every screen shares, each spoken by the bot with one fix:
 * the engine can't start, the connection dropped, and a send that may not
 * have arrived. They follow App/Views/AGENTS.md: content stays usable, drafts
 * are kept, and nothing is retried or replayed without the person's say.
 */
import { type ReactNode, useId, useState } from "react";

import type { BotLook } from "../avatar/index.ts";
import { BotSays } from "./BotSays.tsx";
import { Button } from "./Button.tsx";

export interface EngineProblemProps {
  readonly look: BotLook;
  readonly botName: string;
  /** Why it stopped, in plain words, from the engine. */
  readonly reason?: string | undefined;
  /** Defaults to "{name} couldn’t start". */
  readonly title?: string | undefined;
  readonly retryLabel?: string | undefined;
  readonly retrying?: boolean;
  readonly onRetry: () => void;
  /** The server log, loaded when the person asks for details. */
  readonly loadDetails?: () => Promise<readonly string[]>;
}

/** The engine is down: the whole window is this message until it starts. */
export function EngineProblem(props: EngineProblemProps): ReactNode {
  const { look, botName, reason, title, retryLabel, retrying = false, onRetry, loadDetails } = props;
  const [details, setDetails] = useState<readonly string[] | "loading" | "failed">();
  const logId = useId();
  const showDetails = async () => {
    if (!loadDetails) return;
    if (details && details !== "failed") return setDetails(undefined);
    setDetails("loading");
    setDetails(await loadDetails().catch(() => "failed" as const));
  };
  return (
    <BotSays
      look={look}
      activity="failed"
      size="large"
      role="alert"
      title={title ?? `${botName} couldn’t start`}
      actions={
        <>
          <Button variant="primary" size="large" busy={retrying} onClick={onRetry}>
            {retryLabel ?? "Try again"}
          </Button>
          {loadDetails && (
            <Button
              variant="ghost"
              size="large"
              aria-expanded={Array.isArray(details)}
              aria-controls={logId}
              onClick={() => void showDetails()}
            >
              {Array.isArray(details) ? "Hide details" : "Show details"}
            </Button>
          )}
        </>
      }
      footer={
        details && (
          <pre id={logId} className="b-log" aria-label="Server log">
            {details === "loading"
              ? "Loading the server log…"
              : details === "failed"
                ? "The server log couldn’t be read."
                : details.join("\n") || "The server log is empty."}
          </pre>
        )
      }
    >
      <p>{reason ?? "Something stopped it before it was ready."}</p>
    </BotSays>
  );
}

export interface ConnectionBannerProps {
  readonly look: BotLook;
  readonly botName: string;
  /** `stopped`: the engine isn't running, and the fix starts it. */
  readonly state: "disconnected" | "connecting" | "stopped";
  /** Why the last attempt failed, in plain words. */
  readonly problem?: string | undefined;
  /** Reconnects, or starts the engine when it's stopped. */
  readonly onReconnect: () => void;
}

/** The connection dropped. Floats over content, which stays readable; the draft is kept. */
export function ConnectionBanner(props: ConnectionBannerProps): ReactNode {
  const { look, botName, state, problem, onReconnect } = props;
  const title =
    state === "connecting"
      ? `Reconnecting to ${botName}…`
      : state === "stopped"
        ? `${botName} isn’t running. Your draft is safe.`
        : `Lost connection to ${botName}. Your draft is safe.`;
  return (
    <BotSays
      look={look}
      activity="offline"
      size="small"
      role="status"
      className="b-connection"
      title={title}
      actions={
        <Button variant="primary" size="small" busy={state === "connecting"} onClick={onReconnect}>
          {state === "stopped" ? "Start" : "Reconnect"}
        </Button>
      }
      footer={problem && <p className="b-connection__problem">{problem}</p>}
    />
  );
}

export interface UncertainSendNoticeProps {
  readonly look: BotLook;
  readonly botName: string;
  /** Opens the Space's latest state, so the person can see whether it arrived. */
  readonly onCheck: () => void;
  /** Sends the kept draft again, deliberately. Never called automatically. */
  readonly onSendAgain: () => void;
  readonly checking?: boolean;
}

/** A send whose acknowledgment was lost (ADR 0005): it may have arrived. The person decides. */
export function UncertainSendNotice(props: UncertainSendNoticeProps): ReactNode {
  return (
    <BotSays
      look={props.look}
      activity="needsYou"
      size="inline"
      role="status"
      title={`${props.botName} may not have received this. Check before sending again.`}
      actions={
        <>
          <Button variant="primary" size="small" busy={props.checking ?? false} onClick={props.onCheck}>
            Check
          </Button>
          <Button variant="soft" size="small" onClick={props.onSendAgain}>
            Send again
          </Button>
        </>
      }
    />
  );
}
