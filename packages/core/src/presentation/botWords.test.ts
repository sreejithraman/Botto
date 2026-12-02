import { describe, expect, it } from "vitest";

import { dayName, defaultModelOf, scheduleWords, skillFile, skillName } from "./botWords.ts";

describe("the bot page's words", () => {
  it("names a skill by its folder or file, as BottoMac does", () => {
    expect(skillName("skills/trip-planner/SKILL.md")).toBe("Trip Planner");
    expect(skillName("weekly_review")).toBe("Weekly Review");
    expect(skillName("skills/notes.md")).toBe("Notes");
  });

  it("reads a skill's own file", () => {
    expect(skillFile("skills/trip-planner/SKILL.md")).toBe("skills/trip-planner/SKILL.md");
    expect(skillFile("trip-planner")).toBe("skills/trip-planner/SKILL.md");
    expect(skillFile("notes.markdown")).toBe("skills/notes.markdown");
  });

  it("says a schedule in plain words", () => {
    expect(scheduleWords({ hour: 8, minute: 0, days: [1, 2, 3, 4, 5] }, { locale: "en-US" })).toBe("Weekdays · 8:00 AM");
    expect(scheduleWords({ hour: 17, minute: 30, days: [6, 0] }, { locale: "en-US" })).toBe("Weekends · 5:30 PM");
    expect(scheduleWords({ hour: 7, minute: 5, days: [0, 1, 2, 3, 4, 5, 6] }, { locale: "en-US" })).toBe("Every day · 7:05 AM");
    expect(scheduleWords({ hour: 17, minute: 0, days: [5] }, { locale: "en-US" })).toBe("Some days · 5:00 PM");
    expect(scheduleWords({ hour: 7, minute: 30, days: [5, 1, 0] }, { locale: "en-US", chosenDays: true })).toBe(
      "Mon, Fri, Sun · 7:30 AM",
    );
    expect(scheduleWords(undefined)).toBe("Custom schedule");
    expect(dayName(0, "long", "en-US")).toBe("Sunday");
  });

  it("finds the default model among the options, or keeps its own name", () => {
    const options = [{ id: "a", providerInstanceId: "claude", providerName: "Claude", modelId: "opus", label: "Opus" }];
    expect(defaultModelOf({ providerInstanceId: "claude", model: "opus" }, options)?.label).toBe("Opus");
    expect(defaultModelOf({ providerInstanceId: "codex", model: "gpt-x" }, options)).toEqual({ label: "gpt-x" });
    expect(defaultModelOf(undefined, options)).toBeUndefined();
  });
});
