import {
  applyEvent, emptySnapshot, type BottoEvent, type BottoService, type ConnectionState,
  type Conversation, type WorkflowRoutineActivity,
} from "@botto/core/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import { spaceCache } from "./spaceCache";
import { spaceHistory, type SpaceHistory } from "./spaceHistory";

interface Opening {
  readonly service: BottoService;
  readonly connection?: ConnectionState;
  readonly liveConversation?: Conversation;
  readonly opening: boolean;
  readonly failed: boolean;
}

export function useSpaceReader(
  service: BottoService, workspaceScope: string, spaceId: string, focused: boolean, canOpenSpace?: () => boolean,
  onLiveConversation?: (conversation: Conversation | undefined, connection?: ConnectionState, unavailable?: boolean) => void,
  onWorkflowActivity?: (activity: readonly WorkflowRoutineActivity[]) => void,
) {
  const [saved, setSaved] = useState<SpaceHistory>();
  const [cacheReady, setCacheReady] = useState(false);
  const [opening, setOpening] = useState<Opening>();
  const retry = useRef<() => void>(undefined);

  useEffect(() => {
    let current = true;
    void spaceCache.load(workspaceScope, spaceId).then((history) => {
      if (current) setSaved((existing) => existing ?? history);
    }, () => {}).finally(() => {
      if (current) setCacheReady(true);
    });
    return () => { current = false; };
  }, [workspaceScope, spaceId]);

  useEffect(() => {
    if (!focused) {
      setOpening(undefined);
      return;
    }
    let watching = true;
    let snapshot = emptySnapshot;
    let connectionKnown = false;
    let eventsBeforeSnapshot: BottoEvent[] | undefined;
    let pending: { superseded: boolean } | undefined;
    let failed = false;
    let latest: Conversation | undefined;
    let lastConnection: ConnectionState | undefined;
    let wasUnavailable = false;
    let readRoutines = 0;
    let cacheTimer: ReturnType<typeof setTimeout> | undefined;
    let recentHistory: SpaceHistory | undefined;

    function persist() {
      clearTimeout(cacheTimer);
      cacheTimer = undefined;
      if (!recentHistory) return;
      void spaceCache.save(workspaceScope, spaceId, recentHistory).catch(() => {});
      recentHistory = undefined;
    }

    function synchronize() {
      const connection = connectionKnown ? snapshot.connection.state : undefined;
      const unavailable = connection === "connected" && !snapshot.spaces.some((item) => item.id === spaceId);
      const live = connection === "connected" && !unavailable && snapshot.selectedSpaceId === spaceId &&
        snapshot.conversation?.spaceId === spaceId ? snapshot.conversation : undefined;
      if (live !== latest || connection !== lastConnection || unavailable !== wasUnavailable) {
        onLiveConversation?.(live, connection, unavailable);
        lastConnection = connection;
        wasUnavailable = unavailable;
      }
      if (live?.selection !== latest?.selection) {
        const read = ++readRoutines;
        if (live && onWorkflowActivity) {
          void service.listWorkflowRoutineActivity(spaceId).then((activity) => {
            if (watching && read === readRoutines) onWorkflowActivity(activity);
          }, () => {});
        }
      }
      if (live !== latest) {
        if (live) {
          failed = false;
          recentHistory = spaceHistory(live);
          setSaved(recentHistory);
          if (!live.isWorking) persist();
          else cacheTimer ??= setTimeout(persist, 400);
        } else {
          persist();
          failed = connection === "connected";
        }
        latest = live;
      }
      setOpening({
        service, connection, liveConversation: live, failed,
        opening: !live && (eventsBeforeSnapshot !== undefined || pending !== undefined || connection === "connecting"),
      });
    }

    async function open() {
      if (!watching || eventsBeforeSnapshot || snapshot.connection.state !== "connected" || pending || latest ||
          canOpenSpace?.() === false) return;
      const attempt = { superseded: false };
      pending = attempt;
      failed = false;
      synchronize();
      try {
        const result = await service.selectSpace(spaceId);
        if (!watching || pending !== attempt || latest) return;
        if (result?.spaceId !== spaceId || attempt.superseded) throw new Error("Missing conversation");
        snapshot = { ...snapshot, selectedSpaceId: spaceId, conversation: result };
      } catch {
        if (watching && pending === attempt && !latest) failed = true;
      } finally {
        if (watching && pending === attempt) {
          pending = undefined;
          synchronize();
        }
      }
    }

    async function start() {
      const events: BottoEvent[] = [];
      eventsBeforeSnapshot = events;
      failed = false;
      synchronize();
      const initial = await service.snapshot().catch(() => undefined);
      if (!watching) return;
      eventsBeforeSnapshot = undefined;
      snapshot = events.reduce(applyEvent, initial ?? emptySnapshot);
      connectionKnown = initial !== undefined || events.some((event) => event.type === "connection");
      failed = !connectionKnown;
      synchronize();
      void open();
    }

    const unsubscribe = service.subscribe((event) => {
      if (!watching || (event.type !== "connection" &&
          event.type !== "selection" && event.type !== "conversation" && event.type !== "spaces" &&
          event.type !== "workflowRoutineActivity")) return;
      if (eventsBeforeSnapshot) {
        eventsBeforeSnapshot.push(event);
        return;
      }

      if (event.type === "workflowRoutineActivity") {
        if (event.spaceId === spaceId && latest) {
          readRoutines++;
          onWorkflowActivity?.(event.activity);
        }
        return;
      }

      const previousConnection = connectionKnown ? snapshot.connection.state : undefined;
      snapshot = applyEvent(snapshot, event);
      if (event.type === "selection" && pending && event.spaceId !== spaceId) pending.superseded = true;
      const connectionChanged = event.type === "connection" && previousConnection !== event.connection.state;
      if (connectionChanged) {
        connectionKnown = true;
        pending = undefined;
        failed = false;
      }
      synchronize();
      if (connectionChanged && snapshot.connection.state === "connected") void open();
    });

    retry.current = () => {
      if (latest || pending || eventsBeforeSnapshot) return;
      if (!connectionKnown) void start();
      else if (snapshot.connection.state === "connected") void open();
    };
    void start();
    return () => {
      watching = false;
      retry.current = undefined;
      unsubscribe();
      persist();
      onLiveConversation?.(undefined);
    };
  }, [canOpenSpace, focused, onLiveConversation, onWorkflowActivity, service, spaceId, workspaceScope]);

  const current = focused && opening?.service === service ? opening : undefined;
  return {
    connection: current?.connection,
    liveConversation: current?.liveConversation,
    history: saved,
    opening: !cacheReady || (focused && (current?.opening ?? true)),
    failed: current?.failed ?? false,
    offline: current?.connection === "disconnected",
    retry: useCallback(() => { retry.current?.(); }, []),
  };
}
