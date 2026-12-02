import type { Bot, BottoService, Connection, Conversation, Space } from "@botto/core/contract";
import { initialSpace, shelf } from "@botto/core/domain";
import { FakeBottoService } from "@botto/core/fake";
import { router } from "expo-router";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { type NotificationConnection, NotificationsProvider } from "../notifications";
import { applyAppearance, readAppearance } from "../settings/appearance";
import type { SettingsConnectionSource } from "../settings/connection";
import { useFreshDraft } from "./freshDraft";
import { type SpaceTabName, spaceTabs, tabForSpace } from "./spaceTabs";

const wideShellWidth = 600;
const demoScope = "demo:milo";

export function useWideShell() {
  const { width } = useWindowDimensions();
  return Platform.OS === "ios" && Platform.isPad && width >= wideShellWidth;
}

interface Workspace {
  readonly spaces: readonly Space[];
  readonly bot?: Bot;
  readonly connection?: Connection;
}

interface Selection {
  readonly id: string | null;
  readonly moreList?: boolean;
  readonly allowArchived?: boolean;
}

const emptyWorkspace: Workspace = { spaces: [] };

function useShellState(service: BottoService, workspaceScope: string) {
  const fresh = useFreshDraft(service, workspaceScope);
  const [workspace, setWorkspace] = useState(emptyWorkspace);
  const [loadedService, setLoadedService] = useState<BottoService>();
  const ready = loadedService === service;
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

  const commitSpace = useCallback((id: string | null, options?: { allowArchived?: boolean; preservePanel?: boolean }) => {
    setSelection({ id, allowArchived: options?.allowArchived });
    if (!options?.preservePanel) setPanelOpen(false);
    setOpenError(undefined);
  }, []);

  const openSpace = useCallback((id: string | null, options?: Parameters<typeof commitSpace>[1]) => {
    navigationRevision.current += 1;
    commitSpace(id, options);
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

  const withFreshOpening = useCallback((id: string, send: (opened: Conversation) => Promise<void>) => {
    // Any previous opening is stale once the service selects the fresh Space.
    // Subsequent navigation queues behind the first message.
    request.current = undefined;
    const sent = opens.current.then(async () => {
      const opened = await service.selectSpace(id);
      if (!opened || opened.spaceId !== id) throw new Error("Couldn’t open the new Space.");
      await send(opened);
    });
    opens.current = sent.catch(() => {});
    return sent;
  }, [service]);

  useEffect(() => {
    let active = true;
    // A snapshot can arrive after a subscription update. Keep the newer
    // projection for each of the fields the shell displays.
    const changed = new Set<"spaces" | "bot" | "conversation" | "connection">();
    const unsubscribe = service.subscribe((event) => {
      switch (event.type) {
        case "spaces":
          changed.add("spaces");
          setWorkspace((current) => ({ ...current, spaces: event.spaces }));
          break;
        case "bot":
          changed.add("bot");
          setWorkspace((current) => ({ ...current, bot: event.bot ?? undefined }));
          break;
        case "connection":
          changed.add("connection");
          setWorkspace((current) => ({ ...current, connection: event.connection }));
          break;
        case "conversation":
          changed.add("conversation");
          if (event.conversation.spaceId === request.current?.id) setConversation(event.conversation);
          break;
      }
    });
    void service.snapshot().then((snapshot) => {
      if (!active) return;
      const initial = initialSpace(snapshot.spaces);
      setWorkspace((current) => ({
        spaces: changed.has("spaces") ? current.spaces : snapshot.spaces,
        bot: changed.has("bot") ? current.bot : snapshot.bot,
        connection: changed.has("connection") ? current.connection : snapshot.connection,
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
  const selected = workspace.spaces.find((item) => item.id === selection.id && (!item.isArchived || selection.allowArchived));

  useEffect(() => {
    if (ready && selection.id !== null && !selected) {
      commitSpace(initialSpace(workspace.spaces)?.id ?? null, { preservePanel: true });
    }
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

  function resetWorkspace(id: string) {
    fresh.reset();
    request.current = undefined;
    setConversation(undefined);
    setOpening(false);
    setPinError(undefined);
    setMoreSpaceId(undefined);
    setDrafts(new Map());
    openSpace(id);
  }

  return {
    workspace, groups, tabs, activeTab, selected, ready, opening, openError, pinError,
    connected: workspace.connection?.state === "connected", navigationVersion, openNotificationSpace,
    conversation: conversation?.spaceId === selection.id ? conversation : undefined,
    showMoreList: activeTab === "more" && Boolean(selection.moreList),
    openSpace, openConversation, withFreshOpening, openMoreSpace, showMore, selectTab, movePin,
    resetWorkspace,
    panelOpen, setPanelOpen, fresh,
    draft: drafts.get(selection.id) ?? "",
    setDraft: (text: string, id = selection.id) => setDrafts((current) => new Map(current).set(id, text)),
  };
}

interface WorkspaceConnection {
  readonly service: BottoService;
  readonly workspaceScope: string;
  readonly notificationConnection?: NotificationConnection;
  readonly settingsConnection?: SettingsConnectionSource;
}

interface DemoMode {
  readonly isDemo: boolean;
  readonly setDemoMode: (enabled: boolean) => void;
}

const ShellContext = createContext<(ReturnType<typeof useShellState> & WorkspaceConnection & DemoMode) | null>(null);

export function ShellProvider({ service, workspaceScope, notificationConnection, settingsConnection, children }: PropsWithChildren<WorkspaceConnection>) {
  const shell = useShellState(service, workspaceScope);
  const [demoService] = useState(() => new FakeBottoService({ seed: "milo" }));
  const demo = useShellState(demoService, demoScope);
  const [isDemo, setIsDemo] = useState(false);
  const activeShell = isDemo ? demo : shell;
  const activeService = isDemo ? demoService : service;

  useEffect(() => { applyAppearance(readAppearance()); }, []);

  function setDemoMode(enabled: boolean) {
    if (enabled === isDemo) return;
    if (enabled) {
      settingsConnection?.onEnterDemo?.();
      shell.setPanelOpen(false);
      demo.resetWorkspace("milo");
      demoService.reset("milo");
    } else {
      demo.setPanelOpen(false);
    }
    setIsDemo(enabled);
  }

  return (
    <ShellContext value={{
      ...activeShell,
      service: activeService,
      workspaceScope: isDemo ? demoScope : workspaceScope,
      isDemo, setDemoMode, settingsConnection,
    }}>
      <NotificationsProvider connection={isDemo ? undefined : notificationConnection} workspace={{
        service: activeService,
        ready: !isDemo && activeShell.ready && activeShell.connected,
        navigationVersion: activeShell.navigationVersion,
        open: activeShell.openNotificationSpace,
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
