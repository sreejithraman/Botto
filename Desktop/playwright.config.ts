import { defineConfig, type ReporterDescription } from "@playwright/test";

// Keep macOS integration cases on the Mac PR runner. Main and local runs use the full suite.
const macosTag = /(?:^|\s)@macos(?:\s|$)/;
const ciSuite = process.env["BOTTO_E2E_CI_SUITE"];
const ciReporters: ReporterDescription[] = [["list"], ["html", { open: "never" }]];
if (ciSuite === "linux") ciReporters.push(["json", { outputFile: "test-results/playwright.json" }]);

export default defineConfig({
  testDir: "tests/e2e",
  ...(ciSuite === "linux" ? { grepInvert: macosTag } : {}),
  ...(ciSuite === "macos" ? { grep: macosTag } : {}),
  outputDir: "test-results",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  forbidOnly: Boolean(process.env["CI"]),
  retries: 0,
  workers: process.env["CI"] ? 1 : 2,
  reporter: process.env["CI"] ? ciReporters : "list",
});
