/**
 * Botto's window: the toolbar (Home, the switcher slot, the open Space's face
 * and title, app-wide items), the window-wide states (loading, can't load,
 * engine down, no bot yet, connection lost), and the routed screen.
 */
import {
  createContext,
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
import type { Bot, ServiceSnapshot } from "../../contract/model.ts";
import type { BottoService } from "../../contract/service.ts";
import { activityOf, type BotActivity, type BotLook } from "../avatar/index.ts";
import { ConnectionBanner, EngineProblem } from "../components/Banners.tsx";
import { activityWords, BotFace, lookOf } from "../components/BotFace.tsx";
import { cx } from "../components/cx.ts";
import { Count } from "../components/Marks.tsx";
import { EmptyState, ErrorState, LoadingState } from "../components/States.tsx";
import { ToastProvider } from "../components/Toast.tsx";
import { Button } from "../components/Button.tsx";
import { Icon } from "../icons.tsx";
import type { ShellHistory } from "./history.ts";
import { home, matchPath, pathOf, type Place, type RouteParams, type ScreenRoute } from "./routes.ts";
import { neighbourhood, spaceTitle, type SpaceNeighbourhood } from "./spaces.ts";
import { PlainSwitcher, type SwitcherComponent } from "./switcher.tsx";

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
  /** The Space switcher in the toolbar's slot. */
  readonly switcher?: SwitcherComponent;
  /** App-wide toolbar items at its end, such as search and the phone. */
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
  /** Reloads the window, for a snapshot that couldn't load. */
  readonly reload?: () => void;
}

export function AppShell(props: AppShellProps): ReactNode {
  return (
    <ToastProvider>
      <ShellFrame {...props} />
    </ToastProvider>
  );
}

function ShellFrame(props: AppShellProps): ReactNode {
  const { routes, service, state, history, switcher: Switcher = PlainSwitcher, toolbarEnd, os } = props;
  const { snapshot } = state;
  const address = useSyncExternalStore(history.subscribe, history.path);
  // Leaving first run, however it ends, lands on Home: at once, so nothing acts for the
  // address it began at, and then in the address too.
  const [inFirstRun, setInFirstRun] = useState(Boolean(props.setup));
  if (props.setup && !inFirstRun) setInFirstRun(true);
  const leavingFirstRun = inFirstRun && !props.setup;
  // Before paint, so the address is Home's before anyone can act on the window.
  useLayoutEffect(() => {
    if (!leavingFirstRun) return;
    history.replace(pathOf(routes, home));
    setInFirstRun(false);
  }, [leavingFirstRun, history, routes]);
  const path = leavingFirstRun ? pathOf(routes, home) : address;
  const matched = matchPath(routes, path);
  const go = useCallback((place: Place) => history.push(pathOf(routes, place)), [history, routes]);

  // A path nothing matches goes Home.
  useEffect(() => {
    if (!matched) history.replace(pathOf(routes, home));
  }, [matched, history, routes]);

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
  };

  const standsAlone = route?.standsAlone === true;
  const blocking = windowState(props, look, botName, standsAlone);
  const isBlocked = Boolean(blocking);
  const showsSetup = isBlocked && blocking === props.setup;
  // First run holds the window, unless a route that stands alone shows over an engine that can't start.
  const firstRunHolds = firstRun && !(standsAlone && !isBlocked);

  const title = route ? route.title(params, snapshot) : "Botto";
  useEffect(() => {
    document.title = firstRunHolds || route?.kind === "home" || !route ? "Botto" : `${title} – Botto`;
  }, [title, route, firstRunHolds]);

  // Keyboard: ⇧⌘H goes Home; ⌘[ and ⌘] go back and forward.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = os === "darwin" ? event.metaKey : event.ctrlKey;
      if (!command || event.altKey) return;
      // First run, and a modal sheet or dialog, keep the place behind them still.
      if (firstRunHolds || document.querySelector("dialog[open]:modal")) return;
      if (event.shiftKey && event.key.toLowerCase() === "h") go(home);
      else if (!event.shiftKey && event.key === "[") history.back();
      else if (!event.shiftKey && event.key === "]") history.forward();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, history, os, firstRunHolds]);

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
  const routedMain = useRef<HTMLElement>(null);
  const coveredScreen = useRef(false);
  const shownOnce = useRef(false);
  useEffect(() => {
    if (isBlocked) {
      // Leaving first run, too, starts the keyboard in the screen it opens on, even
      // when another window-wide state came between.
      coveredScreen.current ||= shownOnce.current || showsSetup;
      routedMain.current?.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close());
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
  const current = spaces.current;
  const room = route?.kind === "space";
  const roomActivity = room ? activity(spaceId) : undefined;
  const engineDown = snapshot.engine.state === "stopped" || snapshot.engine.state === "starting";
  // A route that stands alone over a failed engine says so itself, with the fix; reconnecting can't help.
  const showsBanner =
    (!blocking || showsSetup) && !connected && hasContent && !(standsAlone && snapshot.engine.state === "failed");

  return (
    <ShellContext.Provider value={shell}>
      <div className={cx("b-shell", `b-shell--${os}`)}>
        {blocking ? (
          <header className="b-toolbar b-toolbar--bare" />
        ) : (
          <header className="b-toolbar">
            <nav className="b-toolbar__places" aria-label="Places">
              <button
                type="button"
                className={cx("b-toolbar__home", atHome && "is-current")}
                aria-current={atHome ? "page" : undefined}
                aria-keyshortcuts={os === "darwin" ? "Meta+Shift+H" : "Control+Shift+H"}
                onClick={() => go(home)}
              >
                <Icon name="home" size={15} />
                <span>Home</span>
                <Count
                  value={atHome ? 0 : spaces.needingYou.length}
                  label={`${spaces.needingYou.length} ${spaces.needingYou.length === 1 ? "Space needs" : "Spaces need"} you`}
                />
              </button>
              <div className="b-toolbar__switcher">
                <Switcher spaces={spaces} atHome={atHome} go={go} botName={botName} />
              </div>
            </nav>
            {room && (
              <div className="b-toolbar__room">
                <BotFace look={look} size={30} {...(roomActivity ? { activity: roomActivity } : {})} />
                <div className="b-toolbar__room-text">
                  <h1 className="b-toolbar__title">{current ? spaceTitle(current) : title}</h1>
                  {roomActivity && activityWords(roomActivity) && (
                    <span className="b-toolbar__status">{activityWords(roomActivity)}</span>
                  )}
                </div>
              </div>
            )}
            <div className="b-toolbar__end">{toolbarEnd}</div>
          </header>
        )}
        {showsBanner && (
          <div className="b-shell__banner">
            <Reconnect service={service} look={look} botName={botName} snapshot={snapshot} engineDown={engineDown} />
          </div>
        )}
        {routed && (
          <main
            ref={(element) => {
              routedMain.current = element;
              if (!blocking) main.current = element;
            }}
            tabIndex={-1}
            hidden={isBlocked}
            inert={isBlocked}
            className={cx("b-shell__main", "b-scroll", showsBanner && "has-banner")}
            aria-label={room ? (current ? spaceTitle(current) : title) : title}
          >
            {route?.render(params)}
          </main>
        )}
        {blocking && (
          <main className="b-shell__main b-shell__main--center" aria-label={botName} ref={main} tabIndex={-1}>
            {blocking}
          </main>
        )}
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
