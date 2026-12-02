/**
 * A Space's icon (W6-D9 option d), as the rail, the sidebar and a Space's
 * header show it. The Main Space is the bot's own, so it shows the bot's live
 * face. Every other Space shows its icon, white on a coloured tile, or its
 * first letter until it has one.
 *
 * The SVG passes W47's allowlist sanitizer and is drawn as React elements built
 * from the shapes it allows, never as markup: no `innerHTML`, no data URL, and
 * nothing the window's content security policy has to allow. BottoCore's
 * `SpaceIconViews.swift` draws the same shapes the same way.
 */
import type { ReactNode } from "react";

import type { Space, SpaceIcon as SpaceIconData } from "../../contract/model.ts";
import { displayTitle } from "../../core/shelf.ts";
import { derivedTileColor, readSpaceIcon, sanitizeSpaceIconSVG, tileColorMatching, type SpaceTileColor } from "../../core/spaceIcon.ts";
import catalog from "../../../../Sources/BottoCore/Resources/SpaceGlyphs.json";
import type { BotActivity, BotLook } from "../avatar/index.ts";
import { BotFace } from "./BotFace.tsx";

/** The shared glyph catalog (`Sources/BottoCore/Resources/SpaceGlyphs.json`): the Pick a glyph grid. */
export interface SpaceGlyph {
  readonly id: string;
  readonly label: string;
  readonly svg: string;
}

export const spaceGlyphs: readonly SpaceGlyph[] = catalog.flatMap((glyph) => {
  const svg = sanitizeSpaceIconSVG(glyph.svg);
  return svg ? [{ id: glyph.id, label: glyph.label, svg }] : [];
});
const catalogBySVG = new Map(spaceGlyphs.map((glyph) => [glyph.svg, glyph]));

/** The catalog glyph an icon draws, matched on the sanitizer's rewritten text. */
export function catalogGlyphOf(svg: string | undefined): SpaceGlyph | undefined {
  const clean = sanitizeSpaceIconSVG(svg);
  return clean ? catalogBySVG.get(clean) : undefined;
}

type ShapeName = "path" | "circle" | "rect" | "line" | "polyline";

/** One shape, its paint resolved through any group around it. */
interface Shape {
  readonly name: ShapeName;
  readonly attributes: Readonly<Record<string, string>>;
}

const shapeNames = new Set<string>(["path", "circle", "rect", "line", "polyline"]);
const shapeCache = new Map<string, readonly Shape[] | undefined>();

/**
 * The shapes of a sanitized icon, or undefined when it doesn't pass. The
 * sanitizer's output is the only text read here, and it has a fixed form.
 */
export function spaceIconShapes(svg: string | undefined): readonly Shape[] | undefined {
  if (svg === undefined) return undefined;
  if (shapeCache.has(svg)) return shapeCache.get(svg);
  const clean = sanitizeSpaceIconSVG(svg);
  let shapes: Shape[] | undefined;
  if (clean) {
    shapes = [];
    const paint: Record<string, string>[] = [];
    const tag = /<(\/?)([a-z]+)((?: [A-Za-z0-9-]+="[^"]*")*)(\/?)>/g;
    for (const [, closing, name = "", raw = "", selfClosing] of clean.matchAll(tag)) {
      if (name === "svg") continue;
      if (closing) {
        paint.pop();
        continue;
      }
      const own = Object.fromEntries([...raw.matchAll(/ ([A-Za-z0-9-]+)="([^"]*)"/g)].map(([, key = "", value = ""]) => [key, value]));
      const attributes = { ...paint.at(-1), ...own };
      if (shapeNames.has(name)) shapes.push({ name: name as ShapeName, attributes });
      if (!selfClosing) paint.push(name === "g" ? attributes : (paint.at(-1) ?? {}));
    }
  }
  if (shapeCache.size > 256) shapeCache.clear();
  shapeCache.set(svg, shapes);
  return shapes;
}

/**
 * A drawing in the current text colour, at any size. `filled` fills the body
 * (each shape without a fill of its own): a selected Space in the rail.
 */
export function SpaceIconMark(props: { readonly svg: string; readonly size: number; readonly filled?: boolean }): ReactNode {
  const shapes = spaceIconShapes(props.svg);
  if (!shapes) return null;
  return (
    <svg
      className="b-space-mark"
      viewBox="0 0 24 24"
      width={props.size}
      height={props.size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {shapes.map(({ name: Name, attributes: { fill, stroke, ...geometry } }, index) => (
        <Name
          key={index}
          {...geometry}
          fill={fill ?? (props.filled ? "currentColor" : "none")}
          stroke={stroke === "none" ? "none" : "currentColor"}
        />
      ))}
    </svg>
  );
}

function initialOf(title: string): string {
  const [first] = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(title.trim());
  return first ? first.segment.toLocaleUpperCase() : "?";
}

/** The coloured tile: the icon's white mark at 0.6× the tile, or the Space's first letter. */
export function SpaceIconTile(props: {
  readonly spaceId: string;
  readonly title: string;
  readonly icon: SpaceIconData | undefined;
  readonly size: number;
  /** A selected Space fills the body of a drawing; a catalog glyph has inner details, so it stays outlined. */
  readonly selected?: boolean;
  /** Overrides the letter tile's derived colour before a glyph is saved. */
  readonly color?: SpaceTileColor["hex"] | undefined;
}): ReactNode {
  const { spaceId, title, icon, size, selected = false } = props;
  const drawn = readSpaceIcon(icon);
  const backgroundColor = drawn?.color ?? tileColorMatching(props.color)?.hex ?? derivedTileColor(spaceId).hex;
  const mark = Math.round(size * 0.6);
  return (
    <span
      className="b-space-icon"
      aria-hidden="true"
      data-space-icon={drawn ? "drawn" : "letter"}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5), backgroundColor }}
    >
      {drawn ? <SpaceIconMark svg={drawn.svg} size={mark} filled={selected && !catalogGlyphOf(drawn.svg)} /> : initialOf(title)}
    </span>
  );
}

/** What the rail and the sidebar show for a Space. */
export function SpaceIcon(props: {
  readonly space: Space;
  readonly look: BotLook;
  readonly activity: BotActivity;
  readonly size: number;
  readonly selected?: boolean;
}): ReactNode {
  const { space, look, activity, size, selected } = props;
  if (space.isMain) return <BotFace look={look} activity={activity} size={size} />;
  return <SpaceIconTile spaceId={space.id} title={displayTitle(space)} icon={space.icon} size={size} selected={selected ?? false} />;
}
