/**
 * One Space's room, as the shell first ships it: its history and any request
 * waiting on the person. W10 (Conversation) adds the composer and live work.
 */
import type { ReactNode } from "react";

import type { Message } from "../../../../contract/model.ts";
import { BotFace, Button, EmptyState, ErrorState, LoadingState, NeedsYouCard } from "../../../../ui/components/index.ts";
import { home, type ScreenRoute, spaceTitle, useShell } from "../../../../ui/shell/index.ts";
import { ReplyContent } from "../../slots/ReplyContent.tsx";
import "./space.css";

export const spaceRoute: ScreenRoute = {
  id: "space",
  path: "/space/:spaceId",
  kind: "space",
  title: (params, snapshot) => {
    const space = snapshot.spaces.find((candidate) => candidate.id === params["spaceId"]);
    return space ? spaceTitle(space) : "Space";
  },
  render: (params) => <SpaceScreen key={params["spaceId"]} spaceId={params["spaceId"] ?? ""} />,
};

function SpaceScreen(props: { readonly spaceId: string }): ReactNode {
  const { snapshot, service, look, botName, go, opening } = useShell();
  const space = snapshot.spaces.find((candidate) => candidate.id === props.spaceId);
  const conversation = snapshot.conversation?.spaceId === props.spaceId ? snapshot.conversation : undefined;

  if (!space) {
    return (
      <EmptyState look={look} title="This Space isn’t here" actions={<Button variant="primary" onClick={() => go(home)}>Go Home</Button>}>
        <p>It may have been removed on another device.</p>
      </EmptyState>
    );
  }
  if (!conversation) {
    if (opening.failure) {
      const offline = snapshot.connection.state !== "connected";
      return (
        <ErrorState
          look={look}
          title={`${spaceTitle(space)} didn’t open`}
          actions={
            <Button variant="primary" onClick={opening.retry} disabled={offline}>
              Try again
            </Button>
          }
        >
          <p>{opening.failure}</p>
          {offline && <p>It can open again once {botName} is connected.</p>}
        </ErrorState>
      );
    }
    return <LoadingState label={`Opening ${spaceTitle(space)}…`} fill />;
  }

  return (
    <div className="room">
      <ol className="room__messages" aria-label="Messages">
        {conversation.messages.map((message) => (
          <li key={message.id} className={`room__message room__message--${message.role}`}>
            <MessageView message={message} face={<BotFace look={look} size={28} />} />
          </li>
        ))}
      </ol>
      {conversation.messages.length === 0 && (
        <EmptyState look={look} title={`What should ${botName} do here?`} compact>
          <p>Nothing has been said in {spaceTitle(space)} yet.</p>
        </EmptyState>
      )}
      {conversation.pendingRequests.map((request) => (
        <NeedsYouCard
          key={request.id}
          className="room__request"
          request={request}
          onRespond={(response) => service.respondToRequest({ spaceId: space.id, requestId: request.id, response })}
        />
      ))}
    </div>
  );
}

function MessageView(props: { readonly message: Message; readonly face: ReactNode }): ReactNode {
  const { message, face } = props;
  if (message.role === "user") return <p className="room__bubble">{message.text}</p>;
  return (
    <div className="room__reply">
      {face}
      <div className="room__reply-body">
        <ReplyContent message={message} isStreaming={false} />
      </div>
    </div>
  );
}
