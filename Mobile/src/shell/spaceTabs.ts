import type { Space } from "@botto/core/contract";
import { displayTitle, needsYou, shelf } from "@botto/core/domain";

export const pinSlotNames = ["pin-1", "pin-2", "pin-3", "pin-4"] as const;
export type SpaceTabName = "main" | (typeof pinSlotNames)[number] | "more";

interface SpaceTab {
  readonly name: SpaceTabName;
  readonly label: string;
  readonly badge: number;
  readonly hidden: boolean;
  readonly space?: Space;
}

export interface SpaceTabs {
  readonly slots: readonly SpaceTab[];
  readonly overflow: readonly Space[];
}

export function spaceTabs(spaces: readonly Space[], botName?: string): SpaceTabs {
  const { main, pinned, spaces: unpinned } = shelf(spaces);
  const labels = shortTitles(pinned.map(displayTitle));
  // The iPhone bar fits five items. More takes the fourth pin's place.
  const visiblePins = pinned.length > pinSlotNames.length ? pinSlotNames.length - 1 : pinned.length;
  const overflow = pinned.slice(visiblePins);
  return {
    slots: [
      {
        name: "main",
        label: botName?.trim() || (main ? displayTitle(main) : "Main"),
        badge: (main && needsYou(main) ? 1 : 0) + unpinned.filter(needsYou).length,
        hidden: false,
        space: main,
      },
      ...pinSlotNames.map((name, index) => {
        const item = index < visiblePins ? pinned[index] : undefined;
        return {
          name,
          label: item ? labels[index] : "",
          badge: item && needsYou(item) ? 1 : 0,
          hidden: !item,
          space: item,
        };
      }),
      { name: "more", label: "More", badge: overflow.filter(needsYou).length, hidden: !overflow.length },
    ],
    overflow,
  };
}

export function tabForSpace(tabs: SpaceTabs, id: string | null): SpaceTabName {
  if (tabs.overflow.some((item) => item.id === id)) return "more";
  return tabs.slots.find((slot) => slot.space?.id === id)?.name ?? "main";
}

/** The longest label that keeps five tabs and their gaps on an iPhone SE; longer ones end in an ellipsis. */
const tabLabelLength = 10;

function shortTitles(titles: readonly string[]): string[] {
  const words = titles.map((title) => title.split(/\s+/u));
  let labels = words.map((parts) => parts[0]);
  const maxWords = Math.max(1, ...words.map((parts) => parts.length));
  for (let count = 2; count <= maxWords; count++) {
    const folded = labels.map((label) => label.toLocaleLowerCase());
    labels = labels.map((label, index) => (
      folded.indexOf(folded[index]) !== folded.lastIndexOf(folded[index])
        ? words[index].slice(0, count).join(" ")
        : label
    ));
  }
  return labels.map((label) => {
    const characters = Array.from(label);
    return characters.length > tabLabelLength ? `${characters.slice(0, tabLabelLength - 1).join("").trimEnd()}…` : label;
  });
}
