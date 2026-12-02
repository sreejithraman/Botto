import type { Bot, BottoService, ConnectionState, Conversation } from "@botto/core/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import { spaceCache } from "./spaceCache";
import { spaceHistory, type SpaceHistory } from "./spaceHistory";

interface Opening {
  readonly service: BottoService;
  readonly connection?: ConnectionState;
  readonly liveConversation?: Conversation;
  readonly opening: boolean;
  readonly failed?: boolean;
}

export function useSpaceReader(service: BottoService, workspaceScope: string, spaceId: string, focused: boolean) {
  const [saved, setSaved] = useState<SpaceHistory>();
  const [cacheReady, setCacheReady] = useState(false);
  const [bot, setBot] = useState<{ service: BottoService; value?: Bot }>();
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
    let state: Opening = { service, opening: true };
    let selectedId: string | null | undefined;
    let pending: object | undefined;
    let publications = 0;
    let connectionPublications = 0;
    let selectionPublications = 0;
    let bufferedConversation: Conversation | undefined;
    let sawBot = false;
    let cacheTimer: ReturnType<typeof setTimeout> | undefined;
    let recentHistory: SpaceHistory | undefined;

    function publish(change: Partial<Opening>) {
      state = { ...state, ...change };
      setOpening(state);
    }

    function persist() {
      clearTimeout(cacheTimer);
      cacheTimer = undefined;
      if (!recentHistory) return;
      void spaceCache.save(workspaceScope, spaceId, recentHistory).catch(() => {});
      recentHistory = undefined;
    }

    function accept(conversation: Conversation) {
      publications++;
      publish({ liveConversation: conversation, opening: false, failed: false });
      const history = spaceHistory(conversation);
      setSaved(history);
      recentHistory = history;
      if (!conversation.isWorking) persist();
      else cacheTimer ??= setTimeout(persist, 400);
    }

    async function open() {
      if (!watching || state.connection !== "connected" || pending || state.liveConversation) return;
      const attempt = {};
      const previousPublication = publications;
      const previousSelection = selectionPublications;
      pending = attempt;
      publish({ opening: true, failed: false });
      try {
        const result = await service.selectSpace(spaceId);
        if (!watching || pending !== attempt || state.connection !== "connected") return;
        if (publications !== previousPublication) return; // The stream already supplied the current version.
        if (result?.spaceId !== spaceId || (selectionPublications !== previousSelection && selectedId !== spaceId)) {
          throw new Error("Missing conversation");
        }
        selectedId = spaceId;
        accept(result);
      } catch {
        if (watching && pending === attempt && !state.liveConversation) publish({ opening: false, failed: true });
      } finally {
        if (pending === attempt) pending = undefined;
      }
    }

    async function start() {
      const previousConnection = connectionPublications;
      publish({ opening: true, failed: false });
      try {
        const snapshot = await service.snapshot();
        if (!watching) return;
        if (!sawBot) setBot({ service, value: snapshot.bot });
        if (state.connection === undefined) publish({ connection: snapshot.connection.state });
        const snapshotOwnsSelection = selectionPublications === 0 && connectionPublications === previousConnection;
        if (snapshotOwnsSelection) selectedId = snapshot.selectedSpaceId;
        const conversation = bufferedConversation ?? (snapshotOwnsSelection ? snapshot.conversation : undefined);
        bufferedConversation = undefined;
        if (!state.liveConversation && state.connection === "connected" && selectedId === spaceId && conversation?.spaceId === spaceId) {
          accept(conversation);
        }
        if (state.connection === "connected") void open();
        else publish({ opening: state.connection === "connecting" });
      } catch {
        if (watching && !state.liveConversation && !pending && state.connection !== "connecting") {
          publish({ opening: false, failed: state.connection !== "disconnected" });
        }
      }
    }

    const unsubscribe = service.subscribe((event) => {
      if (!watching) return;
      switch (event.type) {
        case "bot":
          sawBot = true;
          setBot({ service, value: event.bot ?? undefined });
          break;
        case "connection": {
          const previous = state.connection;
          const next = event.connection.state;
          if (previous === next) break;
          connectionPublications++;
          pending = undefined;
          // A connection retires the old live grant. The history stays readable.
          if (next !== "connected") {
            selectedId = undefined;
            bufferedConversation = undefined;
            persist();
          }
          publish({ connection: next, liveConversation: undefined, opening: next !== "disconnected", failed: false });
          if (next === "connected") {
            // The paired service delivers the restored thread before announcing the connection.
            if (selectedId === spaceId && bufferedConversation) {
              accept(bufferedConversation);
              bufferedConversation = undefined;
            }
            // The fake can announce the connection before its shell and thread.
            void Promise.resolve().then(open);
          }
          break;
        }
        case "selection":
          selectionPublications++;
          selectedId = event.spaceId;
          if (selectedId !== spaceId) {
            bufferedConversation = undefined;
            if (state.liveConversation) {
              persist();
              publish({ liveConversation: undefined, opening: false, failed: state.connection === "connected" });
            }
          }
          break;
        case "conversation":
          if (event.conversation.spaceId !== spaceId) break;
          if (state.connection === "connected" && selectedId === spaceId) {
            bufferedConversation = undefined;
            accept(event.conversation);
          } else if (state.connection !== "disconnected" && (selectedId === undefined || selectedId === spaceId)) {
            // A thread can arrive before the initial snapshot or the connection-ready publication.
            bufferedConversation = event.conversation;
          }
          break;
      }
    });
    retry.current = () => {
      if (state.opening || state.liveConversation) return;
      if (state.connection === "connected") void open();
      else if (state.connection === undefined) void start();
    };
    void start();
    return () => {
      watching = false;
      retry.current = undefined;
      unsubscribe();
      persist();
    };
  }, [focused, service, spaceId, workspaceScope]);

  const current = focused && opening?.service === service ? opening : undefined;
  return {
    bot: bot?.service === service ? bot.value : undefined,
    liveConversation: current?.liveConversation,
    history: saved,
    opening: !cacheReady || (focused && (current?.opening ?? true)),
    failed: current?.failed ?? false,
    offline: current?.connection === "disconnected",
    retry: useCallback(() => { retry.current?.(); }, []),
  };
}
