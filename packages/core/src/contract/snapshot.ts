import type { ServiceSnapshot } from "./model.ts";
import type { BottoEvent, BottoService } from "./service.ts";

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
    case "connection": {
      // A restored selection can arrive while connecting. Retire the old one on loss only.
      if (event.connection.state !== "connected" && event.connection.state !== snapshot.connection.state) {
        const { selectedSpaceId, conversation, ...rest } = snapshot;
        return { ...rest, connection: event.connection };
      }
      return { ...snapshot, connection: event.connection };
    }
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

/** Subscribe before reading so an older snapshot cannot overwrite a live update. */
export function watchSnapshot(
  service: BottoService,
  receive: (snapshot: ServiceSnapshot, change?: BottoEvent["type"]) => void,
  failed: (error: unknown) => ServiceSnapshot | void,
): () => void {
  let active = true;
  let current: ServiceSnapshot | undefined;
  const pending: BottoEvent[] = [];
  const unsubscribe = service.subscribe((event) => {
    if (!current) {
      pending.push(event);
      return;
    }
    const next = applyEvent(current, event);
    if (next === current) return;
    current = next;
    receive(next, event.type);
  });
  function stop() {
    active = false;
    unsubscribe();
  }
  void service.snapshot().then((snapshot) => {
    if (!active) return;
    current = pending.reduce(applyEvent, snapshot);
    pending.length = 0;
    receive(current);
  }, (error: unknown) => {
    if (!active) return;
    // A client with offline data can keep listening after a failed initial read.
    const fallback = failed(error);
    if (!fallback) return stop();
    current = pending.reduce(applyEvent, fallback);
    pending.length = 0;
    if (current !== fallback) receive(current);
  });
  return stop;
}
