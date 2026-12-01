/**
 * Home's "Needs you": every approval and question the bot is waiting on,
 * across Spaces, answered right here. A request in a Space that isn't open
 * shows what the Space list knows; "Answer here" opens that Space in place
 * (ADR 0003) and the card grows its choices, so nobody approves something
 * they haven't read.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { Space } from "../../../../contract/model.ts";
import { Button, NeedsYouCard, Section, useToast } from "../../../../ui/components/index.ts";
import { displayTitle } from "../../../../core/shelf.ts";
import { spacePlace, useShell } from "../../../../ui/shell/index.ts";
import { repeatedIds } from "../space/sending.ts";
import { type NeedsYouItem, shortTime } from "../spaces/order.ts";

export function NeedsYou(props: { readonly items: readonly NeedsYouItem[]; readonly now: Date }): ReactNode {
  const { items, now } = props;
  const { service, go, botName, snapshot } = useShell();
  const toast = useToast();
  // As in the Space (ADR 0015): the same ID twice can't say which one an answer is for.
  const repeated = repeatedIds(snapshot.conversation?.pendingRequests ?? []);
  const keys = itemKeys(items);
  // A request opened with "Answer here": its first answer takes focus once its choices arrive.
  const [focusing, setFocusing] = useState<string>();
  // The latest "Answer here": opening another Space instead supersedes it, and its failure says nothing.
  const answerAttempt = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const quiet = useRef<HTMLParagraphElement>(null);
  // A card being answered: once it leaves, focus moves to the card that took its place,
  // unless something else has taken focus meanwhile.
  const answering = useRef<{ readonly key: string; readonly index: number } | undefined>(undefined);
  useEffect(() => {
    const card = answering.current;
    if (!card || itemKeys(items).includes(card.key)) return;
    answering.current = undefined;
    if (!focusIsFree()) return;
    const cards = list.current?.querySelectorAll<HTMLElement>(":scope > div") ?? [];
    const next = cards[Math.min(card.index, cards.length - 1)];
    // A card that can't be answered here, such as a withdrawn one, takes focus itself.
    (next?.querySelector<HTMLElement>("button:not([disabled]), input") ?? focusable(next?.querySelector("article")) ?? quiet.current)?.focus();
  }, [items]);
  useEffect(() => {
    if (!focusing) return;
    const card = list.current?.querySelector(`[data-card="${CSS.escape(focusing)}"][data-full]`);
    const first = card?.querySelector<HTMLElement>(".b-needs__answers button:not([disabled]), .b-needs__answers input");
    if (card && !first) {
      // Opened, but it can't be answered here, such as a request whose ID shows twice: focus goes to the card that says why.
      if (focusIsFree()) focusable(card.querySelector("article"))?.focus();
      setFocusing(undefined);
    } else if (first) {
      // Only if the person hasn't gone elsewhere meanwhile, a sibling card included (W9-F10).
      if (focusIsFree()) first.focus();
      setFocusing(undefined);
    } else if (!keys.includes(focusing)) {
      // Answered elsewhere, or gone: nothing to focus.
      setFocusing(undefined);
    }
  }, [focusing, items]);

  return (
    <Section title="Needs you" count={items.length} countLabel={`${items.length} waiting`} className="home__needs">
      {items.length === 0 ? (
        <p className="home__quiet" ref={quiet} tabIndex={-1}>Nothing needs you right now. Questions show up here when they come.</p>
      ) : (
        <div className="home__needs-list" ref={list}>
          {items.map((item, index) => {
            const open = () => go(spacePlace(item.space.id));
            switch (item.kind) {
              case "request":
                return (
                  <div key={keys[index]} data-card={keys[index]} data-full="">
                    <NeedsYouCard
                      request={item.request}
                      access={`${item.space.id}/${item.selection}`}
                      {...(repeated.has(item.request.id)
                        ? { withdrawn: `This request shows up more than once, so ${botName} can’t tell which one an answer is for.` }
                        : {})}
                      where={displayTitle(item.space)}
                      when={shortTime(
                        item.space.pendingRequests.find((summary) => summary.id === item.request.id)?.createdAt ?? item.space.updatedAt,
                        now,
                      )}
                      onRespond={async (response) => {
                        const key = keys[index] ?? itemKey(item);
                        answering.current = { key, index };
                        try {
                          await service.respondToRequest({
                            spaceId: item.space.id,
                            selection: item.selection,
                            requestId: item.request.id,
                            response,
                            revision: item.request,
                          });
                        } catch (error) {
                          if (answering.current?.key === key) answering.current = undefined;
                          throw error;
                        }
                        toast.show(`Answer sent. ${botName}’s on it in ${displayTitle(item.space)}.`);
                      }}
                      onOpen={open}
                    />
                  </div>
                );
              case "summary":
                return (
                  <div key={keys[index]} data-card={keys[index]}>
                    <WaitingCard
                      space={item.space}
                      title={item.summary.title}
                      when={shortTime(item.summary.createdAt ?? item.space.updatedAt, now)}
                      {...(item.summary.kind === "unsupported"
                        ? {}
                        : {
                            onAnswer: async () => {
                              const attempt = ++answerAttempt.current;
                              // The same card once its choices arrive: copies of a request share its ID, never their key.
                              setFocusing(keys[index]);
                              await service.selectSpace(item.space.id).catch((error: unknown) => {
                                if (attempt !== answerAttempt.current) return;
                                setFocusing(undefined);
                                throw error;
                              });
                            },
                          })}
                      onOpen={open}
                    />
                  </div>
                );
              case "waiting":
                return (
                  <div key={keys[index]}>
                    <WaitingCard
                      space={item.space}
                      title={`${displayTitle(item.space)} is waiting on you`}
                      detail={item.space.preview}
                      when={shortTime(item.space.updatedAt, now)}
                      onOpen={open}
                    />
                  </div>
                );
            }
          })}
        </div>
      )}
    </Section>
  );
}

/** A card that can take focus from script without joining the Tab order. */
function focusable(article: HTMLElement | null | undefined): HTMLElement | undefined {
  if (!article) return undefined;
  article.tabIndex = -1;
  return article;
}

/** Keyboard focus is nowhere: the control that had it just left the page. */
function focusIsFree(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

function requestId(item: NeedsYouItem): string | undefined {
  return item.kind === "request" ? item.request.id : item.kind === "summary" ? item.summary.id : undefined;
}

/** One card per request, whether Home knows it in full or by name. */
function itemKey(item: NeedsYouItem): string {
  return `${item.space.id}/${requestId(item) ?? "waiting"}`;
}

/** Each card's key: a request whose ID shows again gets its copy number, so no two cards share one. */
function itemKeys(items: readonly NeedsYouItem[]): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const key = itemKey(item);
    const copy = seen.get(key) ?? 0;
    seen.set(key, copy + 1);
    return `${key}#${copy}`;
  });
}

/** A request Home knows only by name: open its choices here, or go to its Space. */
function WaitingCard(props: {
  readonly space: Space;
  readonly title: string;
  readonly detail?: string;
  readonly when: string;
  readonly onAnswer?: () => Promise<void>;
  readonly onOpen: () => void;
}): ReactNode {
  const { space, title, detail, when, onAnswer, onOpen } = props;
  const titleId = useId();
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string>();
  const card = useRef<HTMLElement>(null);
  // A failed open gives the button back, and focus with it.
  useEffect(() => {
    if (failure && !loading && focusIsFree()) card.current?.querySelector<HTMLElement>(".b-needs__answers button")?.focus();
  }, [failure, loading]);
  const where = displayTitle(space);
  return (
    <article className="b-needs" aria-labelledby={titleId} ref={card}>
      <p className="b-needs__kicker">
        <span className="b-needs__cue" aria-hidden="true">
          ?
        </span>
        <span>Needs you</span>
        <span className="b-needs__where">{[where, when].filter(Boolean).join(" · ")}</span>
      </p>
      <h3 id={titleId} className="b-needs__title">
        {title}
      </h3>
      {detail && <p className="b-needs__detail">{detail}</p>}
      <div className="b-needs__answers">
        {onAnswer && (
          <Button
            variant="answer"
            busy={loading}
            disabled={loading}
            aria-label={`Answer here: ${title}, in ${where}`}
            onClick={() => {
              setLoading(true);
              setFailure(undefined);
              onAnswer()
                .catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
                .finally(() => setLoading(false));
            }}
          >
            Answer here
          </Button>
        )}
        <Button variant="answer" trailingIcon="arrowUpRight" onClick={onOpen}>
          Open {where}
        </Button>
      </div>
      {failure && (
        <p className="b-needs__failure" role="alert">
          {where} didn’t open. {failure}
        </p>
      )}
    </article>
  );
}
