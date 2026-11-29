// Rules shared with BottoCore, read from the same fixtures its Swift tests read
// (Tests/BottoCoreTests/T3/T3SharedFixtureTests.swift, PairingRoutesTests.swift).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { readSavedPairing } from "./engineService.ts";
import { stableID } from "./identity.ts";
import { encodeManifest, readManifest } from "./manifest.ts";

const fixtures = join(import.meta.dirname, "../../../Tests/BottoCoreTests/Fixtures");
const fixture = (path: string) => readFileSync(join(fixtures, path), "utf8");

describe("fixtures shared with BottoCore", () => {
  test("stable IDs match every client", () => {
    const cases = JSON.parse(fixture("T3/stable-ids.json")) as { name: string; id: string }[];
    expect(cases.length).toBeGreaterThan(0);
    for (const entry of cases) expect(stableID(entry.name)).toBe(entry.id);
  });

  test("bot.json round-trips byte for byte", () => {
    const source = fixture("T3/bot-manifest.json");
    const manifest = readManifest(source);
    expect(manifest?.displayName).toBe("Pip");
    expect(manifest?.mainThreadID).toBe("4A6F1C2B-0D3E-4F5A-8B9C-1D2E3F4A5B6C");
    expect(manifest && encodeManifest(manifest)).toBe(source);
  });

  test("a saved pairing reads BottoCore's T3Connection", () => {
    const saved = JSON.parse(fixture("Pairing/single-route-t3-connection.json")) as { t3: unknown };
    expect(readSavedPairing(JSON.stringify(saved.t3))).toEqual({
      environmentID: "environment-fixture",
      label: "Studio Mac",
      accessToken: "fixture-access-token",
      projectID: "project-fixture",
      workspaceRoot: "/Users/fixture/.botto/workspace",
      providerInstanceID: "codex",
      model: "gpt-fixture",
    });
  });
});

describe("bot.json beyond the shared fixture", () => {
  test("keys and looks this build doesn't model are kept", () => {
    const source = `{"displayName":"Kit","avatar":{"shape":"recipe:v1:abc","custom":true,"bottoPreviewSHA256":"ff"},"future":[1]}`;
    const manifest = readManifest(source);
    if (!manifest) throw new Error("unreadable");
    const written = JSON.parse(encodeManifest({ ...manifest, mainThreadID: "main" })) as Record<string, unknown>;
    expect(written).toEqual({
      displayName: "Kit",
      description: "",
      avatar: { shape: "recipe:v1:abc", custom: true, bottoPreviewSHA256: "ff" },
      future: [1],
      mainThreadID: "main",
    });
    expect(readManifest("[]")).toBeUndefined();
    expect(readManifest('{"description":"no name"}')).toBeUndefined();
  });

  test("empty containers are written as Swift writes them", () => {
    const manifest = readManifest(`{"displayName":"Kit","list":[],"map":{}}`);
    expect(manifest && encodeManifest(manifest)).toBe(
      `{\n  "description" : "",\n  "displayName" : "Kit",\n  "list" : [\n\n  ],\n  "map" : {\n\n  }\n}\n`,
    );
  });
});
