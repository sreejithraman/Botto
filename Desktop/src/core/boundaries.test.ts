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

  test("the shelf reads only the contract, so the window can use its rules", () => {
    expect(imports("shelf.ts")).toEqual(["../contract/model.ts", "../contract/pinOrder.ts"]);
  });

  test("request rules read only the contract, so the window can use them", () => {
    expect(imports("requests.ts")).toEqual(["../contract/model.ts"]);
  });

  test("the paired-phone watch reads only the contract, so the window and the menu bar item share it", () => {
    expect(imports("pairedPhone.ts")).toEqual(["../contract/service.ts"]);
  });

  test("look rules share only the contract and avatar catalog across processes", () => {
    expect(imports("look.ts")).toEqual(["../contract/model.ts", "./avatarCatalog.json"]);
  });

  test("Space icon rules share only the contract and icon style across processes", () => {
    expect(imports("spaceIcon.ts")).toEqual([
      "../contract/model.ts",
      "../contract/oneOffModelCall.ts",
      "../contract/service.ts",
      "./spaceIconStyle.json",
    ]);
  });

  test("only the wire module reaches T3's contracts", () => {
    for (const name of sources) {
      const reaches = imports(name).some((source) => source.includes("vendor/t3-contracts") || source.startsWith("effect"));
      expect(reaches, name).toBe(name === "wire.ts");
    }
  });
});
