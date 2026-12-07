import type { Space } from "@botto/core/contract";
import { displayTitle, needsYou, shelf } from "@botto/core/domain";

export const pinSlotNames = ["pin-1", "pin-2", "pin-3", "pin-4"] as const;
export type SpaceTabName = "main" | (typeof pinSlotNames)[number] | "more";

interface SpaceTab {
  readonly name: SpaceTabName;
  /** What the tab shows, shortened to fit the bar. */
  readonly label: string;
  /** What VoiceOver reads: the whole name. */
  readonly title: string;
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
  const titles = pinned.map(displayTitle);
  const labels = shortTitles(titles);
  const mainTitle = botName?.trim() || (main ? displayTitle(main) : "Main");
  // The iPhone bar fits five items. More takes the fourth pin's place.
  const visiblePins = pinned.length > pinSlotNames.length ? pinSlotNames.length - 1 : pinned.length;
  const overflow = pinned.slice(visiblePins);
  return {
    slots: [
      {
        name: "main",
        label: fit(mainTitle),
        title: mainTitle,
        badge: (main && needsYou(main) ? 1 : 0) + unpinned.filter(needsYou).length,
        hidden: false,
        space: main,
      },
      ...pinSlotNames.map((name, index) => {
        const item = index < visiblePins ? pinned[index] : undefined;
        return {
          name,
          label: item ? labels[index] : "",
          title: item ? titles[index] : "",
          badge: item && needsYou(item) ? 1 : 0,
          hidden: !item,
          space: item,
        };
      }),
      { name: "more", label: "More", title: "More", badge: overflow.filter(needsYou).length, hidden: !overflow.length },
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
  // Shortening can cut off the word that told two titles apart. Those labels start where their titles differ.
  const short = labels.map(fit);
  return short.map((label, index) => {
    const peers = short.flatMap((other, peer) => (peer !== index && sameWord(other, label) ? [peer] : []));
    if (!peers.length) return label;
    const shared = Math.max(...peers.map((peer) => sharedWords(words[index], words[peer])));
    return shared < words[index].length ? fit(words[index].slice(shared).join(" ")) : label;
  });
}

function fit(label: string) {
  const characters = Array.from(label);
  return characters.length > tabLabelLength ? `${characters.slice(0, tabLabelLength - 1).join("").trimEnd()}…` : label;
}

function sameWord(a: string, b: string) {
  return a.toLocaleLowerCase() === b.toLocaleLowerCase();
}

function sharedWords(a: readonly string[], b: readonly string[]) {
  let count = 0;
  while (count < a.length && count < b.length && sameWord(a[count], b[count])) count++;
  return count;
}
