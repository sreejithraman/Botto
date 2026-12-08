/**
 * An approval or question the bot is waiting on, answered right on the card,
 * on Home and in the Space. Peach, so it is the warmest thing on the screen.
 *
 * A choice that allows future actions, such as "Always allow", asks first, as
 * BottoMac and the iPhone do. It sends only if the person confirms while the
 * card still shows the same request and answers through the same access.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { PendingRequest, RequestChoice, RequestResponse } from "@botto/core/contract";
import { allowsFutureActions, hasSameWireRevision, offersTextAnswer } from "@botto/core/domain";
import { Button, IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { RequestQuestions } from "./RequestQuestions.tsx";
import { Dialog } from "./Sheet.tsx";

export const requestAnswerControlSelector = ".b-needs__answers :is(button, input, textarea):enabled";

export interface NeedsYouCardProps {
  readonly request: PendingRequest;
  /** Where it was asked, such as the Space's name, for a card shown outside that Space; in the kicker. */
  readonly where?: string;
  /** Who asked, such as a workflow routine, for a card in its own Space; in the kicker. */
  readonly from?: string;
  /** When it was asked, in short words, such as "10m". */
  readonly when?: string;
  /**
   * Sends the answer. While it runs the card refuses a second answer; when it
   * rejects, the card keeps any typed answer and says what went wrong. It is
   * never retried on its own.
   */
  readonly onRespond: (response: RequestResponse) => Promise<void>;
  /**
   * Why this request can't be answered here, such as an ID that shows more than
   * once (ADR 0015). The card shows the request with its answers withdrawn.
   */
  readonly withdrawn?: string;
  /**
   * Why it can't be answered just now, such as a lost connection. The answers
   * stay in view but can't be sent; a written answer can still be typed.
   */
  readonly paused?: string;
  /**
   * The live access an answer goes through, such as the Space and its
   * selection (ADR 0003). A confirmed "always" choice isn't sent once it
   * changes.
   */
  readonly access?: string;
  /** Opens the Space it was asked in, for requests the card can't answer. */
  readonly onOpen?: () => void;
  readonly headingLevel?: 2 | 3;
  readonly className?: string;
}

/** An "always" choice the person pressed, and what the card showed when they did. */
interface Confirming {
  readonly choice: RequestChoice;
  readonly request: PendingRequest;
  readonly access: string | undefined;
  /** The choice's button, which gets focus back. */
  readonly opener: HTMLElement | null;
  /** Set once it no longer holds; it stays lapsed even if the request goes back to the words the person read. */
  readonly lapsed?: "request" | "access";
}

export function NeedsYouCard(props: NeedsYouCardProps): ReactNode {
  const { request, where, from, when, onRespond, withdrawn, paused, access, onOpen, headingLevel = 3, className } = props;
  const titleId = useId();
  const [pending, setPending] = useState<string>();
  // After an answer goes through, the card stays closed until the request leaves.
  const [answered, setAnswered] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [answer, setAnswer] = useState("");
  const [confirming, setConfirming] = useState<Confirming>();
  // Why a confirmation no longer holds: the request isn't the one the person read,
  // or the answer would go through other access than when they pressed it.
  const lapsedNow: "request" | "access" | undefined = !confirming
    ? undefined
    : !hasSameWireRevision(confirming.request, request) || withdrawn !== undefined
      ? "request"
      : confirming.access !== access || paused !== undefined
        ? "access"
        : undefined;
  if (confirming && lapsedNow && !confirming.lapsed) setConfirming({ ...confirming, lapsed: lapsedNow });
  const lapsed = confirming?.lapsed ?? lapsedNow;
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The confirm button leaves with the warning; keep focus in the dialog.
    if (lapsed) dismiss.current?.focus();
  }, [lapsed]);
  // The answer buttons turn off once it's sent, so keyboard focus moves to the confirmation.
  const sent = useRef<HTMLParagraphElement>(null);
  const card = useRef<HTMLElement>(null);
  // What had focus in the card when the answer started: the button pressed or the field.
  const pressed = useRef<HTMLElement | null>(null);
  const focusIsFree = () => {
    const active = document.activeElement;
    return active === null || active === document.body || (card.current?.contains(active) ?? false);
  };
  useEffect(() => {
    if (answered && pressed.current && focusIsFree()) sent.current?.focus();
  }, [answered]);
  useEffect(() => {
    // A failed answer gives focus back to what was pressed, once it's enabled again.
    if (failure && !pending && pressed.current && focusIsFree()) pressed.current.focus();
  }, [failure, pending]);
  const Heading = headingLevel === 2 ? "h2" : "h3";

  /** True when the answer went through. */
  const respond = async (key: string, response: RequestResponse, from?: HTMLElement | null): Promise<boolean> => {
    if (pending || answered || paused) return false;
    const active = from === undefined ? document.activeElement : from;
    pressed.current = active instanceof HTMLElement && card.current?.contains(active) ? active : null;
    setPending(key);
    setFailure(undefined);
    try {
      await onRespond(response);
      setAnswered(true);
      return true;
    } catch (error) {
      const code = (error as { code?: string }).code;
      setFailure(
        code === "conflict"
          ? "This request changed before your answer was sent. Read it again before you answer."
          : code === "uncertain"
          ? where
            ? "Your answer may not have arrived. Open the Space to check before answering again."
            : "Your answer may not have arrived. Check the conversation before answering again."
          : "That answer didn’t go through. Try again.",
      );
      return false;
    } finally {
      setPending(undefined);
    }
  };

  const choose = (choice: RequestChoice, button: HTMLElement) => {
    if (pending || answered || paused) return;
    if (allowsFutureActions(choice)) setConfirming({ choice, request, access, opener: button });
    else void respond(choice.id, { kind: "choice", choiceId: choice.id });
  };

  const confirm = () => {
    if (!confirming || lapsed) return;
    setConfirming(undefined);
    void respond(confirming.choice.id, { kind: "choice", choiceId: confirming.choice.id }, confirming.opener);
  };

  return (
    <article ref={card} className={cx("b-needs", className)} aria-labelledby={titleId}>
      <p className="b-needs__kicker">
        <span className="b-needs__cue" aria-hidden="true">
          ?
        </span>
        <span>Needs you</span>
        {(from || where || when) && <span className="b-needs__where">{[from, where, when].filter(Boolean).join(" · ")}</span>}
      </p>
      <Heading id={titleId} className="b-needs__title">
        {request.title}
      </Heading>
      {request.detail &&
        (request.kind === "approval" ? (
          <code className="b-needs__command">{request.detail}</code>
        ) : (
          <p className="b-needs__detail">{request.detail}</p>
        ))}
      {withdrawn ? (
        <p className="b-needs__detail b-needs__withdrawn">{withdrawn}</p>
      ) : request.kind === "unsupported" ? (
        onOpen ? (
          <div className="b-needs__answers">
            <Button variant="answer" trailingIcon="arrowUpRight" onClick={onOpen}>
              Answer in the Space
            </Button>
          </div>
        ) : (
          <p className="b-needs__detail">Botto can’t answer this kind of request here yet.</p>
        )
      ) : request.questions !== undefined ? (
        <RequestQuestions request={request} questions={request.questions} pending={pending !== undefined}
          paused={paused !== undefined} answered={answered} onRespond={(response) => void respond("answers", response)} />
      ) : (
        <div className="b-needs__answers" role="group" aria-label="Answers">
          {request.choices.map((choice) => (
            <Button
              key={choice.id}
              variant="answer"
              trailingIcon="arrowUpRight"
              busy={pending === choice.id}
              disabled={pending !== undefined || answered || Boolean(paused)}
              onClick={(event) => choose(choice, event.currentTarget)}
            >
              {choice.label}
            </Button>
          ))}
          {offersTextAnswer(request) && (
            <form
              className="b-needs__write"
              onSubmit={(event) => {
                event.preventDefault();
                const text = answer.trim();
                if (text) void respond("text", { kind: "text", text }).then((sent) => sent && setAnswer(""));
              }}
            >
              <input
                className="b-needs__input"
                aria-label={`Your answer to: ${request.title}`}
                placeholder="Write your answer"
                value={answer}
                disabled={pending !== undefined || answered}
                onChange={(event) => setAnswer(event.target.value)}
              />
              <IconButton
                type="submit"
                icon="arrowUp"
                label="Send answer"
                variant="action"
                busy={pending === "text"}
                disabled={!answer.trim() || pending !== undefined || answered || Boolean(paused)}
              />
            </form>
          )}
        </div>
      )}
      {paused && !answered && !withdrawn && request.kind !== "unsupported" && <p className="b-needs__detail b-needs__paused">{paused}</p>}
      {answered && (
        <p ref={sent} className="b-needs__sent" role="status" tabIndex={-1}>
          Answer sent.
        </p>
      )}
      {failure && (
        <p className="b-needs__failure" role="alert">
          {failure}
        </p>
      )}
      <Dialog
        open={confirming !== undefined}
        onClose={() => setConfirming(undefined)}
        title={lapsed === "request" ? "This request changed" : lapsed === "access" ? "The connection changed" : "Allow future actions?"}
        actions={
          <>
            {/* Cancel comes first, so it has focus when the dialog opens. */}
            <Button ref={dismiss} variant="soft" onClick={() => setConfirming(undefined)}>
              {lapsed ? "Close" : "Cancel"}
            </Button>
            {!lapsed && confirming && (
              <Button variant="primary" onClick={confirm}>
                {confirming.choice.label}
              </Button>
            )}
          </>
        }
      >
        {lapsed ? (
          <p role="alert">
            {lapsed === "request"
              ? "Nothing was sent. Read the request again before you answer it."
              : "Nothing was sent. Choose again once this Space is connected."}
          </p>
        ) : (
          <p>
            This choice can let your bot run matching actions again without asking you. Only continue if you trust the scope described in
            this request.
          </p>
        )}
      </Dialog>
    </article>
  );
}
