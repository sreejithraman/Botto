/**
 * The Space switcher seam. The shell gives one slot to a switcher component
 * and hands it the current Space, its neighbours and a way to go places. The
 * switcher the person picks in W6-D2 replaces `PlainSwitcher` without the
 * shell or any screen changing.
 */
import type { ReactNode } from "react";

import type { Space } from "../../contract/model.ts";
import { MenuButton, type MenuEntry } from "../components/Menu.tsx";
import type { Place } from "./routes.ts";
import { home, spacePlace } from "./routes.ts";
import { spaceTitle, type SpaceNeighbourhood } from "./spaces.ts";

export interface SwitcherProps {
  /** Live Spaces in order, the current one, and the ones either side of it. */
  readonly spaces: SpaceNeighbourhood;
  /** Home is showing. */
  readonly atHome: boolean;
  readonly go: (place: Place) => void;
  /** The bot's name, for labels such as "Ask Pip". */
  readonly botName: string;
}

export type SwitcherComponent = (props: SwitcherProps) => ReactNode;

/**
 * Layer 1's switcher: a plain "Spaces" menu in the toolbar, reached with Tab,
 * opened with Enter or the arrow keys. It lists Home and every live Space.
 */
export function PlainSwitcher(props: SwitcherProps): ReactNode {
  const { spaces, atHome, go } = props;
  const items: MenuEntry[] = [
    { id: "home", label: "Home", icon: "home", checked: atHome, shortcut: "⇧⌘H", onSelect: () => go(home) },
    "separator",
    ...spaces.order.map(
      (space: Space): MenuEntry => ({
        id: space.id,
        label: `${spaceTitle(space)}${space.isMain ? " (Main Space)" : ""}${space.status === "waiting" ? ", needs you" : ""}`,
        checked: space.id === spaces.current?.id,
        onSelect: () => go(spacePlace(space.id)),
      }),
    ),
  ];
  return <MenuButton label="Switch Space" text="Spaces" items={items} />;
}
