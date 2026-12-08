import { expect, test } from "vitest";
import { mimeTypeOf, previewKind } from "./fileKinds.ts";

test.each([
  ["notes.txt", "text/plain", "text"],
  ["activity.LOG", "text/plain", "text"],
  ["plants.csv", "text/csv", "table"],
  ["measurements.tsv", "text/tab-separated-values", "table"],
  ["plan.json", "application/json", "json"],
  ["water.ts", "text/x-typescript", "code"],
  ["water.cts", "text/x-typescript", "code"],
  ["water.mts", "text/x-typescript", "code"],
  ["common.cjs", "text/javascript", "code"],
  ["garden.py", "text/x-python", "code"],
  ["script.sh", "application/x-sh", "code"],
] as const)("classifies %s for its reply preview", (name, mime, kind) => {
  expect(mimeTypeOf(name)).toBe(mime);
  expect(previewKind(name, mime)).toBe(kind);
  expect(previewKind(name, "application/octet-stream")).toBe(kind);
});
