import type { ServiceSnapshot } from "./model.ts";
import type { BottoEvent } from "./service.ts";

export const emptySnapshot: ServiceSnapshot = {
  engine: { state: "stopped", executableOverride: "", routes: {} },
  connection: { state: "disconnected" },
  spaces: [],
};

/** Applies one live event to a window's copy of the service state. */
export function applyEvent(snapshot: ServiceSnapshot, event: BottoEvent): ServiceSnapshot {
  switch (event.type) {
    case "engine":
      return { ...snapshot, engine: event.engine };
    case "engineLog":
    case "phonePaired":
      return snapshot;
    case "connection":
      return { ...snapshot, connection: event.connection };
    case "bot": {
      const { bot: _previous, ...rest } = snapshot;
      return event.bot ? { ...rest, bot: event.bot } : rest;
    }
    case "spaces":
      return { ...snapshot, spaces: event.spaces };
    case "spaceIconChanged":
      return snapshot;
    case "selection": {
      const { selectedSpaceId: _previous, conversation, ...rest } = snapshot;
      if (event.spaceId === null) return rest;
      // A conversation event for the new selection follows; keep nothing from the old one.
      return conversation?.spaceId === event.spaceId
        ? { ...rest, selectedSpaceId: event.spaceId, conversation }
        : { ...rest, selectedSpaceId: event.spaceId };
    }
    case "conversation":
      // A late event for a Space that is no longer selected must not replace the open one.
      return event.conversation.spaceId === snapshot.selectedSpaceId
        ? { ...snapshot, conversation: event.conversation }
        : snapshot;
    case "workflowRoutineActivity":
      return snapshot;
  }
}
