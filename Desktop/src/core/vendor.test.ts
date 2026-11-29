import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const desktop = join(import.meta.dirname, "../..");
const read = (path: string) => JSON.parse(readFileSync(join(desktop, path), "utf8")) as Record<string, unknown>;

// `npm run sync:t3-contracts -- --check` proves the files match upstream; this
// proves they come from the engine Botto runs, so bumping the pin needs a sync.
test("the vendored contracts come from the pinned engine's commit", () => {
  const pin = read("../scripts/t3-engine-pin.json");
  const vendored = read("vendor/t3-contracts/PIN.json");
  expect(vendored["commit"]).toBe(pin["commit"]);
  expect(vendored["ref"]).toBe(pin["ref"]);
});
