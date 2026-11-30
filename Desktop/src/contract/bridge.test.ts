import { describe, expect, test } from "vitest";

import { opensWithDefaultApp } from "./bridge.ts";

describe("what Open with Default App opens", () => {
  test("documents, pictures and media, whatever the case", () => {
    for (const name of ["plan.md", "outputs/trip/Day 1.PDF", "C:\\bot\\outputs\\plan.md", "chart.png", "budget.xlsx", "talk.m4a", "notes.TXT", "a.b.csv"]) {
      expect(opensWithDefaultApp(name), name).toBe(true);
    }
  });

  test("nothing that could act when opened, nor a kind nobody listed", () => {
    for (const name of [
      "run.command", "Setup.app", "setup.sh", "budget.py", "chart.html", "drawing.svg", "go.webloc", "a.scpt",
      "b.pkg", "tool.jar", "x.terminal", "plan.md.command", "report.pdf.app", "Makefile", ".md", "outputs/.pdf", "C:\\bot\\outputs\\.pdf", "C:\\bot.pdf\\outputs\\run", "plan.", "",
    ]) {
      expect(opensWithDefaultApp(name), name).toBe(false);
    }
  });
});
