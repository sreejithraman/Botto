/**
 * The sidebar (W6-D2, W6-D4, W26), from W6's A·5 reference: one surface.
 *
 * Closed, it is a rail floating centred on the window's left edge: the sidebar
 * button, the Main Space's face, and each pinned Space's icon. Open, the same
 * rounded surface grows into a panel inset from that edge (W6-D8): the pins
 * glide into the Pinned rows, then Home, the other Spaces, "Create a space" and
 * the foot (settings, search, compose) fade in. Closing reverses it. Everything listed is a Space; the Main Space
 * goes by the bot's name and carries the bot's own menu.
 *
 * Keyboard: Tab enters the list at the open place; the arrow keys, Home and
 * End move within it; ⌥⌘↑ and ⌥⌘↓ move a pinned Space. Escape closes the open
 * sidebar. Pinned Spaces can also be dragged, and any other Space dragged into
 * the rail or the Pinned group, from the sidebar or Home, is pinned where it
 * lands (W26-F15).
 */
import {
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import type { DesktopOS } from "../../contract/bridge.ts";
import type { Space } from "../../contract/model.ts";
import type { PinWrite } from "../../contract/service.ts";
import { displayTitle } from "../../core/shelf.ts";
import type { BotActivity, BotLook } from "../avatar/index.ts";
import { IconButton } from "../components/Button.tsx";
import { MenuButton, type MenuEntry } from "../components/Menu.tsx";
import { cx } from "../components/cx.ts";
import { SearchField } from "../components/Field.tsx";
import { Count, Dot } from "../components/Marks.tsx";
import { SpaceIcon } from "../components/SpaceIcon.tsx";
import { Icon } from "../icons.tsx";
import type { Place } from "./routes.ts";
import { home, spacePlace } from "./routes.ts";
import type { SpaceNeighbourhood } from "./spaces.ts";

export interface SidebarProps {
  /** Live Spaces in their groups and order, the current one, and its neighbours. */
  readonly spaces: SpaceNeighbourhood;
  /** Home is showing. */
  readonly atHome: boolean;
  readonly go: (place: Place) => void;
  readonly botName: string;
  readonly look: BotLook;
  /** The activity the bot shows for a Space, or for the bot as a whole. */
  readonly activity: (spaceId?: string) => BotActivity;
  readonly os: DesktopOS;
  /** Open, the full sidebar; closed, the rail. */
  readonly open: boolean;
  /** The sidebar button and ⌃⌘S. */
  readonly onToggle: () => void;
  /** Escape, or a context-menu request on the rail's bot. `withBotMenu` opens the bot's menu once open. */
  readonly onOpen?: (options?: { readonly withBotMenu?: boolean }) => void;
  readonly onClose?: () => void;
  /** Opened for one pick (⌘K, or for the bot's menu): focus leaving the sidebar closes it, as it would an overlay. */
  readonly onLeave?: () => void;
  /** Opened only to open the bot's menu: the menu opens as soon as the sidebar shows. */
  readonly botMenuRequested?: boolean;
  readonly onBotMenuShown?: () => void;
  /** The find-or-start field (W9). Without one, a plain filter of the list stands in. */
  readonly search?: ReactNode;
  /** "Create a space" and the compose button. */
  readonly onCreateSpace: () => void;
  readonly creating?: boolean;
  /** Shown once a Settings place exists. */
  readonly onSettings?: () => void;
  readonly atSettings?: boolean;
  /** Covered by a window-wide problem: kept, with its filter, but out of sight and reach. */
  readonly hidden?: boolean;
  /** Moves a pinned Space before another pinned one, or to the end. Resolves with the keys written, or nothing if it failed. */
  readonly onMovePinned?: (spaceId: string, before: string | undefined) => Promise<readonly PinWrite[] | undefined>;
  /** Pins a Space before a pinned one, or at the end. Resolves with the keys written, or nothing if it failed. */
  readonly onPinAt?: (spaceId: string, before: string | undefined) => Promise<readonly PinWrite[] | undefined>;
  /** The bot's own menu, such as its page and Pair a Phone. Opens from its More button, right-click, ⇧F10 or the context-menu key. */
  readonly botMenu?: readonly MenuEntry[];
}

export type SidebarComponent = (props: SidebarProps) => ReactNode;

const command = (os: DesktopOS) => (os === "darwin" ? "Meta" : "Control");
const commandSign = (os: DesktopOS) => (os === "darwin" ? "⌘" : "Ctrl+");

/** The Main Space is the bot's own, so its row carries the bot's name. */
function rowTitle(space: Space, botName: string): string {
  return space.isMain ? botName : displayTitle(space);
}

/** The row's name: its title, then what it needs. */
function rowName(space: Space, botName: string): string {
  const title = rowTitle(space, botName);
  const main = space.isMain ? ", Main Space" : "";
  const waiting = space.status === "waiting" ? ", needs you" : "";
  const unread = space.isUnread ? ", unread" : "";
  return `${title}${main}${waiting}${unread}`;
}

/** Shown only while open: in the rail it folds away, out of sight and out of reach. */
function Reveal(props: { readonly open: boolean; readonly className?: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className={cx("b-reveal", props.className)} inert={!props.open}>
      <div className="b-reveal__inner">{props.children}</div>
    </div>
  );
}

/** What a dragged Space carries, its ID: from the sidebar's rows or Home's cards, into the rail or the Pinned group. */
export const spaceDragType = "application/x-botto-space";

export function Sidebar(props: SidebarProps): ReactNode {
  const { spaces, atHome, go, botName, look, activity, os, open, onToggle, onOpen, onClose, search, onCreateSpace, creating } = props;
  const { onSettings, atSettings, onMovePinned, onPinAt, hidden, botMenu, botMenuRequested, onBotMenuShown, onLeave } = props;
  const [filter, setFilter] = useState("");
  const [moved, setMoved] = useState("");
  // A Space dragged from this sidebar, or one coming from elsewhere in the window, such as Home's cards.
  const [dragging, setDragging] = useState<string>();
  const draggedPinned = useRef(false);
  const [incoming, setIncoming] = useState(false);
  const carrying = dragging !== undefined || incoming;
  // Where a dragged Space would land among the pins: before this Space, or at the end.
  const [dropAt, setDropAt] = useState<string>();
  // The bot's More button joins the Tab order only beside its row: Tab from the sidebar button reaches the open place first.
  const [inBotEntry, setInBotEntry] = useState(false);
  const [tip, setTip] = useState<{ readonly id: string; readonly at: number; readonly top: number; readonly left: number }>();
  const ids = useId();
  const surface = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  const query = search || !open ? "" : filter.trim().toLocaleLowerCase();
  const shows = (space: Space) => !query || rowTitle(space, botName).toLocaleLowerCase().includes(query);
  const pinned = spaces.pinned.filter(shows);
  const others = spaces.others.filter(shows);
  const currentId = spaces.current?.id;
  // Tab enters the list at the open place, or at Home when that place is out of sight.
  const reachable = open ? [...pinned, ...others] : pinned;
  const tabStop = currentId && reachable.some((space) => space.id === currentId) ? currentId : open ? "home" : pinned[0]?.id;

  // Closing moves focus out of what folds away, to the sidebar button: only it and the pinned rows stay in the rail.
  // The bot's menu folds away with its button, so it closes.
  useEffect(() => {
    if (open) return;
    const active = document.activeElement;
    if (active && surface.current?.contains(active) && active !== toggle.current && !active.matches(".b-sidebar__pins [data-sidebar-row]")) {
      toggle.current?.focus();
    }
    surface.current?.querySelector<HTMLButtonElement>(".b-side-main__more .b-menu-button[aria-expanded='true']")?.click();
  }, [open]);
  // Opened for the bot's menu: open it now that the sidebar shows.
  useEffect(() => {
    if (!open || !botMenuRequested) return;
    surface.current?.querySelector<HTMLButtonElement>(".b-side-main__more .b-menu-button")?.click();
    onBotMenuShown?.();
  }, [open, botMenuRequested, onBotMenuShown]);
  useEffect(() => {
    if (open) setTip(undefined);
  }, [open]);

  // Pinned Spaces the person orders: every pinned one but the Main Space, which stays first.
  const movable = spaces.pinned.filter((space) => !space.isMain);
  // A move or pin is said once it shows: once the Spaces show every key it wrote, the place is read from
  // the order the window then shows, Main Space included. One that wrote nothing changed nothing, so it says
  // nothing; several that show together are said together.
  const pinnedIds = spaces.pinned.map((space) => space.id);
  const pinKeys = useRef(new Map<string, string | undefined>());
  pinKeys.current = new Map(spaces.pinned.map((space) => [space.id, space.pinOrder]));
  const shownPins = useRef(pinnedIds);
  shownPins.current = pinnedIds;
  // A Space's pin as the list shows it: its key, "" for a pin with none, or that it isn't pinned.
  const pinOf = (keys: ReadonlyMap<string, string | undefined>, id: string) => (keys.has(id) ? (keys.get(id) ?? "") : "\u0000unpinned");
  // How many times each Space's pin has changed as the list showed it, counted from the list's first showing.
  const pinChanges = useRef(new Map<string, number>());
  const lastPinKeys = useRef(pinKeys.current);
  if (lastPinKeys.current !== pinKeys.current) {
    for (const id of new Set([...lastPinKeys.current.keys(), ...pinKeys.current.keys()])) {
      if (pinOf(lastPinKeys.current, id) !== pinOf(pinKeys.current, id)) pinChanges.current.set(id, (pinChanges.current.get(id) ?? 0) + 1);
    }
    lastPinKeys.current = pinKeys.current;
  }
  const pending = useRef(
    new Set<{
      readonly id: string;
      readonly title: string;
      readonly pin: boolean;
      readonly writes: readonly PinWrite[];
      readonly asked: ReadonlyMap<string, number>;
    }>(),
  );
  // Changes said before the window next shows join one announcement, so replies that come together are all said.
  const saying = useRef(false);
  useEffect(() => {
    saying.current = false;
  }, [moved]);
  const sayChanges = useCallback(() => {
    const said: string[] = [];
    for (const change of pending.current) {
      // Each Space it wrote may change once, to what it wrote. One that changed otherwise, or again, was changed
      // by a later move here or another device: this change is past, so it's never said, even if its key comes back.
      const since = (id: string) => (pinChanges.current.get(id) ?? 0) - (change.asked.get(id) ?? 0);
      const shown = (write: PinWrite) => pinOf(pinKeys.current, write.id) === (write.orderKey ?? "") && since(write.id) <= 1;
      // A move that kept the moved Space's own key, rewriting only others', is said only while that Space stays
      // pinned as it was.
      const kept = !change.writes.some((write) => write.id === change.id);
      if (kept && (since(change.id) > 0 || !pinKeys.current.has(change.id))) {
        pending.current.delete(change);
        continue;
      }
      if (!change.writes.every(shown)) {
        if (change.writes.some((write) => !shown(write) && since(write.id) > 0)) pending.current.delete(change);
        continue;
      }
      pending.current.delete(change);
      const place = `place ${shownPins.current.indexOf(change.id) + 1} of ${shownPins.current.length}`;
      said.push(change.pin ? `${change.title} pinned at ${place}.` : `${change.title} moved to ${place} pinned.`);
    }
    if (said.length === 0) return;
    const joins = saying.current;
    saying.current = true;
    setMoved((now) => (joins && now ? `${now} ${said.join(" ")}` : said.join(" ")));
  }, []);
  const pinnedKey = spaces.pinned.map((space) => `${space.id}=${space.pinOrder ?? ""}`).join("\n");
  useEffect(() => {
    sayChanges();
    // The tip sits by its pin's row: once that pin's place changes, it closes.
    setTip((shown) => (shown && shownPins.current.indexOf(shown.id) !== shown.at ? undefined : shown));
  }, [pinnedKey, sayChanges]);
  // Asks still waiting on the service, oldest first, each with how often each Space's pin had changed, and
  // each Space's pin, when it was asked.
  const asking = useRef<{ readonly asked: Map<string, number>; readonly keys: ReadonlyMap<string, string | undefined> }[]>([]);
  // Said once the service has written it; a failure says so in a toast.
  const track = (space: Space, pin: boolean, written: Promise<readonly PinWrite[] | undefined>) => {
    saying.current = false;
    setMoved("");
    const ask = { asked: new Map(pinChanges.current), keys: pinKeys.current };
    asking.current.push(ask);
    void written.then((writes) => {
      const { asked } = ask;
      // The service takes asks in turn, so one asked after this one counts this one's changes from before they
      // showed: each write this one made that wasn't showing then is one change of this window's, not another's.
      const at = asking.current.indexOf(ask);
      asking.current.splice(at, 1);
      for (const later of asking.current.slice(at)) {
        for (const write of writes ?? []) {
          if (pinOf(later.keys, write.id) !== (write.orderKey ?? "")) later.asked.set(write.id, (later.asked.get(write.id) ?? 0) + 1);
        }
      }
      if (!writes?.length) return;
      const change = { id: space.id, title: rowTitle(space, botName), pin, writes, asked };
      pending.current.add(change);
      sayChanges();
      // Overtaken by another device's change before it showed: it's no longer this one's to say.
      setTimeout(() => pending.current.delete(change), 10_000);
    });
  };
  const move = (space: Space, before: string | undefined) => {
    if (onMovePinned) track(space, false, onMovePinned(space.id, before));
  };
  const pinAt = (space: Space, before: string | undefined) => {
    if (onPinAt) track(space, true, onPinAt(space.id, before));
  };

  const onListKey = (event: KeyboardEvent<HTMLElement>) => {
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-sidebar-row]")].filter((row) => !row.closest("[inert]"));
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const mod = os === "darwin" ? event.metaKey : event.ctrlKey;
    if (event.altKey && mod && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const id = rows[at]!.dataset["spaceId"];
      const index = movable.findIndex((space) => space.id === id);
      if (index < 0 || !onMovePinned) return;
      event.preventDefault();
      if (event.key === "ArrowUp" && index > 0) move(movable[index]!, movable[index - 1]!.id);
      if (event.key === "ArrowDown" && index < movable.length - 1) move(movable[index]!, movable[index + 2]?.id);
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const target =
      event.key === "ArrowDown"
        ? Math.min(at + 1, rows.length - 1)
        : event.key === "ArrowUp"
          ? Math.max(at - 1, 0)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? rows.length - 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    rows[target]!.focus();
  };

  // A pinned Space drags to another place among the pins; any other, into them to pin it there.
  const drag = (space: Space) =>
    !space.isMain && !query && (space.isPinned ? onMovePinned : onPinAt)
      ? {
          draggable: true,
          onDragStart: (event: DragEvent) => {
            event.dataTransfer.setData(spaceDragType, space.id);
            event.dataTransfer.effectAllowed = "move";
            setTip(undefined);
            draggedPinned.current = space.isPinned;
            setDragging(space.id);
          },
          onDragEnd: () => {
            setDragging(undefined);
            setDropAt(undefined);
          },
        }
      : {};
  // A Space pinned, unpinned or gone elsewhere mid-drag takes its row, and the row's dragend, with it: the
  // drag ends here.
  const draggedRow = dragging === undefined ? undefined : spaces.order.find((space) => space.id === dragging);
  const draggedGone = dragging !== undefined && (!draggedRow || draggedRow.isPinned !== draggedPinned.current);
  useEffect(() => {
    if (!draggedGone) return;
    setDragging(undefined);
    setIncoming(false);
    setDropAt(undefined);
  }, [draggedGone]);
  const carries = (event: DragEvent) => event.dataTransfer.types.includes(spaceDragType);
  // The Space carried, and whether it was pinned when picked up: a drop is for that, and does nothing if another
  // device pinned or unpinned it meanwhile, so a reorder never pins again a Space unpinned elsewhere.
  const carried = useRef<{ readonly id: string; readonly pinned: boolean }>(undefined);
  const order = useRef(spaces.order);
  order.current = spaces.order;
  // A Space picked up anywhere in the window, such as a Home card, is carried from then on, so the pins offer
  // their end before the pointer reaches them. A drag that ends anywhere, dropped or not, ends here too.
  useEffect(() => {
    const start = (event: globalThis.DragEvent) => {
      const id = event.dataTransfer?.getData(spaceDragType);
      if (!id) return;
      carried.current = { id, pinned: order.current.find((space) => space.id === id)?.isPinned ?? false };
      setIncoming(true);
    };
    const end = () => {
      carried.current = undefined;
      setIncoming(false);
      setDropAt(undefined);
    };
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, []);
  // Where a drop over the pins lands, from the pointer: nothing over the Main Space, which stays first; before
  // the pin the pointer is on, or whose gap above it the pointer is in; else at the end. So the line, which
  // sits in the gap above its row, and the drop always agree, wherever in the list the pointer is.
  const landing = (event: DragEvent<HTMLElement>): string | null => {
    const main = event.currentTarget.querySelector<HTMLElement>(":scope > li[data-main]");
    if (main && event.clientY < main.getBoundingClientRect().bottom) return null;
    for (const row of event.currentTarget.querySelectorAll<HTMLElement>(":scope > li[data-pin]")) {
      const box = row.getBoundingClientRect();
      if (event.clientY < box.bottom) return row.dataset["pin"]!;
    }
    return "end";
  };
  const onPinsDragOver = (event: DragEvent<HTMLElement>) => {
    if (!carries(event)) return;
    const place = landing(event);
    setDropAt(place ?? undefined);
    if (place === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };
  const onPinsDrop = (event: DragEvent<HTMLElement>) => {
    if (!carries(event)) return;
    const place = landing(event);
    if (place === null) return;
    event.preventDefault();
    const before = place === "end" ? undefined : place;
    const id = event.dataTransfer.getData(spaceDragType) || dragging;
    const source = carried.current;
    setDragging(undefined);
    setIncoming(false);
    setDropAt(undefined);
    const space = spaces.order.find((candidate) => candidate.id === id);
    if (!space || space.isMain || space.isArchived || before === space.id) return;
    if (source?.id !== space.id || source.pinned !== space.isPinned) return;
    if (!space.isPinned) {
      pinAt(space, before);
      return;
    }
    const order = movable.filter((candidate) => candidate.id !== space.id);
    const at = before === undefined ? order.length : order.findIndex((candidate) => candidate.id === before);
    // Dropped where it already is: nothing moves, and nothing is said.
    if (at === movable.indexOf(space)) return;
    move(space, before);
  };

  // In the rail, a pin's name shows beside it on hover and focus.
  const showTip = (space: Space) => (event: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (open || carrying) return;
    if (event.type === "focus" && !(event.currentTarget as HTMLElement).matches(":focus-visible")) return;
    // Beside the surface, in the window's own coordinates, since the surface clips what's inside it.
    const box = event.currentTarget.getBoundingClientRect();
    const frame = surface.current?.getBoundingClientRect();
    const window = (surface.current?.offsetParent ?? undefined)?.getBoundingClientRect();
    if (!frame || !window) return;
    setTip({ id: space.id, at: spaces.pinned.indexOf(space), top: box.top + box.height / 2 - window.top, left: frame.right - window.left });
  };
  const hideTip = () => setTip(undefined);

  // The bot's own menu, on the Main Space: its More button in the open sidebar, or right-click, ⇧F10 and the
  // context-menu key on its row, which in the rail open the sidebar first.
  const hasBotMenu = botMenu !== undefined && botMenu.length > 0;
  const openBotMenu = () => {
    if (!hasBotMenu) return;
    if (open) surface.current?.querySelector<HTMLButtonElement>(".b-side-main__more .b-menu-button")?.click();
    else onOpen?.({ withBotMenu: true });
  };
  const onBotContext = (event: MouseEvent<HTMLElement>) => {
    if (!hasBotMenu) return;
    event.preventDefault();
    openBotMenu();
  };
  const onBotKey = (event: KeyboardEvent<HTMLElement>) => {
    if (!hasBotMenu || (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10"))) return;
    event.preventDefault();
    openBotMenu();
  };

  const row = (space: Space, inRail: boolean) => {
    const current = space.id === currentId;
    // ⌘1–9 reach the Main Space and the pinned Spaces in order.
    const shortcut = space.isPinned || space.isMain ? spaces.pinned.indexOf(space) : -1;
    const keyed = shortcut >= 0 && shortcut < 9;
    const botEntry = space.isMain && hasBotMenu;
    return (
      <li
        key={space.id}
        className={cx(botEntry && "b-side-main", carrying && dropAt === space.id && dragging !== space.id && "is-drop-target")}
        // The Main Space stays first, so nothing drops before it: over it, no line promises a move.
        {...(space.isMain ? { "data-main": "" } : space.isPinned ? { "data-pin": space.id } : {})}
        {...(botEntry
          ? {
              onFocus: () => setInBotEntry(true),
              onBlur: (event: FocusEvent<HTMLElement>) => {
                if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setInBotEntry(false);
              },
            }
          : {})}
      >
        <button
          type="button"
          data-sidebar-row=""
          data-space-id={space.id}
          className={cx(
            "b-side-row",
            current && "is-current",
            space.isUnread && "is-unread",
            space.status === "waiting" && "is-waiting",
            dragging === space.id && "is-dragging",
          )}
          tabIndex={tabStop === space.id ? 0 : -1}
          aria-current={current ? "page" : undefined}
          aria-label={rowName(space, botName)}
          aria-keyshortcuts={keyed ? `${command(os)}+${shortcut + 1}` : undefined}
          onClick={() => go(spacePlace(space.id))}
          onPointerEnter={inRail ? showTip(space) : undefined}
          onPointerLeave={inRail ? hideTip : undefined}
          onFocus={inRail ? showTip(space) : undefined}
          onBlur={inRail ? hideTip : undefined}
          {...(botEntry ? { onContextMenu: onBotContext, onKeyDown: onBotKey } : {})}
          {...drag(space)}
        >
          <span className="b-side-row__icon">
            <SpaceIcon space={space} look={look} activity={activity(space.id)} size={36} />
            {space.status === "waiting" && <span className="b-side-row__needs" aria-hidden="true" />}
          </span>
          <span className="b-side-row__title">{rowTitle(space, botName)}</span>
          {space.isMain && (
            <span className="b-side-row__tag" aria-hidden="true">
              Main
            </span>
          )}
          {space.isUnread && <Dot />}
          {keyed && (
            <span className="b-side-row__key" aria-hidden="true">
              {commandSign(os)}
              {shortcut + 1}
            </span>
          )}
        </button>
        {botEntry && (
          <MenuButton
            label={`More for ${botName}`}
            items={botMenu}
            align="end"
            className="b-side-main__more"
            tabIndex={tabStop === space.id || inBotEntry ? 0 : -1}
          />
        )}
      </li>
    );
  };

  const needing = spaces.needingYou.length;
  // The rail shows only pinned Spaces; the button counts those elsewhere that need you.
  const needingElsewhere = spaces.needingYou.filter((space) => !spaces.pinned.includes(space)).length;
  const tipSpace = tip && spaces.pinned.find((space) => space.id === tip.id);
  const tipKey = tipSpace ? spaces.pinned.indexOf(tipSpace) : -1;
  return (
    <>
      <aside
        ref={surface}
        className={cx("b-sidebar", open ? "is-open" : "is-rail")}
        aria-label="Sidebar"
        hidden={hidden}
        inert={hidden}
        // A click on the surface between controls keeps focus inside, so only leaving the sidebar counts.
        tabIndex={-1}
        onBlur={(event) => {
          if (!onLeave || (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) return;
          // Wait for focus to land: a click on content that takes no focus leaves it on the page's body, and
          // switching to another app takes it from the window, which isn't leaving the sidebar.
          requestAnimationFrame(() => {
            if (document.hasFocus() && !surface.current?.contains(document.activeElement)) onLeave();
          });
        }}
        onKeyDown={(event) => {
          // Escape closes the open sidebar, after a menu or the search field has had its turn.
          if (event.key !== "Escape" || event.defaultPrevented || !open) return;
          event.preventDefault();
          onClose?.();
          toggle.current?.focus();
        }}
      >
        <div className="b-sidebar__top">
          <button
            ref={toggle}
            type="button"
            className={cx("b-sidebar__toggle", open && "is-on")}
            aria-expanded={open}
            aria-label={open ? "Hide sidebar" : needingElsewhere ? `Show sidebar, ${needingElsewhere} more ${needingElsewhere === 1 ? "Space needs" : "Spaces need"} you` : "Show sidebar"}
            aria-keyshortcuts={os === "darwin" ? "Control+Meta+S" : "Control+Shift+S"}
            onClick={onToggle}
          >
            <Icon name="sidebar" size={17} />
            {!open && needingElsewhere > 0 && <span className="b-sidebar__toggle-mark" aria-hidden="true" />}
          </button>
        </div>
        <nav className="b-sidebar__nav b-scroll" aria-label="Spaces" onKeyDown={onListKey}>
          <Reveal open={open} className="b-sidebar__home">
            <button
              type="button"
              data-sidebar-row=""
              className={cx("b-side-home", atHome && "is-current")}
              tabIndex={tabStop === "home" ? 0 : -1}
              aria-current={atHome ? "page" : undefined}
              aria-label={needing && !atHome ? `Home, ${needing} ${needing === 1 ? "Space needs" : "Spaces need"} you` : "Home"}
              aria-keyshortcuts={`${command(os)}+Shift+H`}
              onClick={() => go(home)}
            >
              <Icon name="home" size={17} />
              <span className="b-side-home__name">Home</span>
              <Count value={atHome ? 0 : needing} />
            </button>
          </Reveal>

          {pinned.length > 0 && (
            <>
              <Reveal open={open}>
                <h2 className="b-sidebar__label" id={`${ids}-pinned`}>
                  Pinned
                </h2>
              </Reveal>
              <ul
                className="b-sidebar__list b-sidebar__pins"
                aria-labelledby={`${ids}-pinned`}
                // A carried Space shows where it would land once it's over the pins.
                onDragOver={onPinsDragOver}
                onDrop={onPinsDrop}
                // Off the pinned list, a drop would do nothing, so no line promises one. Chromium names no
                // element a drag goes to, so the pointer says whether it left the list or only moved within it.
                onDragLeave={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  const { clientX: x, clientY: y } = event;
                  if (x > box.left && x < box.right && y > box.top && y < box.bottom) return;
                  setDropAt(undefined);
                }}
              >
                {pinned.map((space) => row(space, !open))}
                {carrying && <li className={cx("b-sidebar__drop-end", dropAt === "end" && "is-drop-target")} aria-hidden="true" />}
              </ul>
            </>
          )}
          <Reveal open={open}>
            {others.length > 0 && (
              <>
                <h2 className="b-sidebar__label" id={`${ids}-spaces`}>
                  Spaces
                </h2>
                <ul className="b-sidebar__list" aria-labelledby={`${ids}-spaces`}>
                  {others.map((space) => row(space, false))}
                </ul>
              </>
            )}
            {query && reachable.length === 0 && <p className="b-sidebar__empty">No Spaces match “{filter.trim()}”.</p>}
            <button type="button" data-sidebar-row="" className="b-side-row b-side-row--create" tabIndex={-1} disabled={creating} onClick={onCreateSpace}>
              <span className="b-side-row__icon">
                <Icon name="plus" size={15} />
              </span>
              <span className="b-side-row__title">Create a space</span>
            </button>
          </Reveal>
        </nav>
        <Reveal open={open} className="b-sidebar__foot-reveal">
          <div className="b-sidebar__foot">
            {onSettings && (
              <IconButton
                icon="settings"
                label="Settings"
                className={cx(atSettings && "is-current")}
                aria-current={atSettings ? "page" : undefined}
                onClick={onSettings}
              />
            )}
            <div className="b-sidebar__search">
              {search ?? (
                <SearchField
                  label="Find a Space"
                  placeholder="Search"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && filter) {
                      event.preventDefault();
                      setFilter("");
                    } else if (event.key === "Enter") {
                      const first = reachable[0];
                      if (first) go(spacePlace(first.id));
                    }
                  }}
                  aria-keyshortcuts={`${command(os)}+K`}
                />
              )}
            </div>
            <IconButton icon="compose" label="New Space" disabled={creating} onClick={onCreateSpace} />
          </div>
        </Reveal>
        <p className="b-visually-hidden" role="status">
          {moved}
        </p>
      </aside>
      {tip && tipSpace && (
        <span className="b-rail-tip" aria-hidden="true" style={{ top: tip.top, left: tip.left }}>
          <b>{rowTitle(tipSpace, botName)}</b>
          {tipSpace.status === "waiting" && <span className="b-rail-tip__note">Needs you</span>}
          {tipKey >= 0 && tipKey < 9 && (
            <kbd>
              {commandSign(os)}
              {tipKey + 1}
            </kbd>
          )}
        </span>
      )}
    </>
  );
}
