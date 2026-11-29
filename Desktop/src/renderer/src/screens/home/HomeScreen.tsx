/**
 * Home, as the shell first ships it: the bot's big face and greeting, and
 * every live Space as a card. W9 (Spaces) and W10 (Needs-you answers, the
 * "What are we getting into?" field) grow it into the full hub.
 */
import type { ReactNode } from "react";

import type { Space } from "../../../../contract/model.ts";
import { BotFace, BotSays, Section, Tag, Tile } from "../../../../ui/components/index.ts";
import { type ScreenRoute, spacePlace, spaceTitle, useShell } from "../../../../ui/shell/index.ts";
import "./home.css";

export const homeRoute: ScreenRoute = {
  id: "home",
  path: "/",
  kind: "home",
  title: () => "Home",
  render: () => <HomeScreen />,
};

function HomeScreen(): ReactNode {
  const { botName, look, spaces, go, activity } = useShell();
  const archived = useShell().snapshot.spaces.filter((space) => space.isArchived).length;
  return (
    <div className="home">
      <div className="home__hero">
        <BotSays look={look} activity={activity()} size="large" title={greeting(new Date().getHours())}>
          <p>{summary(spaces.order)}</p>
        </BotSays>
      </div>
      <Section title="Spaces" className="home__spaces">
        <div className="home__tiles">
          {spaces.order.map((space) => (
            <Tile
              key={space.id}
              title={space.isMain ? botName : spaceTitle(space)}
              {...(space.isMain
                ? { hero: true, kicker: "Main Space", face: <BotFace look={look} size={72} activity={activity(space.id)} /> }
                : {})}
              preview={space.preview}
              unread={space.isUnread}
              footer={<SpaceMarks space={space} />}
              onOpen={() => go(spacePlace(space.id))}
            />
          ))}
        </div>
        {spaces.order.length === 0 && <p className="home__archived">No Spaces yet.</p>}
        {archived > 0 && <p className="home__archived">Archived · {archived}</p>}
      </Section>
    </div>
  );
}

function SpaceMarks(props: { readonly space: Space }): ReactNode {
  const { space } = props;
  if (space.status === "waiting") return <Tag tone="needsYou">Needs you</Tag>;
  if (space.status === "working") return <Tag tone="working">Working</Tag>;
  return space.isPinned ? <Tag>Pinned</Tag> : null;
}

function greeting(hour: number): string {
  if (hour >= 4 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** What the bot says under its greeting: what needs you, what it's busy with, what's new. */
function summary(order: readonly Space[]): string {
  const names = (list: readonly Space[]) => list.slice(0, 2).map(spaceTitle).join(" and ");
  const waiting = order.filter((space) => space.status === "waiting");
  const working = order.filter((space) => space.status === "working");
  const unread = order.filter((space) => space.isUnread && space.status === "idle");
  const parts = [
    waiting.length > 0 && `${names(waiting)} ${waiting.length === 1 ? "needs" : "need"} a decision from you.`,
    unread.length > 0 && `There’s news in ${names(unread)}.`,
    working.length > 0 && `I’m busy with ${names(working)}.`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "All quiet. What are we getting into?";
}
