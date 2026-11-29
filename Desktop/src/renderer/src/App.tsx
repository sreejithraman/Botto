import type { ReactNode } from "react";

import type { Space } from "../../contract/model.ts";
import { service, useServiceSnapshot } from "./service.ts";
import { ReplyContent } from "./slots/ReplyContent.tsx";

/**
 * A deliberately plain placeholder. It proves the window runs on the service;
 * the real shell and screens replace it once a design direction is picked.
 */
export function App(): ReactNode {
  const { snapshot, loaded, error } = useServiceSnapshot();
  if (error) return <main role="alert">Botto couldn't load: {error}</main>;
  if (!loaded) return <main aria-busy="true">Loading…</main>;

  const mainSpace = snapshot.spaces.find((space) => space.isMain);
  const others = snapshot.spaces.filter((space) => !space.isMain && !space.isArchived);
  const select = (space: Space) => void service.selectSpace(space.id);
  const selected = snapshot.spaces.find((space) => space.id === snapshot.selectedSpaceId);

  return (
    <div className="placeholder">
      <header>
        <h1>{snapshot.bot?.name ?? "Botto"}</h1>
        <p role="status">Connection: {snapshot.connection.state}</p>
      </header>
      <nav aria-label="Spaces">
        {mainSpace && (
          <section aria-labelledby="main-space-heading">
            <h2 id="main-space-heading">Main Space</h2>
            <SpaceButton space={mainSpace} selected={mainSpace.id === selected?.id} onSelect={select} />
          </section>
        )}
        <section aria-labelledby="spaces-heading">
          <h2 id="spaces-heading">Spaces</h2>
          <ul>
            {others.map((space) => (
              <li key={space.id}>
                <SpaceButton space={space} selected={space.id === selected?.id} onSelect={select} />
              </li>
            ))}
          </ul>
        </section>
      </nav>
      <main aria-label="Conversation">
        {selected && snapshot.conversation ? (
          <>
            <h2>{selected.title}</h2>
            <ol aria-label="Messages">
              {snapshot.conversation.messages.map((message) => (
                <li key={message.id} data-role={message.role}>
                  <ReplyContent message={message} isStreaming={false} />
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p>Pick a Space.</p>
        )}
      </main>
    </div>
  );
}

function SpaceButton(props: {
  readonly space: Space;
  readonly selected: boolean;
  readonly onSelect: (space: Space) => void;
}): ReactNode {
  const { space } = props;
  return (
    <button type="button" aria-pressed={props.selected} onClick={() => props.onSelect(space)}>
      {space.title}
      {space.isUnread ? " (unread)" : ""}
      {space.status === "waiting" ? " (needs you)" : ""}
    </button>
  );
}
