import { layout, radius } from "@botto/core/tokens";

// Defined first: the worklets below capture these when they are created.
export function lerp(a: number, b: number, p: number) {
  "worklet";
  return a + (b - a) * p;
}

export function clamp(value: number, low = 0, high = 1) {
  "worklet";
  return Math.min(high, Math.max(low, value));
}

/**
 * The iPad shell at touch sizes (W6-D7, W6-D8): a 64 pt rail with 52 pt items, a 320 pt sidebar with
 * 48 pt rows, one 32 pt continuous radius, and a 12 pt inset from the left, top and bottom. Every target is
 * at least 44 pt.
 */
export const ipad = {
  rail: 64,
  item: 52,
  /** The rail's icons, drawn at this size and scaled down to the row's as they glide home. */
  icon: 36,
  rowIcon: 28,
  toggleWidth: 52,
  toggle: 48,
  gap: 6,
  sidebar: 320,
  row: 48,
  /** The sidebar's top bar, which the sidebar button sits in once open. */
  top: 58,
  /** Rows, highlights and the foot's divider sit this far in from the panel's edge. */
  rowInset: 10,
  /** Where an icon sits inside its row (SpaceRow's own padding). */
  rowPadding: 12,
  inset: layout.railInset,
  radius: radius.floatingTouch,
  /** Narrower than this, the open sidebar floats over the content with a scrim. */
  pushWidth: 1000,
  /** A swipe in from the left edge opens the sidebar once it travels this far. */
  edgeSwipe: 24,
  edgeZone: 20,
  /** Reduce Motion: the rail and sidebar trade places with a fade. */
  fadeMs: 200,
} as const;

/** The content always keeps clear of the rail, so a finger never lands on both. */
export const reserve = ipad.rail + ipad.inset * 2;
/** In push mode the content starts after the panel and one gap either side. */
export const pushed = ipad.sidebar + ipad.inset * 2;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Screen {
  readonly width: number;
  readonly height: number;
  /** The status bar: the iPad's top edge. */
  readonly top: number;
}

export interface Placement {
  /** At 1000 pt or wider, the sidebar pushes the content; narrower, it floats over a scrim. */
  readonly pushes: boolean;
  /** In portrait, and wherever the sidebar covers the content, picking a Space closes it. */
  readonly closesOnPick: boolean;
}

export function placement({ width, height }: Pick<Screen, "width" | "height">): Placement {
  const pushes = width >= ipad.pushWidth;
  return { pushes, closesOnPick: !pushes || height > width };
}

/** The open sidebar: the window's height less the inset, below the status bar. */
export function sideFrame(screen: Screen): Rect {
  const y = screen.top + ipad.inset;
  return { x: ipad.inset, y, width: ipad.sidebar, height: Math.max(0, screen.height - y - ipad.inset) };
}

/** Where the rail's pins begin, below its padding, the sidebar button and the hairline. */
export const railPinsTop = ipad.gap + ipad.toggle + ipad.gap + 1 + ipad.gap;

/** The rail is as tall as its items and centred below the status bar; a tall set of pins scrolls inside it. */
export function railFrame(count: number, screen: Screen): Rect {
  const items = count * ipad.item + Math.max(0, count - 1) * ipad.gap;
  const side = sideFrame(screen);
  const height = Math.min(railPinsTop + items + ipad.gap, side.height);
  return { x: ipad.inset, y: Math.round(side.y + (side.height - height) / 2), width: ipad.rail, height };
}

/** A rail pin's icon, in the shell's space. `scroll` is how far the rail's pins have scrolled. */
export function railIcon(rail: Rect, index: number, scroll = 0): Rect {
  const inset = (ipad.item - ipad.icon) / 2;
  return {
    x: rail.x + (ipad.rail - ipad.item) / 2 + inset,
    y: rail.y + railPinsTop + index * (ipad.item + ipad.gap) + inset - scroll,
    width: ipad.icon,
    height: ipad.icon,
  };
}

/** The sidebar button: at the rail's top, or at the end of the open sidebar's top bar. */
export function toggleFrame(rail: Rect, side: Rect, p: number): Rect {
  "worklet";
  const closed = { x: rail.x + (ipad.rail - ipad.toggleWidth) / 2, y: rail.y + ipad.gap };
  const open = { x: side.x + side.width - ipad.rowInset - ipad.toggleWidth, y: side.y + (ipad.top - ipad.toggle) / 2 };
  return { x: lerp(closed.x, open.x, p), y: lerp(closed.y, open.y, p), width: ipad.toggleWidth, height: ipad.toggle };
}

/** Where the sidebar's Pinned list shows rows, and where its first row sits, both in the shell's space. */
export interface SidebarRows {
  readonly viewport: Rect;
  /** The top of the first Pinned row, after the list's scroll. */
  readonly firstRow: number;
  readonly rowHeight: number;
}

/** A Pinned row's icon, in the shell's space. */
export function rowIcon(side: Rect, rows: SidebarRows, index: number): Rect {
  return {
    x: side.x + ipad.rowInset + ipad.rowPadding,
    y: rows.firstRow + index * rows.rowHeight + (rows.rowHeight - ipad.rowIcon) / 2,
    width: ipad.rowIcon,
    height: ipad.rowIcon,
  };
}

export interface Travel {
  readonly from: Rect;
  readonly to: Rect;
}

/**
 * The pins that glide between rail and row: those whose rail icon and Pinned row both show, and whose whole path
 * stays inside the sidebar's list, which clips it. A pin without such a path, as during a search, when scrolled
 * out of sight, or low on a tall rail, fades with the rest instead.
 */
export function travellers(rail: Rect, side: Rect, rows: SidebarRows, count: number, railScroll = 0): (Travel | null)[] {
  const pinsViewport = { ...rail, y: rail.y + railPinsTop, height: rail.height - railPinsTop - ipad.gap };
  return Array.from({ length: count }, (_, index) => {
    const from = railIcon(rail, index, railScroll);
    const to = rowIcon(side, rows, index);
    const glides = holds(pinsViewport, from) && holds(rows.viewport, from) && holds(rows.viewport, to);
    return glides ? { from, to } : null;
  });
}

/** The whole icon sits inside the area. Both ends inside a rectangle keep the straight path between them inside. */
function holds(area: Rect, icon: Rect) {
  return icon.x >= area.x && icon.x + icon.width <= area.x + area.width
    && icon.y >= area.y && icon.y + icon.height <= area.y + area.height;
}

/** The rail, and what it carries, is gone by the time the morph is 45% of the way open. */
export function railFade(p: number) {
  "worklet";
  return clamp(1 - p / 0.45);
}

/** The one surface: a rounded rail that widens into the rounded panel. Its radius never changes. */
export function surfaceFrame(rail: Rect, side: Rect, p: number): Rect {
  "worklet";
  return {
    x: lerp(rail.x, side.x, p),
    y: lerp(rail.y, side.y, p),
    width: lerp(rail.width, side.width, p),
    height: lerp(rail.height, side.height, p),
  };
}

/**
 * How much of the sidebar's backgrounds (the selection, section labels, the foot) may show: none until the
 * surface holds them whole, since they all sit 10 pt in, so the moving edge never cuts one square.
 */
export function heldWhole(rail: Rect, side: Rect, p: number) {
  "worklet";
  const surface = surfaceFrame(rail, side, p);
  const across = (surface.x + surface.width - (side.x + side.width - ipad.rowInset)) / ipad.rowInset;
  const down = (surface.y + surface.height - (side.y + side.height - ipad.rowInset)) / ipad.rowInset;
  return clamp(Math.min(across, down));
}
