import type { Bot, BottoService, Connection, Conversation, Space } from "@botto/core/contract";
import { initialSpace, shelf } from "@botto/core/domain";
import { router } from "expo-router";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { type NotificationConnection, NotificationsProvider } from "../notifications";
import { type SpaceTabName, spaceTabs, tabForSpace } from "./spaceTabs";

const wideShellWidth = 600;

export function useWideShell() {
  const { width } = useWindowDimensions();
  return Platform.OS === "ios" && Platform.isPad && width >= wideShellWidth;
}

interface Workspace {
  readonly spaces: readonly Space[];
  readonly bot?: Bot;
}

interface Selection {
  readonly id: string | null;
  readonly moreList?: boolean;
}

const emptyWorkspace: Workspace = { spaces: [] };

function useShellState(service: BottoService) {
  const [workspace, setWorkspace] = useState(emptyWorkspace);
  const [loadedService, setLoadedService] = useState<BottoService>();
  const ready = loadedService === service;
  const [connection, setConnection] = useState<Connection["state"]>("disconnected");
  const [selection, setSelection] = useState<Selection>({ id: null });
  const [moreSpaceId, setMoreSpaceId] = useState<string>();
  const [conversation, setConversation] = useState<Conversation>();
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string>();
  const [pinError, setPinError] = useState<string>();
  const [panelOpen, setPanelOpen] = useState(false);
  const [drafts, setDrafts] = useState(new Map<string | null, string>());
  const request = useRef<{ id: string | null } | undefined>(undefined);
  const opens = useRef(Promise.resolve());
  const navigationRevision = useRef(0);
  const navigationVersion = useCallback(() => navigationRevision.current, []);

  const commitSpace = useCallback((id: string | null) => {
    setSelection({ id });
    setPanelOpen(false);
    setOpenError(undefined);
  }, []);

  const openSpace = useCallback((id: string | null) => {
    navigationRevision.current += 1;
    commitSpace(id);
  }, [commitSpace]);

  // The demo reader uses this queue above the native tab host. The shared
  // Space screen takes over conversation loading when it replaces the demo.
  const openConversation = useCallback((id: string | null) => {
    if (request.current?.id === id) return;
    const next = { id };
    request.current = next;
    setOpenError(undefined);
    setOpening(true);
    // The service has one selected conversation. Serialize writes to it and
    // skip intermediate taps when a newer one is already queued.
    opens.current = opens.current.then(async () => {
      if (request.current !== next) return;
      try {
        const opened = await service.selectSpace(id);
        if (id !== null && opened?.spaceId !== id) throw new Error("Missing conversation");
        if (request.current === next) setConversation(opened ?? undefined);
      } catch {
        if (request.current === next) {
          request.current = undefined;
          setOpenError("Couldn’t open this Space. Try again.");
        }
      } finally {
        if (request.current === next || request.current === undefined) setOpening(false);
      }
    });
  }, [service]);

  const openNotificationSpace = useCallback((id: string, isCurrent: () => boolean) => {
    const open = opens.current.then(async () => {
      if (!isCurrent()) return false;
      const previous = request.current;
      try {
        const opened = await service.selectSpace(id);
        if (!isCurrent() || opened?.spaceId !== id) return false;
        request.current = { id };
        setConversation(opened);
        setOpening(false);
        commitSpace(id);
        if (router.canDismiss()) router.dismissAll();
        return true;
      } finally {
        // The service may have switched before the tap lost authority. Restore the
        // visible conversation unless the user has already queued another open.
        if (previous && request.current === previous) {
          request.current = undefined;
          openConversation(previous.id);
        }
      }
    });
    opens.current = open.then(() => {}, () => {});
    return open;
  }, [commitSpace, openConversation, service]);

  useEffect(() => {
    let active = true;
    // A snapshot can arrive after a subscription update. Keep the newer
    // projection for each of the fields the shell displays.
    const changed = new Set<"spaces" | "bot" | "conversation" | "connection">();
    const unsubscribe = service.subscribe((event) => {
      switch (event.type) {
        case "connection":
          changed.add("connection");
          setConnection(event.connection.state);
          break;
        case "spaces":
          changed.add("spaces");
          setWorkspace((current) => ({ ...current, spaces: event.spaces }));
          break;
        case "bot":
          changed.add("bot");
          setWorkspace((current) => ({ ...current, bot: event.bot ?? undefined }));
          break;
        case "conversation":
          changed.add("conversation");
          if (event.conversation.spaceId === request.current?.id) setConversation(event.conversation);
          break;
      }
    });
    void service.snapshot().then((snapshot) => {
      if (!active) return;
      if (!changed.has("connection")) setConnection(snapshot.connection.state);
      const initial = initialSpace(snapshot.spaces);
      setWorkspace((current) => ({
        spaces: changed.has("spaces") ? current.spaces : snapshot.spaces,
        bot: changed.has("bot") ? current.bot : snapshot.bot,
      }));
      if (initial) {
        commitSpace(initial.id);
        if (snapshot.conversation?.spaceId === initial.id && !changed.has("conversation")) {
          request.current = { id: initial.id };
          setConversation(snapshot.conversation);
        }
      }
      setLoadedService(service);
    }, () => {
      if (!active) return;
      setOpenError("Couldn’t load Spaces.");
      setLoadedService(service);
    });
    return () => {
      active = false;
      request.current = undefined;
      unsubscribe();
    };
  }, [commitSpace, service]);

  const groups = useMemo(() => shelf(workspace.spaces), [workspace.spaces]);
  const tabs = useMemo(() => spaceTabs(workspace.spaces, workspace.bot?.name), [workspace]);
  const activeTab = selection.moreList && tabs.overflow.length ? "more" : tabForSpace(tabs, selection.id);
  const selected = workspace.spaces.find((item) => item.id === selection.id && !item.isArchived);

  useEffect(() => {
    if (ready && selection.id !== null && !selected) commitSpace(initialSpace(workspace.spaces)?.id ?? null);
  }, [commitSpace, ready, selected, selection.id, workspace.spaces]);

  function showMore() {
    navigationRevision.current += 1;
    setMoreSpaceId(undefined);
    setSelection((current) => ({ ...current, moreList: true }));
  }

  function openMoreSpace(id: string) {
    setMoreSpaceId(id);
    openSpace(id);
  }

  function selectTab(name: SpaceTabName) {
    if (name === "more") {
      if (moreSpaceId && tabs.overflow.some(({ id }) => id === moreSpaceId)) openSpace(moreSpaceId);
      else showMore();
      return;
    }
    const slot = tabs.slots.find((item) => item.name === name && !item.hidden);
    if (slot) openSpace(slot.space?.id ?? null);
  }

  async function togglePin(item: Space) {
    setPinError(undefined);
    try {
      await service.setSpacePinned(item.id, !item.isPinned);
    } catch {
      setPinError("Couldn’t update this pin. Check Pinned before trying again.");
    }
  }

  async function movePin(id: string, before?: string) {
    if (!groups.pinned.some((item) => item.id === id)) return;
    const neighbour = groups.pinned.some((item) => item.id === before) ? before : undefined;
    setPinError(undefined);
    try {
      await service.movePinnedSpace(id, { before: neighbour });
    } catch {
      setPinError("Couldn’t move this pin. Check Pinned before trying again.");
    }
  }

  return {
    workspace, groups, tabs, activeTab, selected, ready, opening, openError, pinError,
    connected: connection === "connected", navigationVersion, openNotificationSpace,
    conversation: conversation?.spaceId === selection.id ? conversation : undefined,
    showMoreList: activeTab === "more" && Boolean(selection.moreList),
    openSpace, openConversation, openMoreSpace, showMore, selectTab, togglePin, movePin,
    panelOpen, setPanelOpen,
    draft: drafts.get(selection.id) ?? "",
    setDraft: (text: string) => setDrafts((current) => new Map(current).set(selection.id, text)),
  };
}

interface WorkspaceConnection {
  readonly service: BottoService;
  readonly workspaceScope: string;
  readonly notificationConnection?: NotificationConnection;
}

const ShellContext = createContext<(ReturnType<typeof useShellState> & WorkspaceConnection) | null>(null);

export function ShellProvider({ service, workspaceScope, notificationConnection, children }: PropsWithChildren<WorkspaceConnection>) {
  const shell = useShellState(service);
  return (
    <ShellContext value={{ ...shell, service, workspaceScope }}>
      <NotificationsProvider connection={notificationConnection} workspace={{
        service,
        ready: shell.ready && shell.connected,
        navigationVersion: shell.navigationVersion,
        open: shell.openNotificationSpace,
      }}>
        {children}
      </NotificationsProvider>
    </ShellContext>
  );
}

export function useShell() {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("The Spaces shell needs a service.");
  return shell;
}
