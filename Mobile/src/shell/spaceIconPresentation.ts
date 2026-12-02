import type { Space } from "@botto/core/contract";
import {
  derivedTileColor, displayTitle, readSpaceIcon, spaceIconFillsWhenSelected, spaceInitial, type SpaceTileColor,
} from "@botto/core/domain";

export function spaceIconPresentation(space: Space, letterColor?: SpaceTileColor["hex"]) {
  const icon = readSpaceIcon(space.icon);
  const letter = spaceInitial(displayTitle(space));
  return { icon, letter, tile: icon?.color ?? letterColor ?? derivedTileColor(space.id).hex };
}

// The sanitizer emits a fixed root. Keep explicit fills on individual shapes.
export function selectedSpaceIconSVG(svg: string) {
  return spaceIconFillsWhenSelected(svg) ? svg.replace(' fill="none"', ' fill="currentColor"') : svg;
}
