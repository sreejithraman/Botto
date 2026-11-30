// Phone pairing checked against the fixture BottoCore's Swift tests read
// (Tests/BottoCoreTests/Fixtures/Pairing/desktop-pairing.json, DesktopPairingFixtureTests in
// PairingRoutesTests.swift), so the link Desktop writes is the link the phone reads.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import type { PairingRoute } from "../../contract/model.ts";
import { pairingLinkCode, pairingOrigin, phonePairingLink, phonePairingRoutes } from "./pairing.ts";

interface Fixture {
  readonly addresses: readonly { readonly input: string; readonly allowHTTP: boolean; readonly origin: string | null }[];
  readonly printed: string;
  readonly links: readonly {
    readonly name: string;
    readonly lan?: string;
    readonly tailscale?: string;
    readonly tunnel: string;
    readonly routes: readonly PairingRoute[];
    readonly link: string | null;
    readonly code: string | null;
  }[];
}

const fixture = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../../Tests/BottoCoreTests/Fixtures/Pairing/desktop-pairing.json"), "utf8"),
) as Fixture;

describe("phone pairing shared with BottoCore", () => {
  test("pairing addresses follow PairingAddress", () => {
    expect(fixture.addresses.length).toBeGreaterThan(20);
    for (const { input, allowHTTP, origin } of fixture.addresses) {
      expect(pairingOrigin(input, { allowHTTP }) ?? null, `${JSON.stringify(input)} allowing HTTP: ${allowHTTP}`).toBe(origin);
    }
  });

  test.each(fixture.links)("$name", (entry) => {
    const routes = phonePairingRoutes(
      { ...(entry.lan !== undefined ? { lan: entry.lan } : {}), ...(entry.tailscale !== undefined ? { tailscale: entry.tailscale } : {}) },
      entry.tunnel,
    );
    expect(routes).toEqual(entry.routes);
    const link = phonePairingLink(fixture.printed, routes.flatMap((route) => (route.origin !== undefined ? [route.origin] : [])));
    expect(link ?? null).toBe(entry.link);
    expect((link && pairingLinkCode(link)) ?? null).toBe(entry.code);
  });
});
