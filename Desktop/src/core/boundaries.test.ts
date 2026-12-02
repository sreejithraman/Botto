import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const core = import.meta.dirname;
const sources = readdirSync(core).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
const imports = (name: string) =>
  [...readFileSync(join(core, name), "utf8").matchAll(/^import[^"]*"([^"]+)"/gmu)].map((match) => match[1] ?? "");

describe("the T3 client's boundaries", () => {
  test("imports neither Electron nor the UI", () => {
    for (const name of sources) {
      for (const source of imports(name)) {
        expect(source, name).not.toMatch(/^electron|react|^open-bot-avatar|\/renderer\/|\/ui\/|\/main\//u);
      }
    }
  });

  test("the paired-phone watch reads only the contract, so the window and the menu bar item share it", () => {
    expect(imports("pairedPhone.ts")).toEqual(["@botto/core/contract"]);
  });

  test("reaches T3 contracts through the shared wire module", () => {
    for (const name of sources) {
      for (const source of imports(name)) {
        expect(source, name).not.toMatch(/vendor\/t3-contracts|^effect(?:\/|$)/u);
      }
    }
  });
});
