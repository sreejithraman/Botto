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

/**
 * The widest label that keeps five tabs and their gaps on an iPhone SE, in Latin letters; a wide (East Asian)
 * character counts as two. Longer labels end in an ellipsis.
 */
const tabLabelWidth = 10;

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
  // Shortening can cut off what told two titles apart. Those keep both ends, as a middle-truncated label does.
  const short = labels.map((label) => fit(label));
  const folded = short.map((label) => label.toLocaleLowerCase());
  return short.map((label, index) => (
    folded.indexOf(folded[index]) !== folded.lastIndexOf(folded[index]) ? fit(titles[index], "middle") : label
  ));
}

const wide = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u;

const width = (character: string) => (wide.test(character) ? 2 : 1);

/** The leading characters that fit in `limit`. */
function take(characters: readonly string[], limit: number) {
  const kept: string[] = [];
  let used = 0;
  for (const character of characters) {
    used += width(character);
    if (used > limit) break;
    kept.push(character);
  }
  return kept;
}

function fit(label: string, keep: "start" | "middle" = "start") {
  const characters = Array.from(label);
  if (characters.reduce((sum, character) => sum + width(character), 0) <= tabLabelWidth) return label;
  const budget = tabLabelWidth - 1; // The ellipsis takes one.
  const head = take(characters, keep === "start" ? budget : Math.ceil(budget / 2)).join("").trimEnd();
  if (keep === "start") return `${head}…`;
  const tail = take([...characters].reverse(), Math.floor(budget / 2)).reverse().join("").trimStart();
  return `${head}…${tail}`;
}
