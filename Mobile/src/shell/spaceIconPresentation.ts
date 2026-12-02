import type { Space } from "@botto/core/contract";
import { derivedTileColor, displayTitle, readSpaceIcon, sanitizeSpaceIconSVG, type SpaceTileColor } from "@botto/core/domain";
import catalog from "../../../Sources/BottoCore/Resources/SpaceGlyphs.json";

export const spaceGlyphs = catalog.flatMap(({ id, label, svg }) => {
  const clean = sanitizeSpaceIconSVG(svg);
  return clean ? [{ id, label, svg: clean }] : [];
});

const catalogShapes = new Set(spaceGlyphs.map(({ svg }) => svg));

export function spaceIconPresentation(space: Space, letterColor?: SpaceTileColor["hex"]) {
  const icon = readSpaceIcon(space.icon);
  const letter = Array.from(displayTitle(space).trim().normalize())[0]?.toLocaleUpperCase() ?? "?";
  return { icon, letter, tile: icon?.color ?? letterColor ?? derivedTileColor(space.id).hex };
}

// The sanitizer emits a fixed root. Keep explicit fills on individual shapes.
export function selectedSpaceIconSVG(svg: string) {
  return catalogShapes.has(svg) ? svg : svg.replace(' fill="none"', ' fill="currentColor"');
}
