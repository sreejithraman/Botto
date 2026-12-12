import { watchSnapshot, type Bot, type BottoService, type Connection, type Conversation, type Space } from "@botto/core/contract";
import { initialSpace, shelf } from "@botto/core/domain";
import { FakeBottoService } from "@botto/core/fake";
import { router } from "expo-router";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { type NotificationConnection, NotificationsProvider } from "../notifications";
import { applyAppearance, readAppearance } from "../settings/appearance";
import type { SettingsConnectionSource } from "../settings/connection";
import { forgetSpaceDrafts, seedSpaceDrafts } from "../space/drafts";
import { workspaceDirectory } from "../space/workspaceDirectory";
import { attachmentUploadFixture } from "./attachmentUploadFixture";
import { useFreshDraft } from "./freshDraft";
import { createSpaceIconChanges } from "./spaceIconChanges";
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
  readonly error?: string;
}

interface Selection {
  readonly id: string | null;
  readonly moreList?: boolean;
  readonly allowArchived?: boolean;
}

const emptyWorkspace: Workspace = { spaces: [] };

function useShellState(service: BottoService, workspaceScope: string, cacheDirectory = false) {
  const fresh = useFreshDraft(service, workspaceScope);
  const freshLock = fresh.lock;
  const iconChanges = useMemo(() => createSpaceIconChanges(service), [service, workspaceScope]);
  const [attempt, setAttempt] = useState(0);
  const retryWorkspace = useCallback(() => setAttempt((value) => value + 1), []);
  const [loaded, setLoaded] = useState<{ service: BottoService; workspace: Workspace }>();
  const ready = loaded?.service === service;
  const workspace = ready ? loaded.workspace : emptyWorkspace;
  const [selection, setSelection] = useState<Selection>({ id: null });
  const [moreSpaceId, setMoreSpaceId] = useState<string>();
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string>();
  const [pinError, setPinError] = useState<string>();
  const [panelOpen, setPanelOpen] = useState(false);
  const launchPending = useRef(true);
  const mainRequest = useRef<symbol>(undefined);
  const reserved = useRef<BottoService>(undefined);
  const [reservedService, setReservedService] = useState<BottoService>();
  const activeService = useRef<BottoService>(undefined);
  const canOpenSpace = useCallback(() => reserved.current !== service, [service]);
  const opens = useRef(Promise.resolve());
  const navigationRevision = useRef(0);
  const navigationVersion = useCallback(() => navigationRevision.current, []);

  const commitSpace = useCallback((id: string | null, options?: { allowArchived?: boolean; preservePanel?: boolean }) => {
    if (id !== null) {
      mainRequest.current = undefined;
      setOpening(false);
    }
    setSelection({ id, allowArchived: options?.allowArchived });
    if (!options?.preservePanel) setPanelOpen(false);
    setOpenError(undefined);
  }, []);

  const openSpace = useCallback((id: string | null, options?: Parameters<typeof commitSpace>[1]) => {
    launchPending.current = false;
    const previousRevision = navigationVersion();
    navigationRevision.current += 1;
    const operation = freshLock.operation;
    // The repeat tap supersedes earlier navigation and keeps this start current.
    if (id === null && selection.id === null &&
        operation?.kind === "start" && operation.navigationVersion === previousRevision) {
      operation.navigationVersion = navigationRevision.current;
      if (!options?.preservePanel) setPanelOpen(false);
      return;
    }
    commitSpace(id, options);
  }, [commitSpace, freshLock, navigationVersion, selection.id]);

  // Completing a send is not a new navigation intent. A notification queued
  // behind that send may still open its destination after the receipt.
  const openCreatedSpace = useCallback((id: string, startedAt: number) => {
    if (navigationVersion() === startedAt) commitSpace(id, { preservePanel: true });
  }, [commitSpace, navigationVersion]);

  // Notification attachment and the first send both need an exclusive service
  // selection. The ref also stops a reader whose focus update has not rendered.
  const scheduleSelection = useCallback(<Result,>(
    canStart: () => boolean, perform: () => Promise<Result>,
  ) => {
    const operation = opens.current.then(async () => {
      if (!canStart()) return;
      reserved.current = service;
      setReservedService(service);
      try {
        return await perform();
      } finally {
        reserved.current = undefined;
        setReservedService(undefined);
      }
    });
    opens.current = operation.then(() => {}, () => {});
    return operation;
  }, [service]);

  const openMain = useCallback(() => {
    if (mainRequest.current) return;
    const request = Symbol();
    mainRequest.current = request;
    setOpenError(undefined);
    setOpening(true);
    const ownsRequest = () => mainRequest.current === request && activeService.current === service;
    void scheduleSelection(ownsRequest, async () => {
      try {
        await service.selectSpace(null);
      } catch {
        if (ownsRequest()) {
          mainRequest.current = undefined;
          setOpenError("Couldn’t open this Space. Try again.");
        }
      } finally {
        if (ownsRequest() || mainRequest.current === undefined) setOpening(false);
      }
    });
  }, [scheduleSelection, service]);

  const openNotificationSpace = useCallback(async (
    id: string, isCurrent: () => boolean, previousSpaceId: string | null,
  ) => (await scheduleSelection(isCurrent, async () => {
    let committed = false;
    try {
      const opened = await service.selectSpace(id);
      if (!isCurrent() || opened?.spaceId !== id) return false;
      openSpace(id);
      committed = true;
      if (router.canDismiss()) router.dismissAll();
      return true;
    } finally {
      if (!committed && activeService.current === service) {
        try {
          const selected = (await service.snapshot()).selectedSpaceId ?? null;
          if (activeService.current === service && selected !== previousSpaceId && (selected === id || selected === null)) {
            await service.selectSpace(previousSpaceId);
          }
        } catch {
          // The focused reader can reopen its Space once the attachment settles.
        }
      }
    }
  })) ?? false, [openSpace, scheduleSelection, service]);

  const withFreshOpening = useCallback((id: string, isCurrent: () => boolean, send: (opened: Conversation) => Promise<void>) => {
    return scheduleSelection(() => activeService.current === service && isCurrent(), async () => {
      mainRequest.current = undefined;
      const opened = await service.selectSpace(id);
      if (!opened || opened.spaceId !== id) throw new Error("Couldn’t open the new Space.");
      await send(opened);
    });
  }, [scheduleSelection, service]);

  const initialDirectory = useMemo(() => cacheDirectory ? workspaceDirectory.load(workspaceScope) : undefined,
    [cacheDirectory, service, workspaceScope]);
  useEffect(() => {
    activeService.current = service;
    launchPending.current = true;
    setLoaded(initialDirectory && { service, workspace: initialDirectory });
    commitSpace(initialSpace(initialDirectory?.spaces ?? [])?.id ?? null);
    setMoreSpaceId(undefined);
    setOpening(false);
    setPinError(undefined);
    return () => {
      mainRequest.current = undefined;
      activeService.current = undefined;
    };
  }, [commitSpace, initialDirectory, service]);

  useEffect(() => {
    let cached = initialDirectory;
    let stop = watchSnapshot(service, ({ bot, spaces, connection }, change) => {
      if (change && change !== "bot" && change !== "spaces" && change !== "connection") return;
      // A connected directory is authoritative, even when it is empty.
      if (connection.state === "connected") cached = undefined;
      const directory = cached && !spaces.length ? cached : { bot, spaces };
      setLoaded({ service, workspace: { ...directory, connection } });
      if (launchPending.current && !change && directory.spaces.length) {
        commitSpace(initialSpace(directory.spaces)?.id ?? null);
        if (connection.state === "connected") launchPending.current = false;
      }
    }, () => {
      setLoaded({ service, workspace: { ...(cached ?? emptyWorkspace), error: "Couldn’t load Spaces." } });
      // A reconnect can omit unchanged Spaces. Retry the full read before trusting the cache.
      stop = service.subscribe((event) => {
        if (event.type === "connection" && event.connection.state === "connected") retryWorkspace();
      });
    });
    return () => stop();
  }, [attempt, commitSpace, initialDirectory, retryWorkspace, service]);

  const { bot, spaces, connection } = workspace;
  useEffect(() => {
    if (cacheDirectory && connection?.state === "connected") {
      workspaceDirectory.save(workspaceScope, { bot, spaces });
    }
  }, [bot, cacheDirectory, connection?.state, spaces, workspaceScope]);

  const groups = useMemo(() => shelf(workspace.spaces), [workspace.spaces]);
  const tabs = useMemo(() => spaceTabs(workspace.spaces, workspace.bot?.name), [workspace]);
  const activeTab = selection.moreList && tabs.overflow.length ? "more" : tabForSpace(tabs, selection.id);
  const selected = workspace.spaces.find((item) => item.id === selection.id && (!item.isArchived || selection.allowArchived));

  useEffect(() => {
    if (!ready || workspace.connection?.state !== "connected") return;
    if (launchPending.current || (selection.id !== null && !selected)) {
      launchPending.current = false;
      commitSpace(initialSpace(workspace.spaces)?.id ?? null, { preservePanel: true });
    }
  }, [commitSpace, ready, selected, selection.id, workspace.connection?.state, workspace.spaces]);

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
    iconChanges.reset();
    fresh.reset();
    mainRequest.current = undefined;
    setOpening(false);
    setPinError(undefined);
    setMoreSpaceId(undefined);
    openSpace(id);
  }

  return {
    workspace, groups, tabs, activeTab, selected, ready, opening, openError: workspace.error ?? openError, pinError, retryWorkspace,
    connected: workspace.connection?.state === "connected", navigationVersion, openNotificationSpace,
    selectionReserved: reservedService === service, canOpenSpace,
    showMoreList: activeTab === "more" && Boolean(selection.moreList),
    openSpace, openCreatedSpace, openMain, withFreshOpening, openMoreSpace, showMore, selectTab, movePin,
    resetWorkspace,
    panelOpen, setPanelOpen, fresh, iconChanges,
  };
}

interface WorkspaceConnection {
  readonly service: BottoService;
  readonly workspaceScope: string;
  readonly initialDrafts?: ReadonlyMap<string, string>;
  readonly notificationConnection?: NotificationConnection;
  readonly settingsConnection?: SettingsConnectionSource;
}

interface DemoMode {
  readonly isDemo: boolean;
  readonly setDemoMode: (enabled: boolean) => void;
}

const ShellContext = createContext<(ReturnType<typeof useShellState> & WorkspaceConnection & DemoMode) | null>(null);

export function ShellProvider({
  service, workspaceScope, initialDrafts, notificationConnection, settingsConnection, children,
}: PropsWithChildren<WorkspaceConnection>) {
  const shell = useShellState(service, workspaceScope, settingsConnection?.saved?.id === workspaceScope);
  const [demoService] = useState(() => new FakeBottoService({
    seed: "milo",
    replyDelayMs: process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE === "1" &&
      process.env.EXPO_PUBLIC_BOTTO_COMPOSER_FIXTURE === "1" ? 90_000 : undefined,
    waitForAttachmentUpload: process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE === "1"
      ? attachmentUploadFixture(process.env.EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE) : undefined,
  }));
  const demo = useShellState(demoService, demoScope);
  const [isDemo, setIsDemo] = useState(false);
  const activeShell = isDemo ? demo : shell;
  const activeService = isDemo ? demoService : service;

  useEffect(() => { applyAppearance(readAppearance()); }, []);
  useEffect(() => {
    if (initialDrafts) seedSpaceDrafts(workspaceScope, initialDrafts);
  }, [initialDrafts, workspaceScope]);
  function setDemoMode(enabled: boolean) {
    if (enabled === isDemo) return;
    if (enabled) {
      settingsConnection?.onEnterDemo?.();
      shell.setPanelOpen(false);
      demo.resetWorkspace("milo");
      demoService.reset("milo");
    } else {
      demo.setPanelOpen(false);
      forgetSpaceDrafts(demoScope);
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

export function useSpaceSelectionGate() {
  return useContext(ShellContext)?.canOpenSpace;
}
