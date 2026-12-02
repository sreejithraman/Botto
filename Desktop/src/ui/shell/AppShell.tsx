/**
 * Botto's window: the sidebar (a floating rail of pinned Spaces that widens
 * into Home and every Space), the routed screen under a thin toolbar, a
 * Space's floating header, and the window-wide states (loading, can't load,
 * engine down, no bot yet, connection lost).
 */
import {
  createContext,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { DesktopOS } from "../../contract/bridge.ts";
import type { Bot, ServiceSnapshot } from "@botto/core/contract";
import { type BottoService, BottoServiceError, type PinWrite } from "@botto/core/contract";
import { displayTitle } from "@botto/core/domain";
import { activityOf, type BotActivity, type BotLook } from "../avatar/index.ts";
import { ConnectionBanner, EngineProblem } from "../components/Banners.tsx";
import { lookOf } from "../components/BotFace.tsx";
import type { MenuItem } from "../components/Menu.tsx";
import { cx } from "../components/cx.ts";
import { EmptyState, ErrorState, LoadingState } from "../components/States.tsx";
import { ToastProvider, useToast } from "../components/Toast.tsx";
import { Button } from "../components/Button.tsx";
import { SpaceIconPicker } from "../components/SpaceIconPicker.tsx";
import type { ShellCommands } from "./commands.ts";
import type { ShellHistory } from "./history.ts";
import { home, matchPath, pathOf, type Place, type RouteParams, type ScreenRoute, spacePlace } from "./routes.ts";
import { neighbourhood, spaceGroups, type SpaceNeighbourhood } from "@botto/core/presentation";
import { type PinsWritten, Sidebar, type SidebarComponent } from "./Sidebar.tsx";
import { SpaceHeader } from "./SpaceHeader.tsx";
import { usePairedPhone } from "./usePairedPhone.ts";

export interface ShellState {
  readonly snapshot: ServiceSnapshot;
  readonly loaded: boolean;
  readonly error?: string;
}

/** What every screen can read from the shell, through `useShell`. */
export interface Shell {
  readonly service: BottoService;
  readonly snapshot: ServiceSnapshot;
  readonly bot: Bot | undefined;
  readonly botName: string;
  readonly look: BotLook;
  readonly place: Place;
  readonly params: RouteParams;
  readonly spaces: SpaceNeighbourhood;
  readonly go: (place: Place) => void;
  /** The activity the bot shows for a Space, or for the bot as a whole. */
  readonly activity: (spaceId?: string) => BotActivity;
  /** Why the open Space couldn't be opened, if it couldn't, and a way to try again. */
  readonly opening: { readonly failure: string | undefined; readonly retry: () => void };
  /** Opens Change icon for a Space other than Main. */
  readonly changeSpaceIcon: (spaceId: string) => void;
}

const ShellContext = createContext<Shell | undefined>(undefined);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("useShell needs the AppShell.");
  return shell;
}

export interface AppShellProps {
  readonly routes: readonly ScreenRoute[];
  readonly service: BottoService;
  readonly state: ShellState;
  readonly history: ShellHistory;
  /** The sidebar of Home and Spaces. */
  readonly sidebar?: SidebarComponent;
  /** The find-or-start field in the sidebar's foot (W9). ⌘K focuses its first field. */
  readonly sidebarSearch?: ReactNode;
  /** "Create a space" and compose. Without one, a Space is created and opened. */
  readonly onCreateSpace?: () => void;
  /** App-wide toolbar items at its end. */
  readonly toolbarEnd?: ReactNode;
  /**
   * First run, when given: it takes the routed screen's place once the window
   * has loaded and the engine hasn't failed, with the connection banner over it.
   * When it ends, the window lands on Home.
   */
  readonly setup?: ReactNode;
  readonly os: DesktopOS;
  /** Opens Settings, which the engine problem offers since Settings holds the engine's fix. */
  readonly openSettings?: () => void;
  /**
   * Opens pairing as the app menu does, for the bot's menu: a pairing screen
   * already showing makes a fresh code. Without one, the bot's menu goes there.
   */
  readonly openPairing?: () => void;
  /** Reloads the window, for a snapshot that couldn't load. */
  readonly reload?: () => void;
  /** Commands from outside the content, such as the app menu's New Space. */
  readonly commands?: ShellCommands;
  /** Starts with the sidebar open rather than as the rail. */
  readonly sidebarOpen?: boolean;
}

export function AppShell(props: AppShellProps): ReactNode {
  return (
    <ToastProvider>
      <ShellFrame {...props} />
    </ToastProvider>
  );
}

function ShellFrame(props: AppShellProps): ReactNode {
  const { routes, service, state, history, sidebar: SidebarView = Sidebar, sidebarSearch, toolbarEnd, os } = props;
  const { snapshot } = state;
  const address = useSyncExternalStore(history.subscribe, history.path);
  // How many times the person has asked the window for something: any input in it, an app-menu or menu bar
  // command, or a change of place. A Space being made opens only if nothing was asked for since.
  const asked = useRef(0);
  useEffect(() => {
    const ask = () => (asked.current += 1);
    window.addEventListener("pointerdown", ask, true);
    window.addEventListener("keydown", ask, true);
    return () => {
      window.removeEventListener("pointerdown", ask, true);
      window.removeEventListener("keydown", ask, true);
    };
  }, []);
  // The shell's own corrections of the address aren't asks.
  const correcting = useRef(false);
  useEffect(
    () =>
      history.subscribe(() => {
        if (!correcting.current) asked.current += 1;
      }),
    [history],
  );
  const correct = useCallback(
    (path: string) => {
      correcting.current = true;
      try {
        history.replace(path);
      } finally {
        correcting.current = false;
      }
    },
    [history],
  );
  // Leaving first run, however it ends, lands on Home: at once, so nothing acts for the
  // address it began at, and then in the address too.
  const [inFirstRun, setInFirstRun] = useState(Boolean(props.setup));
  if (props.setup && !inFirstRun) setInFirstRun(true);
  const leavingFirstRun = inFirstRun && !props.setup;
  // Before paint, so the address is Home's before anyone can act on the window.
  useLayoutEffect(() => {
    if (!leavingFirstRun) return;
    correct(pathOf(routes, home));
    setInFirstRun(false);
  }, [leavingFirstRun, correct, routes]);
  const path = leavingFirstRun ? pathOf(routes, home) : address;
  const matched = matchPath(routes, path);
  // Each move counts, even to the place already showing: a pick from a sidebar opened for one closes it.
  const [moves, setMoves] = useState(0);
  const go = useCallback(
    (place: Place) => {
      history.push(pathOf(routes, place));
      asked.current += 1;
      setMoves((count) => count + 1);
    },
    [history, routes],
  );

  // A path nothing matches goes Home.
  useEffect(() => {
    if (!matched) correct(pathOf(routes, home));
  }, [matched, correct, routes]);

  const route = matched?.route;
  const params = matched?.params ?? {};
  const spaceId = route?.kind === "space" ? params["spaceId"] : undefined;
  const spaces = useMemo(() => neighbourhood(snapshot.spaces, spaceId), [snapshot.spaces, spaceId]);
  const bot = snapshot.bot;
  const botName = bot?.name ?? "Botto";
  const look = lookOf(bot);

  // The open Space is the service's selection, so its conversation stays live.
  // Every visit selects it again, which also marks it seen. A Space that's gone
  // stays unselected and the screen says so; any other failure is offered again.
  const connected = snapshot.connection.state === "connected";
  const pendingOpen = useRef<{ readonly spaceId: string }>(undefined);
  const [openFailure, setOpenFailure] = useState<{ readonly spaceId: string; readonly message: string }>();
  const open = useCallback(
    (id: string) => {
      if (pendingOpen.current?.spaceId === id) return;
      const attempt = { spaceId: id };
      pendingOpen.current = attempt;
      setOpenFailure(undefined);
      void service
        .selectSpace(id)
        .catch((error: unknown) => {
          if (pendingOpen.current === attempt) setOpenFailure({ spaceId: id, message: error instanceof Error ? error.message : String(error) });
        })
        .finally(() => {
          if (pendingOpen.current === attempt) pendingOpen.current = undefined;
        });
    },
    [service],
  );
  const firstRun = Boolean(props.setup);
  const target = connected && state.loaded && !firstRun ? spaceId : undefined;
  const liveSelection = target !== undefined && snapshot.conversation?.spaceId === target ? snapshot.conversation.selection : undefined;
  // A Space that opened another way (such as Check) supersedes this open and its failure.
  if (liveSelection !== undefined && openFailure) setOpenFailure(undefined);
  useLayoutEffect(() => {
    if (liveSelection !== undefined) pendingOpen.current = undefined;
  }, [liveSelection]);
  useLayoutEffect(() => {
    if (target) open(target);
    return () => {
      // A reply from before leaving or disconnecting belongs to the previous visit.
      pendingOpen.current = undefined;
    };
  }, [target, open]);
  // Something else changed the selection while this Space shows: select it again.
  const selectedSpaceId = snapshot.selectedSpaceId;
  useEffect(() => {
    if (!target || selectedSpaceId === undefined || selectedSpaceId === target) return;
    if (openFailure?.spaceId !== target) open(target);
    // Only a change of selection should prompt this.
  }, [selectedSpaceId]);
  const opening = {
    failure: openFailure && openFailure.spaceId === spaceId ? openFailure.message : undefined,
    retry: () => {
      if (!target) return;
      pendingOpen.current = undefined;
      open(target);
    },
  };

  const activity = useCallback(
    (forSpace?: string): BotActivity => {
      const { connection, conversation } = snapshot;
      if (forSpace === undefined) {
        if (connection.state !== "connected") return activityOf({ connection });
        const live = snapshot.spaces.filter((candidate) => !candidate.isArchived);
        if (live.some((candidate) => candidate.status === "waiting")) return "needsYou";
        return live.some((candidate) => candidate.status === "working") ? "working" : "idle";
      }
      const space = snapshot.spaces.find((candidate) => candidate.id === forSpace);
      return activityOf({
        connection,
        ...(space ? { space } : {}),
        ...(conversation?.spaceId === forSpace ? { conversation } : {}),
      });
    },
    [snapshot],
  );

  // Change icon: one Space's picker at a time, over whatever place shows.
  const [iconSpaceId, setIconSpaceId] = useState<string>();
  const changeSpaceIcon = useCallback((id: string) => setIconSpaceId(id), []);
  const closeIconPicker = useCallback(() => setIconSpaceId(undefined), []);

  const shell: Shell = {
    service,
    snapshot,
    bot,
    botName,
    look,
    place: { route: route?.id ?? "home", params },
    params,
    spaces,
    go,
    activity,
    opening,
    changeSpaceIcon,
  };

  const standsAlone = route?.standsAlone === true;
  const blocking = windowState(props, look, botName, standsAlone);
  const isBlocked = Boolean(blocking);
  const showsSetup = isBlocked && blocking === props.setup;
  // First run holds the window, unless a route that stands alone shows over an engine that can't start.
  const firstRunHolds = firstRun && !(standsAlone && !isBlocked);

  const title = route ? route.title(params, snapshot) : "Botto";
  // The window is named for the place it shows; first run and a window-wide state show none.
  useEffect(() => {
    document.title = firstRunHolds || isBlocked || route?.kind === "home" || !route ? "Botto" : `${title} – Botto`;
  }, [title, route, firstRunHolds, isBlocked]);

  // The sidebar: the rail, or open. Opened by ⌘K, or for the bot's menu, it is
  // open for one pick and closes again once a place is picked, even the one
  // showing, or focus leaves it.
  const [side, setSide] = useState({ open: props.sidebarOpen ?? false, transient: false, botMenu: false });
  const openSide = useCallback((options?: { readonly transient?: boolean; readonly withBotMenu?: boolean }) => {
    setSide((now) => ({
      open: true,
      transient: now.open ? now.transient : Boolean(options?.transient),
      botMenu: Boolean(options?.withBotMenu),
    }));
  }, []);
  const closeSide = useCallback(() => setSide({ open: false, transient: false, botMenu: false }), []);
  const toggleSide = useCallback(() => (side.open ? closeSide() : openSide()), [side.open, closeSide, openSide]);
  const findSpace = useCallback(() => {
    openSide({ transient: true });
    // Once the foot has unfolded, its field can take focus.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".b-sidebar__search input, .b-sidebar__search textarea")?.focus());
  }, [openSide]);
  useEffect(() => {
    if (side.transient) closeSide();
    // A move closes it: a pick, the same place picked again, or back and forward.
  }, [path, moves]);

  // Keyboard: ⇧⌘H goes Home; ⌘[ and ⌘] go back and forward; ⌘1–9 open the
  // Main Space and pinned Spaces, in the rail's order; ⌃Tab and ⌃⇧Tab walk
  // every Space; ⌃⌘S shows or hides the sidebar; ⌘K opens it to find a Space.
  const holds = firstRunHolds || isBlocked;
  // Swapped as the window changes, before it paints: a key pressed the moment a place shows meets the listener
  // for that place, never one left from the moment before, such as while the window was still blocked.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // First run, a window-wide state, and a modal sheet or dialog keep the place behind them still.
      if (holds || document.querySelector("dialog[open]:modal")) return;
      const sideKey = os === "darwin" ? event.ctrlKey && event.metaKey && !event.shiftKey : event.ctrlKey && event.shiftKey && !event.metaKey;
      if (sideKey && !event.altKey && event.code === "KeyS") {
        toggleSide();
        event.preventDefault();
        return;
      }
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key === "Tab") {
        const { order, index } = spaces;
        if (order.length === 0) return;
        const step = event.shiftKey ? -1 : 1;
        const at = index < 0 ? (step > 0 ? 0 : order.length - 1) : (index + step + order.length) % order.length;
        go(spacePlace(order[at]!.id));
        event.preventDefault();
        return;
      }
      const command = os === "darwin" ? event.metaKey : event.ctrlKey;
      if (!command || event.altKey) return;
      const digit = /^Digit([1-9])$/u.exec(event.code)?.[1];
      if (event.shiftKey && event.key.toLowerCase() === "h") go(home);
      else if (!event.shiftKey && event.key === "[") history.back();
      else if (!event.shiftKey && event.key === "]") history.forward();
      else if (!event.shiftKey && digit) {
        const space = spaces.pinned[Number(digit) - 1];
        if (!space) return;
        go(spacePlace(space.id));
      } else if (!event.shiftKey && event.key.toLowerCase() === "k") findSpace();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, history, os, holds, spaces, toggleSide, findSpace]);

  // "Create a space" and compose: the app's own flow, or create one and open it.
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const createSpace =
    props.onCreateSpace ??
    (() => {
      setCreating(true);
      // The new Space opens only if nothing was asked for meanwhile, such as pairing from the menu bar or
      // Back, and nothing holds the window: a sheet's draft or a window-wide problem. Otherwise it waits in the sidebar.
      const from = asked.current;
      service
        .createSpace()
        .then(
          (space) => {
            if (asked.current !== from || holdsNow.current || document.querySelector("dialog[open]:modal")) return;
            go(spacePlace(space.id));
          },
          (error: unknown) =>
            toast.show(
              error instanceof BottoServiceError && error.code === "uncertain"
                ? "A new Space may have been made. Check the sidebar before making another."
                : "Couldn’t create a Space.",
            ),
        )
        .finally(() => setCreating(false));
    });
  // The app menu's New Space (⌘N) does what the sidebar's compose does, while a place shows and none is being made.
  // One that arrives while the window is still opening (the menu opened it, or it reloaded) waits for the first
  // place; if the window opens on anything else, such as first run or a problem, it's dropped.
  const windowOpening = isValidElement(blocking) && blocking.type === LoadingState;
  const ready = !holds && !creating;
  const holdsNow = useRef(holds);
  holdsNow.current = holds;
  const newSpace = useRef({ ready, windowOpening, run: createSpace });
  newSpace.current = { ready, windowOpening, run: createSpace };
  // A New Space waiting for the window to open, as the count of asks when it came: anything asked for since wins.
  const newSpaceWaits = useRef<number>(undefined);
  const { commands } = props;
  useEffect(
    () =>
      commands?.listen((command) => {
        if (command === "asked") asked.current += 1;
        if (command !== "new-space") return;
        if (newSpace.current.ready) newSpace.current.run();
        else if (newSpace.current.windowOpening) newSpaceWaits.current = asked.current;
      }),
    [commands],
  );
  useEffect(() => {
    if (newSpaceWaits.current === undefined || windowOpening) return;
    const waitedFrom = newSpaceWaits.current;
    newSpaceWaits.current = undefined;
    if (ready && asked.current === waitedFrom) createSpace();
    // Runs when the window has finished opening; `createSpace` is fresh each render.
  }, [windowOpening, ready]);
  // A failure says so in a toast, and resolves with nothing written.
  // With the pins as the service shows them once it answers, which is once they show its keys, unless a later
  // change has moved them on since.
  const pinWrites = (written: Promise<readonly PinWrite[]>, uncertain: string, failed: string): Promise<PinsWritten | undefined> =>
    written.then(
      async (writes) => ({ writes, pinned: writes.length === 0 ? [] : spaceGroups((await service.snapshot()).spaces).pinned }),
      (error: unknown) => {
        toast.show(error instanceof BottoServiceError && error.code === "uncertain" ? uncertain : failed);
        return undefined;
      },
    )
    // Written, but the pins couldn't be read back: nothing is said.
    .catch(() => undefined);
  const movePinned = (movedId: string, before: string | undefined) =>
    pinWrites(
      service.movePinnedSpace(movedId, before === undefined ? {} : { before }),
      "That move may not have gone through. Check the order before moving it again.",
      "Couldn’t move that Space.",
    );
  const pinAt = (spaceId: string, before: string | undefined) =>
    pinWrites(
      service.setSpacePinned(spaceId, true, before === undefined ? {} : { before }),
      "That Space may not have been pinned. Check the sidebar before pinning it again.",
      "Couldn’t pin that Space.",
    );
  const settings = routes.find((candidate) => candidate.id === "settings");
  const { openPairing } = props;
  // Once a phone is paired, the bot menu's pairing item offers another (W31-F2).
  const pairedPhone = usePairedPhone(service, connected);
  const botMenuShown = useCallback(() => setSide((now) => (now.botMenu ? { ...now, botMenu: false } : now)), []);
  // The bot's own menu, on its entry in the sidebar: the places about the bot that screens have registered.
  const botMenu: MenuItem[] = [
    { id: "bot", label: `${botName}’s page` },
    { id: "pair", label: pairedPhone ? "Pair Another Phone…" : "Pair a Phone…" },
    { id: "settings", label: "Settings…" },
  ]
    .filter((entry) => routes.some((candidate) => candidate.id === entry.id))
    .map((entry) => ({
      ...entry,
      onSelect: () => {
        if (entry.id !== "pair" || !openPairing) return go({ route: entry.id, params: {} });
        openPairing();
        // A pick from a sidebar opened for one closes it, even when pairing makes a fresh code in place.
        setMoves((count) => count + 1);
      },
    }));

  // After moving to another place, start keyboard focus in its content.
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(path);
  useEffect(() => {
    if (path === firstPath.current) return;
    firstPath.current = "";
    main.current?.focus({ preventScroll: true });
  }, [path]);

  // A window-wide problem closes any sheet or dialog in the screen it covers, so the
  // problem's own buttons work; when it clears, focus returns to the screen.
  const shellWindow = useRef<HTMLDivElement>(null);
  const coveredScreen = useRef(false);
  const shownOnce = useRef(false);
  useEffect(() => {
    if (isBlocked) {
      // Leaving first run, too, starts the keyboard in the screen it opens on, even
      // when another window-wide state came between.
      coveredScreen.current ||= shownOnce.current || showsSetup;
      shellWindow.current?.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close());
      return;
    }
    if (coveredScreen.current) main.current?.focus({ preventScroll: true });
    coveredScreen.current = false;
    shownOnce.current = true;
  }, [isBlocked, showsSetup]);
  // The routed screen stays mounted under a window-wide problem, so what it holds
  // (a draft, an open form) is still there when the problem clears.
  const hasContent = Boolean(bot) || snapshot.spaces.length > 0;
  // First run comes before any screen: nothing behind it may act for a bot that isn't set up.
  // A route that stands alone shows whenever no window-wide state covers it.
  const routed = state.loaded && !state.error && (standsAlone ? !blocking : hasContent && !props.setup);
  const atHome = route?.kind === "home";
  const room = route?.kind === "space";
  // The Space showing, archived ones included: the sidebar lists only live Spaces, but an archived one still opens.
  const current = room ? snapshot.spaces.find((space) => space.id === spaceId) : undefined;
  const roomActivity = room ? activity(spaceId) : undefined;
  const roomTitle = current ? displayTitle(current) : title;
  const engineDown = snapshot.engine.state === "stopped" || snapshot.engine.state === "starting";
  // A route that stands alone over a failed engine says so itself, with the fix; reconnecting can't help.
  const showsBanner =
    (!blocking || showsSetup) && !connected && hasContent && !(standsAlone && snapshot.engine.state === "failed");

  return (
    <ShellContext.Provider value={shell}>
      <div ref={shellWindow} className={cx("b-shell", `b-shell--${os}`, isBlocked && "b-shell--bare", routed && !isBlocked && (side.open ? "has-sidebar" : "has-rail"))}>
        <div className="b-shell__drag" aria-hidden="true" />
        {routed && (
          <SidebarView
            hidden={isBlocked}
            open={side.open}
            onToggle={toggleSide}
            onOpen={(options) => openSide({ transient: true, ...options })}
            onClose={closeSide}
            {...(side.transient ? { onLeave: closeSide } : {})}
            botMenuRequested={side.botMenu}
            onBotMenuShown={botMenuShown}
            spaces={spaces}
            atHome={atHome}
            go={go}
            botName={botName}
            look={look}
            activity={activity}
            os={os}
            search={sidebarSearch}
            onCreateSpace={createSpace}
            creating={creating}
            {...(settings
              ? { onSettings: () => go({ route: settings.id, params: {} }), atSettings: route?.id === settings.id }
              : {})}
            onMovePinned={movePinned}
            onPinAt={pinAt}
            botMenu={botMenu}
          />
        )}
        <div className={cx("b-shell__content", room && "is-space")}>
          <header className={cx("b-toolbar", isBlocked && "b-toolbar--bare")}>
            {!blocking && <div className="b-toolbar__end">{toolbarEnd}</div>}
          </header>
          {showsBanner && (
            <div className="b-shell__banner">
              <Reconnect service={service} look={look} botName={botName} snapshot={snapshot} engineDown={engineDown} />
            </div>
          )}
          {routed && (
            <main
              ref={(element) => {
                if (!blocking) main.current = element;
              }}
              tabIndex={-1}
              hidden={isBlocked}
              inert={isBlocked}
              className={cx("b-shell__main", "b-scroll", room && "b-shell__main--space", showsBanner && "has-banner")}
              aria-label={room ? roomTitle : title}
            >
              {room && current && (
                <SpaceHeader
                  look={look}
                  activity={roomActivity ?? "idle"}
                  title={roomTitle}
                  space={current}
                  onChangeIcon={() => changeSpaceIcon(current.id)}
                />
              )}
              {route?.render(params)}
            </main>
          )}
          {blocking && (
            <main className="b-shell__main b-shell__main--center" aria-label={botName} ref={main} tabIndex={-1}>
              {blocking}
            </main>
          )}
        </div>
        <SpaceIconPicker
          service={service}
          space={snapshot.spaces.find((candidate) => candidate.id === iconSpaceId)}
          open={iconSpaceId !== undefined}
          onClose={closeIconPicker}
          botName={botName}
        />
      </div>
    </ShellContext.Provider>
  );
}

/** The banner while the connection is down: reconnect, or start an engine that has stopped. */
function Reconnect(props: {
  service: BottoService;
  look: BotLook;
  botName: string;
  snapshot: ServiceSnapshot;
  engineDown: boolean;
}): ReactNode {
  const { service, look, botName, snapshot, engineDown } = props;
  const [trying, setTrying] = useState(false);
  const [problem, setProblem] = useState<string>();
  const attempt = () => {
    setTrying(true);
    setProblem(undefined);
    void (engineDown ? service.startEngine() : service.connect())
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => setTrying(false));
  };
  return (
    <ConnectionBanner
      look={look}
      botName={botName}
      state={
        trying || snapshot.connection.state === "connecting" || snapshot.engine.state === "starting"
          ? "connecting"
          : snapshot.engine.state === "stopped"
            ? "stopped"
            : "disconnected"
      }
      problem={problem}
      onReconnect={attempt}
    />
  );
}

/** A state that takes the whole window, or undefined when the routed screen shows. */
function windowState(props: AppShellProps, look: BotLook, botName: string, standsAlone: boolean): ReactNode {
  const { state, service, setup, reload, openSettings } = props;
  const { snapshot } = state;
  if (state.error) {
    return (
      <ErrorState
        look={look}
        title="Botto couldn’t open"
        headingLevel={1}
        actions={
          reload && (
            <Button variant="primary" size="large" onClick={reload}>
              Try again
            </Button>
          )
        }
      >
        <p>{state.error}</p>
      </ErrorState>
    );
  }
  if (!state.loaded) return <LoadingState label="Opening Botto…" fill />;
  const hasContent = Boolean(snapshot.bot) || snapshot.spaces.length > 0;
  const engine = snapshot.engine.state;
  const engineDown = engine === "failed" || (engine === "stopped" && !hasContent);
  // Standing alone, a route shows over an engine that won't run: it holds that fix.
  if (standsAlone && engineDown) return undefined;
  if (engineDown) {
    return <EngineRetry service={service} look={look} botName={botName} snapshot={snapshot} openSettings={openSettings} />;
  }
  // First run still owns the window while it runs.
  if (setup) return setup;
  if (standsAlone) return undefined;
  if (!hasContent && snapshot.connection.state !== "connected") {
    return <LoadingState label={engine === "starting" ? `Starting ${botName}…` : `Connecting to ${botName}…`} fill />;
  }
  if (!snapshot.bot && snapshot.connection.state === "connected") {
    return (
      <EmptyState look={look} title="No bot yet" headingLevel={2}>
        <p>Setting up a bot arrives with first run.</p>
      </EmptyState>
    );
  }
  return undefined;
}

function EngineRetry(props: {
  service: BottoService;
  look: BotLook;
  botName: string;
  snapshot: ServiceSnapshot;
  openSettings: (() => void) | undefined;
}): ReactNode {
  const { service, look, botName, snapshot, openSettings } = props;
  const [retrying, setRetrying] = useState(false);
  const { state, reason, portHolder } = snapshot.engine;
  const stopped = state === "stopped";
  // W2-F5: an engine an earlier run left behind after a crash holds the port. Botto may stop
  // that one, and only that one; anything else holding the port is the person's to quit.
  const leftover = !stopped && portHolder?.kind === "leftoverEngine";
  const words = stopped
    ? { title: `${botName} isn’t running`, reason: "Start it to pick up where you left off.", retry: "Start" }
    : leftover
      ? {
          title: `${botName} is still running from before`,
          reason: `${reason ?? "An engine from an earlier Botto run is still using its port."} Stop it and start again; nothing in ${botName} is lost.`,
          retry: "Stop it and start again",
        }
      : portHolder
        ? { title: undefined, reason: `${reason ?? "Another app is using Botto’s port."} Quit it, then try again.`, retry: undefined }
        : { title: undefined, reason, retry: undefined };
  return (
    <EngineProblem
      look={look}
      botName={botName}
      title={words.title}
      reason={words.reason}
      retryLabel={words.retry}
      retrying={retrying || state === "starting"}
      onRetry={() => {
        setRetrying(true);
        void service
          .startEngine(leftover ? { stopLeftover: true } : undefined)
          .catch(() => {})
          .finally(() => setRetrying(false));
      }}
      // An engine that couldn't start is fixed in Settings: its t3, its log. A stopped one just starts.
      {...(openSettings && !stopped ? { onOpenSettings: openSettings } : {})}
      loadDetails={() => service.engineLog()}
    />
  );
}
