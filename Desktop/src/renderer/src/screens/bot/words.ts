/**
 * How the bot's page names things, from BottoMac's `MacBrainSummary` and
 * `T3RoutineSchedule.macSummary` (Mac/MacPresentation.swift).
 */
import type { ModelOption, ModelRef, RoutineSchedule } from "../../../../contract/model.ts";

/** `skills/trip-planner/SKILL.md` and `trip-planner` both read as "Trip Planner". */
export function skillName(path: string): string {
  const parts = path.split("/").filter(Boolean);
  // A skill's file is its folder's SKILL.md; name it by the folder.
  const last = parts.at(-1) ?? path;
  const file = /^skill\.md$/iu.test(last) && parts.length > 1 ? (parts.at(-2) ?? last) : last;
  const base = file.replace(/\.[^.]+$/u, "");
  return base
    .replace(/[-_]+/gu, " ")
    .trim()
    .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

/** The workspace file to read for a skill: a Markdown path as given, or a folder's SKILL.md. */
export function skillFile(path: string): string {
  const relative = path.startsWith("skills/") ? path : `skills/${path}`;
  return /\.(md|markdown)$/iu.test(relative) ? relative : `${relative}/SKILL.md`;
}

export const everyDay: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
export const weekdays: readonly number[] = [1, 2, 3, 4, 5];
export const weekends: readonly number[] = [0, 6];

const same = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && [...a].sort().every((day, index) => day === [...b].sort()[index]);

/** "Weekdays · 8:00 AM"; with `chosenDays`, other days are named ("Mon, Wed, Fri · 7:30 AM"). */
export function scheduleWords(
  schedule: RoutineSchedule | undefined,
  options: { readonly chosenDays?: boolean; readonly locale?: string } = {},
): string {
  if (!schedule) return "Custom schedule";
  const time = new Date(2026, 0, 4, schedule.hour, schedule.minute).toLocaleTimeString(options.locale, {
    hour: "numeric",
    minute: "2-digit",
  });
  let days: string;
  if (same(schedule.days, everyDay)) days = "Every day";
  else if (same(schedule.days, weekdays)) days = "Weekdays";
  else if (same(schedule.days, weekends)) days = "Weekends";
  else if (options.chosenDays) {
    // Monday first, as BottoMac lists them.
    days = [...schedule.days]
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
      .map((day) => dayName(day, "short", options.locale))
      .join(", ");
  } else days = "Some days";
  return `${days} · ${time}`;
}

/** The name of day 0 (Sunday) through 6. */
export function dayName(day: number, width: "short" | "long", locale?: string): string {
  // 4 January 2026 was a Sunday.
  return new Date(2026, 0, 4 + day).toLocaleDateString(locale, { weekday: width });
}

/** The model a bot's default names, from the listed options; a model no longer listed keeps its own name. */
export function defaultModelOf(
  reference: ModelRef | undefined,
  options: readonly ModelOption[],
): { readonly option?: ModelOption; readonly label: string } | undefined {
  if (!reference) return undefined;
  const option = options.find(
    (candidate) => candidate.providerInstanceId === reference.providerInstanceId && candidate.modelId === reference.model,
  );
  return option ? { option, label: option.label } : { label: reference.model };
}
