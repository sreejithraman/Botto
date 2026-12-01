/**
 * A Space's icon, as the rail and the sidebar show it. The Main Space is the
 * bot's own, so it shows the bot's live face; every other Space shows its icon.
 *
 * PLACEHOLDER until W6-D5 settles how a Space gets its icon: a tile in one of
 * eight colours, chosen from the Space's ID, with the first letter of its name.
 */
import type { ReactNode } from "react";

import type { Space } from "../../contract/model.ts";
import { displayTitle } from "../../core/shelf.ts";
import type { BotActivity, BotLook } from "../avatar/index.ts";
import { BotFace } from "./BotFace.tsx";

/** The prototype's eight tile colours (W6 A·4); each keeps a white letter readable in light and dark. */
const tiles = ["#C4553A", "#C98516", "#6F8A2E", "#3F8A68", "#2B7C8C", "#4E679A", "#85558F", "#C24F76"] as const;

function tileOf(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return tiles[hash % tiles.length]!;
}

function initialOf(title: string): string {
  const [first] = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(title);
  return first ? first.segment.toLocaleUpperCase() : "";
}

export function SpaceIcon(props: {
  readonly space: Space;
  readonly look: BotLook;
  readonly activity: BotActivity;
  readonly size: number;
}): ReactNode {
  const { space, look, activity, size } = props;
  if (space.isMain) return <BotFace look={look} activity={activity} size={size} />;
  return (
    <span
      className="b-space-icon"
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5), background: tileOf(space.id) }}
    >
      {initialOf(displayTitle(space))}
    </span>
  );
}
