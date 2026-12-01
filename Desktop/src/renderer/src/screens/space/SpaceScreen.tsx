/**
 * One Space's conversation: its history and live work, the composer, files
 * dropped or picked, approvals and questions answered in place, and the
 * Space's model. A send whose acknowledgment is lost is never sent again on
 * its own (ADR 0005): the person checks, or sends it again themselves.
 */
import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Conversation, Message, RunFailure, Space } from "../../../../contract/model.ts";
import { BottoServiceError } from "../../../../contract/service.ts";
import {
  activityWords,
  BotFace,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  NeedsYouCard,
  Tag,
  TurnFailureNotice,
  UncertainSendNotice,
  useToast,
} from "../../../../ui/components/index.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { displayTitle } from "../../../../core/shelf.ts";
import { home, type ScreenRoute, useShell } from "../../../../ui/shell/index.ts";
import { FileCards, type FileActions, useFileActions } from "../../replies/index.ts";
import { ReplyContent } from "../../slots/ReplyContent.tsx";
import { guideForInstance } from "../first-run/rules.ts";
import { ProviderBanner, ProviderGuidePanel, ProviderSheet, useProviderHelp } from "../providers/ProviderHelp.tsx";
import { useWindowProviders } from "../providers/useProviders.tsx";
import { failureWords, pointsToProviderHelp } from "./failure.ts";
import { RoutineRuns } from "./RoutineRuns.tsx";
import { SpaceComposer, useComposer } from "./SpaceComposer.tsx";
import { repeatedIds } from "./sending.ts";
import "./space.css";

/** How long a Space that left the list keeps showing before the screen says it's gone. */
const spaceGraceMs = 2000;

export const spaceRoute: ScreenRoute = {
  id: "space",
  path: "/space/:spaceId",
  kind: "space",
  title: (params, snapshot) => {
    const space = snapshot.spaces.find((candidate) => candidate.id === params["spaceId"]);
    return space ? displayTitle(space) : "Space";
  },
  render: (params) => <SpaceScreen key={params["spaceId"]} spaceId={params["spaceId"] ?? ""} />,
};

function SpaceScreen(props: { readonly spaceId: string }): ReactNode {
  const { snapshot, look, go, opening } = useShell();
  const listed = snapshot.spaces.find((candidate) => candidate.id === props.spaceId);
  // A Space can leave the list for a moment while T3 moves it, as when it leaves the archive before it
  // shows as active. The last one seen stays a moment longer; only a Space that stays away is gone.
  const lastSpace = useRef<Space>(undefined);
  if (listed) lastSpace.current = listed;
  const [gone, setGone] = useState(false);
  const missing = listed === undefined;
  const connected = snapshot.connection.state === "connected";
  // Offline, the list can't say a Space is gone, so the hold waits for the connection.
  useEffect(() => {
    if (!missing) {
      setGone(false);
      return;
    }
    if (!connected) return;
    const timer = setTimeout(() => setGone(true), spaceGraceMs);
    return () => clearTimeout(timer);
  }, [missing, connected]);
  // The host closes a Space that leaves the list (ADR 0015); once it's back, it opens again here.
  const wasMissing = useRef(false);
  if (missing) wasMissing.current = true;
  // An open that failed while it was away belongs to that absence, not to this Space now.
  const holding = wasMissing.current;
  useEffect(() => {
    if (!missing && wasMissing.current && connected) {
      wasMissing.current = false;
      opening.retry();
    }
  }, [missing, connected]);
  const space = listed ?? (gone ? undefined : lastSpace.current);
  const live = snapshot.conversation?.spaceId === props.spaceId ? snapshot.conversation : undefined;
  // While the connection is down, and until the Space opens again, the last conversation stays readable
  // and the draft stays put (App/Views/AGENTS.md). Its actions belong to that opening, so the host refuses them.
  const lastSeen = useRef<Conversation>(undefined);
  if (live) lastSeen.current = live;
  // A Space off the list can't open; until the hold ends, that isn't a failure to show.
  const failure = holding ? undefined : opening.failure;
  const conversation = live ?? (connected && failure ? undefined : lastSeen.current);

  if (!space) {
    return (
      <EmptyState look={look} title="This Space isn’t here" actions={<Button variant="primary" onClick={() => go(home)}>Go Home</Button>}>
        <p>It may have been removed on another device.</p>
      </EmptyState>
    );
  }
  if (conversation) {
    return <Room space={space} conversation={conversation} live={conversation === live && !missing} held={missing} />;
  }
  if (failure) return <SpaceOpenError title={displayTitle(space)} message={failure} />;
  return <LoadingState label={`Opening ${displayTitle(space)}…`} fill />;
}

function SpaceOpenError({ title, message }: { readonly title: string; readonly message: string }): ReactNode {
  const { snapshot, look, botName, opening } = useShell();
  const offline = snapshot.connection.state !== "connected";
  return (
    <ErrorState
      look={look}
      title={`${title} didn’t open`}
      actions={
        <Button variant="primary" onClick={opening.retry} disabled={offline}>
          Try again
        </Button>
      }
    >
      <p>{message}</p>
      {offline && <p>It can open again once {botName} is connected.</p>}
    </ErrorState>
  );
}

function Room(props: {
  readonly space: Space;
  readonly conversation: Conversation;
  readonly live: boolean;
  /** The Space has left the list for now and shows as last seen; nothing is sent for it. */
  readonly held: boolean;
}): ReactNode {
  const { space, conversation, live: isLive, held } = props;
  const { service, look, botName, activity, snapshot, opening } = useShell();
  const archived = space.isArchived;
  // An archived Space takes no files until it's unarchived, and a held one none at all.
  const takesDrops = !archived && !held;
  const composer = useComposer(space, conversation, isLive, takesDrops);
  const room = useRef<HTMLDivElement>(null);
  useSeenWhileShown(room, space.isUnread, conversation, isLive);
  const connected = snapshot.connection.state === "connected";
  // Connected but still showing the last-seen conversation: normally a moment while it reopens.
  // If it lasts, the Space stopped following along, and the person can open it again.
  const [stalled, setStalled] = useState(false);
  // Once Unarchive goes through, the composer takes the bar's place and keyboard focus moves to it.
  const unarchiving = useRef(false);
  useEffect(() => {
    // Only if focus went nowhere when the bar left, so a later unarchive from elsewhere never takes it.
    if (!archived && unarchiving.current && focusIsFree()) composer.field.current?.focus();
    unarchiving.current = false;
  }, [archived]);
  // "Open again" goes away once the Space is live; keyboard focus moves to the composer instead of being lost.
  // So it does when a held room, which focus had to leave, is live again.
  const reopening = useRef(false);
  const wasHeld = useRef(false);
  if (held) wasHeld.current = true;
  useEffect(() => {
    // Unless the person has put focus somewhere else meanwhile.
    const active = document.activeElement;
    const returning = reopening.current || wasHeld.current;
    if (isLive && returning && (focusIsFree() || active?.closest(".room__stalled"))) dockControl()?.focus();
    reopening.current = false;
    if (isLive) wasHeld.current = false;
    setStalled(false);
    if (!connected || isLive || held) return;
    const timer = setTimeout(() => setStalled(true), 2000);
    return () => clearTimeout(timer);
  }, [connected, isLive, held]);
  // A held room can't be used, so a sheet open in it would trap the whole window; close it, as the shell does.
  useEffect(() => {
    if (held) room.current?.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close());
  }, [held]);
  /** Where keyboard focus goes when nothing else should take it: the composer, or Unarchive. */
  function dockControl(): HTMLElement | null {
    return composer.field.current ?? room.current?.querySelector<HTMLElement>(".room__archived button") ?? null;
  }
  const requests = useRef<HTMLDivElement>(null);
  useFocusAfterCardLeaves(requests, dockControl);
  const stickToEnd = useStickToEnd(room, [
    conversation.messages.length,
    conversation.messages.at(-1)?.text.length,
    conversation.queuedMessages.length,
    conversation.pendingRequests.length,
    conversation.isWorking,
    composer.unconfirmed?.text,
  ]);

  // A message's files download only while this Space is open, as a reply's do.
  const files = useFileActions(service, isLive ? space.id : undefined);
  const repeatedMessages = repeatedIds(conversation.messages);
  const repeated = repeatedIds(conversation.pendingRequests);
  const live = activity(space.id);
  const last = conversation.messages.at(-1);
  const providerHelp = useProviderHelp();
  const [guideOpen, setGuideOpen] = useState(false);
  const closeGuide = useCallback(() => setGuideOpen(false), []);
  const openGuide = useCallback(() => setGuideOpen(true), []);
  // The newest failure, with nothing said or sent after it, is the one the person acts on.
  const latestFailure = last?.role === "failure" && !conversation.isWorking && !composer.unconfirmed ? last : undefined;
  const replying = conversation.isWorking && last?.role === "assistant";
  const paused = isLive ? undefined : connected ? "You can answer once this Space opens again." : `You can answer once ${botName} is connected again.`;
  const empty =
    conversation.messages.length === 0 &&
    conversation.queuedMessages.length === 0 &&
    conversation.pendingRequests.length === 0 &&
    !composer.unconfirmed &&
    !conversation.isWorking;
  // The guide filling an empty Space goes once a provider works, or the connection drops. Either way
  // its buttons go with it, so the keyboard stays in the room; only a working provider is news.
  const toast = useToast();
  const guideFills = empty && providerHelp.shows;
  const guideFilled = useRef(guideFills);
  useEffect(() => {
    const went = guideFilled.current && !guideFills && empty;
    guideFilled.current = guideFills;
    if (!went) return;
    if (providerHelp.solved) toast.show({ text: `${botName} can think now.` });
    if (!document.activeElement || document.activeElement === document.body) composer.field.current?.focus();
  }, [guideFills]);

  return (
    <div
      ref={room}
      className="room"
      // Shown as last seen while it's off the list: readable, but nothing in it can be used or sent.
      inert={held}
      {...(takesDrops
        ? { onDragEnter: composer.drag.enter, onDragOver: composer.drag.over, onDragLeave: composer.drag.leave, onDrop: composer.drag.drop }
        : {})}
    >
      <div className="room__column">
        {/* A failure that already points to the guide says it where it happened. */}
        {!empty && !pointsToProviderHelp(latestFailure && failureOf(latestFailure), providerHelp.shows) && (
          <ProviderBanner className="room__provider" onShowGuide={openGuide} />
        )}
        {conversation.hasEarlierMessages && <p className="room__earlier">Earlier messages aren’t shown here.</p>}
        {empty && providerHelp.shows ? (
          <ProviderGuidePanel />
        ) : empty ? (
          <EmptyState look={look} title={space.isMain ? `Say hi to ${botName}` : `What should ${botName} do here?`} compact>
            <p>{space.isMain ? `This is your Main Space, where you and ${botName} catch up.` : `Nothing has been said in ${displayTitle(space)} yet.`}</p>
          </EmptyState>
        ) : (
          <ol className="room__messages" aria-label="Messages">
            {conversation.messages.map((message, index) =>
              message.role === "failure" ? (
                <FailureView
                  key={`${message.id}-${index}`}
                  message={message}
                  latest={message === latestFailure}
                  onShowGuide={openGuide}
                />
              ) : (
                <MessageView
                  key={`${message.id}-${index}`}
                  message={message}
                  files={files}
                  // ADR 0015: a message whose ID repeats shows, but its files can't open.
                  filesDisabled={!isLive || repeatedMessages.has(message.id)}
                  // Botto's face starts each run of its messages.
                  face={conversation.messages[index - 1]?.role !== message.role || message.role === "user" ? <BotFace look={look} size={28} /> : undefined}
                  isStreaming={replying && message === last}
                />
              ),
            )}
            {conversation.queuedMessages.map((queued) => (
              <li key={`queued-${queued.id}`} className="room__message room__message--user">
                <div className="room__sent">
                  <p className="room__bubble room__bubble--waiting">{queued.text}</p>
                  <Tag>Waiting for this turn to finish</Tag>
                </div>
              </li>
            ))}
            {composer.unconfirmed && (
              <li className="room__message room__message--user">
                <div className="room__sent">
                  <Files names={composer.unconfirmed.attachments.map((attachment) => attachment.name)} />
                  {composer.unconfirmed.text && <p className="room__bubble room__bubble--unsure">{composer.unconfirmed.text}</p>}
                  <Tag tone="unsure">We couldn’t confirm this sent</Tag>
                </div>
              </li>
            )}
            {conversation.isWorking && !replying && (
              <li className="room__message room__live">
                <BotFace look={look} size={28} activity={live} />
                <Tag tone="working">
                  <span role="status">
                    {botName} is {activityWords(live) ?? "working"}
                  </span>
                </Tag>
              </li>
            )}
          </ol>
        )}
        {composer.unconfirmed && (
          <div className="room__notice">
            <UncertainSendNotice look={look} botName={botName} checking={composer.checking} onCheck={composer.check} onSendAgain={composer.sendAgain} />
            {composer.checkProblem && (
              <p className="room__notice-problem" role="alert">
                {composer.checkProblem}
              </p>
            )}
          </div>
        )}
        <div ref={requests}>
          {conversation.pendingRequests.map((request, index) => (
            <NeedsYouCard
              // Keyed by ID and which copy it is, so answering one card never remounts another.
              key={`${request.id}#${conversation.pendingRequests.slice(0, index).filter((other) => other.id === request.id).length}`}
              className="room__request"
              request={request}
              access={`${space.id}/${conversation.selection}`}
              {...(repeated.has(request.id)
                ? { withdrawn: `This request shows up more than once, so ${botName} can’t tell which one an answer is for.` }
                : {})}
              {...(paused ? { paused } : {})}
              onRespond={(response) =>
                service.respondToRequest({ spaceId: space.id, selection: conversation.selection, requestId: request.id, response, revision: request })
              }
            />
          ))}
          {/* As BottoMac, an archived Space runs no routines, so it shows none. */}
          {!archived && <RoutineRuns spaceId={space.id} live={isLive} {...(paused ? { paused } : {})} />}
        </div>
      </div>
      <div className="room__dock">
        {stalled && !held && (
          <div className="room__stalled" role="status">
            <span>{displayTitle(space)} isn’t following along right now.</span>
            <Button
              variant="soft"
              size="small"
              onClick={() => {
                reopening.current = true;
                opening.retry();
              }}
            >
              Open again
            </Button>
          </div>
        )}
        {archived ? (
          <ArchivedBar
            space={space}
            onUnarchiving={(started) => {
              unarchiving.current = started;
            }}
          />
        ) : (
          <SpaceComposer composer={composer} onSent={stickToEnd} />
        )}
      </div>
      <ProviderSheet open={guideOpen} onClose={closeGuide} />
    </div>
  );
}

/** Like iPhone, mark settled news read through the conversation actually shown. */
function useSeenWhileShown(room: RefObject<HTMLDivElement | null>, unread: boolean, conversation: Conversation, live: boolean): void {
  const { service } = useShell();
  const active = useSyncExternalStore(onReadingWindowChange, readingWindowIsActive);
  const { spaceId, selection, visitMark, isWorking } = conversation;
  useEffect(() => {
    if (!live || isWorking || !unread || visitMark === undefined || room.current?.closest("main[hidden]")) return;
    // Window focus can change after React renders this conversation.
    if (!readingWindowIsActive()) return;
    void service.markSpaceReadThrough({ spaceId, selection, through: visitMark }).catch(() => {});
  }, [service, room, live, active, isWorking, unread, spaceId, selection, visitMark]);
}

function readingWindowIsActive(): boolean {
  return document.visibilityState === "visible" && document.hasFocus() && !document.querySelector("dialog[open]:modal");
}

function onReadingWindowChange(changed: () => void): () => void {
  document.addEventListener("visibilitychange", changed);
  document.addEventListener("close", changed, true);
  window.addEventListener("focus", changed, true);
  window.addEventListener("blur", changed, true);
  return () => {
    document.removeEventListener("visibilitychange", changed);
    document.removeEventListener("close", changed, true);
    window.removeEventListener("focus", changed, true);
    window.removeEventListener("blur", changed, true);
  };
}

/** In place of the composer: the Space is archived, and Unarchive brings it back here. */
function ArchivedBar(props: {
  readonly space: Space;
  /** True as Unarchive starts, false if it fails. */
  readonly onUnarchiving: (started: boolean) => void;
}): ReactNode {
  const { space, onUnarchiving } = props;
  const { service, botName, snapshot } = useShell();
  const connected = snapshot.connection.state === "connected";
  const [busy, setBusy] = useState(false);
  // Refuses a second press before the first one's render lands.
  const inFlight = useRef(false);
  const [problem, setProblem] = useState<{ readonly text: string; readonly offline: boolean }>();
  // Guidance about the connection clears once it's back; a later drop needs a new attempt (App/Views/AGENTS.md).
  // Either may come first: the failure or the reconnect.
  const offlineProblem = problem?.offline === true;
  useEffect(() => {
    if (connected && offlineProblem) setProblem(undefined);
  }, [connected, offlineProblem]);
  const title = displayTitle(space);
  const unarchive = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(undefined);
    onUnarchiving(true);
    service
      .setSpaceArchived(space.id, false)
      .catch((error: unknown) => {
        onUnarchiving(false);
        const offline = BottoServiceError.is(error, "disconnected");
        setProblem({
          offline,
          text: offline
            ? `You can unarchive ${title} once ${botName} is connected.`
            : BottoServiceError.is(error, "uncertain")
              ? `${botName} couldn’t confirm ${title} was unarchived. If it still says archived, try again.`
              : `${title} wasn’t unarchived. ${error instanceof Error && error.message ? error.message : "Try again."}`,
        });
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(false);
      });
  };
  return (
    <Card tone="raised" className="room__archived">
      <div className="room__archived-row">
        <p className="room__archived-text">This Space is archived.</p>
        <Button variant="soft" size="small" busy={busy} onClick={unarchive}>
          Unarchive
        </Button>
      </div>
      {problem && (
        <p className="room__archived-problem" role="alert">
          {problem.text}
        </p>
      )}
    </Card>
  );
}

function MessageView(props: {
  readonly message: Message;
  readonly files: FileActions;
  readonly filesDisabled: boolean;
  readonly face: ReactNode;
  readonly isStreaming: boolean;
}): ReactNode {
  const { message, face, isStreaming } = props;
  if (message.role === "user") {
    return (
      <li className="room__message room__message--user">
        <div className="room__sent">
          <FileCards
            compact
            label="Attached files"
            files={message.attachments.map((attachment) => ({ attachment, provenance: "delivered" }))}
            actions={props.files}
            disabled={props.filesDisabled}
          />
          {message.text && <p className="room__bubble">{message.text}</p>}
        </div>
      </li>
    );
  }
  return (
    <li className={`room__message room__message--bot${face ? "" : " room__message--more"}`}>
      <div className="room__reply">
        {face ?? <span aria-hidden="true" />}
        <div className="room__reply-body">
          {message.role === "assistant" ? (
            <ReplyContent message={message} isStreaming={isStreaming} />
          ) : (
            <p className={`room__aside room__aside--${message.role}`}>
              {message.role === "tool" && <Icon name="sparkle" size={13} />}
              <span>{message.role === "tool" && message.toolName ? `${message.toolName}: ${message.text}` : message.text}</span>
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * A turn that failed (W34): the newest says why and what to do, with the
 * engine's own words behind Show details; earlier ones stay as a quiet line.
 */
function FailureView(props: { readonly message: Message; readonly latest: boolean; readonly onShowGuide: () => void }): ReactNode {
  const { message, latest, onShowGuide } = props;
  const { look } = useShell();
  const { providers } = useWindowProviders();
  const help = useProviderHelp();
  const failure = failureOf(message);
  const guide = guideForInstance(failure.providerInstanceId, providers);
  const words = failureWords({
    failure,
    providerName: guide?.name,
    signInCommand: guide?.signInCommand,
    providerHelp: help.shows,
    signInNeeded: help.signInNeeded,
    now: new Date(),
  });
  if (!latest) {
    return (
      <li className="room__message room__message--bot room__message--more">
        <div className="room__reply">
          <span aria-hidden="true" />
          <p className="room__aside room__aside--failure">
            <Icon name="alert" size={13} />
            <span>{words.title}</span>
          </p>
        </div>
      </li>
    );
  }
  return (
    <li className="room__message room__failure">
      <TurnFailureNotice
        look={look}
        title={words.title}
        details={message.text}
        role="status"
        fix={
          words.fix === "providerHelp" && (
            <Button variant="primary" size="small" onClick={onShowGuide}>
              Show me how
            </Button>
          )
        }
      >
        <p>{words.next}</p>
      </TurnFailureNotice>
    </li>
  );
}

/** A failure message's reason; one without a reason reads as unknown, wherever it is read. */
function failureOf(message: Message): RunFailure {
  return message.failure ?? { reason: "unknown" };
}

function Files(props: { readonly names: readonly string[] }): ReactNode {
  if (props.names.length === 0) return null;
  return (
    <ul className="room__files" aria-label="Attached files">
      {props.names.map((name, index) => (
        <li key={`${name}-${index}`} className="room__file">
          <Icon name="file" size={13} />
          <span>{name}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * When a card leaves while it had keyboard focus, as an answered one does,
 * focus moves to the card in its place, or the one before it, or else to the
 * dock (the composer, or Unarchive), instead of dropping to the page. A card
 * that can't be answered here takes focus itself. Cards leave as their answer
 * goes through, whichever list they came from, so this watches the cards.
 */
function useFocusAfterCardLeaves(container: RefObject<HTMLDivElement | null>, fallback: () => HTMLElement | null): void {
  const latestFallback = useRef(fallback);
  latestFallback.current = fallback;
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const cards = () => [...element.querySelectorAll<HTMLElement>(".b-needs")];
    // The card that last held focus, and where it stands now.
    let last: { readonly card: HTMLElement; index: number } | undefined;
    const onFocusIn = (event: FocusEvent) => {
      const card = (event.target as Element).closest<HTMLElement>(".b-needs");
      last = card ? { card, index: cards().indexOf(card) } : undefined;
    };
    const onFocusOut = (event: FocusEvent) => {
      // Focus went somewhere else on purpose, such as a dialog or the composer.
      if (event.relatedTarget instanceof Node && !element.contains(event.relatedTarget)) last = undefined;
    };
    // A click puts the person somewhere else, even on something that takes no focus; focus follows it.
    const onPointerDown = (event: PointerEvent) => {
      if (!last?.card.contains(event.target as Node)) last = undefined;
    };
    const observer = new MutationObserver(() => {
      if (!last) return;
      if (last.card.isConnected) {
        // Cards before it came or went: keep its place current.
        last.index = cards().indexOf(last.card);
        return;
      }
      const { index } = last;
      last = undefined;
      if (!focusIsFree()) return;
      const left = cards();
      const next = left[Math.min(index, left.length - 1)];
      const answer = next?.querySelector<HTMLElement>(".b-needs__answers button:not([disabled]), .b-needs__answers input:not([disabled])");
      if (next && !answer) next.tabIndex = -1;
      (answer ?? next ?? latestFallback.current())?.focus();
    });
    element.addEventListener("focusin", onFocusIn);
    element.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", onPointerDown, true);
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onPointerDown, true);
      observer.disconnect();
    };
  }, [container]);
}

/** Keyboard focus is nowhere: the control that had it just left the page. */
function focusIsFree(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/**
 * Keeps the newest message in view while the person is at the end of the
 * conversation; someone reading further up stays where they are. Returns a
 * function that jumps to the end, for after the person sends.
 */
function useStickToEnd(room: RefObject<HTMLDivElement | null>, changes: readonly unknown[]): () => void {
  const atEnd = useRef(true);
  const scroller = () => room.current?.closest("main") ?? undefined;
  const toEnd = () => {
    const main = scroller();
    if (main) main.scrollTop = main.scrollHeight;
    atEnd.current = true;
  };
  useEffect(() => {
    const main = scroller();
    if (!main) return;
    const onScroll = () => {
      atEnd.current = main.scrollHeight - main.scrollTop - main.clientHeight < 80;
    };
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);
  useLayoutEffect(() => {
    if (atEnd.current) toEnd();
    // Only what the conversation shows should move it.
  }, changes);
  return toEnd;
}
