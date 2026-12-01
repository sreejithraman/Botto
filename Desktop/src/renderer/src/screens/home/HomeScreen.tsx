/**
 * Home: the bot's big live face and greeting, what needs you, what happened
 * while you were away, and every Space as a card. The window opens here
 * (W6-D1). Finding and starting Spaces lives in the sidebar (W6-D2), which
 * mounts `FindOrStart` from the design system.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BottoService } from "../../../../contract/service.ts";
import { displayTitle, greeting, placeOrder } from "../../../../core/shelf.ts";
import { Beads, BotFace, BotSays, Button, ListRow, Section } from "../../../../ui/components/index.ts";
import { type ScreenRoute, spacePlace, useShell } from "../../../../ui/shell/index.ts";
import { ProviderBanner } from "../providers/ProviderHelp.tsx";
import { awayNotes, homeSummary, needsYouItems, shortTime } from "../spaces/order.ts";
import { SpaceCards } from "../spaces/SpaceCards.tsx";
import { NeedsYou } from "./NeedsYou.tsx";
import { TakeAlong } from "./TakeAlong.tsx";
import "./home.css";

export const homeRoute: ScreenRoute = {
  id: "home",
  path: "/",
  kind: "home",
  title: () => "Home",
  render: () => <HomeScreen />,
};

function HomeScreen(): ReactNode {
  const { snapshot, look, activity, service, go } = useShell();
  const now = useNow();
  // The same order as the sidebar's, from the shelf both use.
  const { live: cards, archived } = useMemo(() => placeOrder(snapshot.spaces), [snapshot.spaces]);
  const items = needsYouItems(cards, snapshot.conversation);
  const notes = awayNotes(snapshot.spaces);
  const connected = snapshot.connection.state === "connected";
  const mainMissing = !cards.some((space) => space.isMain);
  const bareOpen = useBareOpen(service, connected, mainMissing);

  return (
    <div className="home">
      <div className="home__hero">
        <BotSays look={look} activity={activity()} size="large" title={`Good ${greeting(now.getHours()).slice(0, -1).toLowerCase()}`}>
          <p>{homeSummary(cards)}</p>
        </BotSays>
      </div>
      <ProviderBanner className="home__problem" />
      {bareOpen.failure && (
        <div className="home__problem">
          <BotSays
            look={look}
            activity="failed"
            size="inline"
            role="alert"
            title="I can’t find my Main Space"
            actions={
              <Button variant="soft" size="small" busy={bareOpen.trying} onClick={bareOpen.retry} disabled={!connected}>
                Try again
              </Button>
            }
          >
            <p>{bareOpen.failure}</p>
          </BotSays>
        </div>
      )}
      <div className="home__band">
        <NeedsYou items={items} now={now} />
        <Section title="While you were away" className="home__away">
          {notes.length === 0 ? (
            <p className="home__quiet">Nothing new since you looked.</p>
          ) : (
            <ul className="home__notes">
              {notes.map((space) => (
                <li key={space.id}>
                  <ListRow
                    title={space.isMain ? "Main Space" : displayTitle(space)}
                    subtitle={space.preview || undefined}
                    leading={
                      space.isMain ? (
                        <BotFace look={look} size={22} still />
                      ) : space.status === "working" ? (
                        <Beads />
                      ) : (
                        <span />
                      )
                    }
                    trailing={space.isUnread ? undefined : space.status === "working" ? "Working" : shortTime(space.updatedAt, now)}
                    unread={space.isUnread}
                    onClick={() => go(spacePlace(space.id))}
                  />
                </li>
              ))}
            </ul>
          )}
          <TakeAlong />
        </Section>
      </div>
      <SpaceCards cards={cards} archived={archived} now={now} />
    </div>
  );
}

/**
 * A bare open whenever Home finds no live Main Space, as at a launch after it
 * went missing: the host restores it, or says why it can't (ADR 0014).
 */
function useBareOpen(service: BottoService, connected: boolean, mainMissing: boolean) {
  const [failure, setFailure] = useState<string>();
  const [trying, setTrying] = useState(false);
  const attemptedRecovery = useRef(false);
  const open = useCallback(() => {
    setTrying(true);
    service
      .selectSpace(null)
      .then(
        () => setFailure(undefined),
        (error: unknown) => setFailure(error instanceof Error ? error.message : String(error)),
      )
      .finally(() => setTrying(false));
  }, [service]);
  useEffect(() => {
    if (!mainMissing) {
      attemptedRecovery.current = false;
      return;
    }
    if (!connected) return;
    if (!attemptedRecovery.current) {
      attemptedRecovery.current = true;
      open();
      return;
    }
    let cancelled = false;
    // On reconnect, the connected event can reach Home before the restored selection does.
    void service.snapshot().then(
      (snapshot) => {
        if (!cancelled && snapshot.connection.state === "connected" && !snapshot.selectedSpaceId) open();
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [service, connected, mainMissing, open]);
  return { failure: mainMissing ? failure : undefined, trying, retry: open };
}

/** The time, a minute at a time, for "5m" and the greeting. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
