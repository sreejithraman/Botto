import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { fixture } from "../../../../scripts/shared-fixtures.ts";
import {
  type ConnectionConfiguration,
  connectionRoutes,
  decodeConnectionConfiguration,
  encodeConnectionConfiguration,
  finalizePairing,
} from "./index.ts";

const lan = "http://192.168.1.20:3774";
const tailscale = "http://100.64.1.2:3774";
const tunnel = "https://botto.example.com";
const secureTailscale = "https://mac.tail1234.ts.net";
const legacyBytes = fixture("Pairing/single-route-t3-connection.json");
const multiRouteBytes = readFileSync(new URL("./fixtures/multi-route-t3-connection.json", import.meta.url), "utf8");

describe("Swift ConnectionConfiguration", () => {
  test.each([legacyBytes, multiRouteBytes])("round-trips the Swift bytes", (source) => {
    const configuration = decodeConnectionConfiguration(source)!;
    expect(configuration).toBeDefined();
    expect(encodeConnectionConfiguration(configuration)).toBe(source);
    expect(decodeConnectionConfiguration(encodeConnectionConfiguration({ ...configuration }))).toEqual(configuration);
  });

  test("reads the original single-route configuration and preserves its route and fields", () => {
    const configuration = decodeConnectionConfiguration(legacyBytes)!;
    expect(configuration).toMatchObject({
      serverURL: lan,
      t3: { accessToken: "fixture-access-token", workspaceRoot: "/Users/fixture/.botto/workspace" },
    });
    expect(configuration.alternateRoutes).toBeUndefined();
    expect(configuration.lastReachedRoute).toBeUndefined();
    expect(connectionRoutes(configuration)).toEqual([lan]);
  });

  test("reads multi-route state and emits Swift-style escaped slashes after a change", () => {
    const configuration = decodeConnectionConfiguration(multiRouteBytes)!;
    expect(configuration.alternateRoutes).toEqual([tailscale, tunnel]);
    expect(configuration.lastReachedRoute).toBe(tunnel);
    expect(configuration.artifactCacheOrigin).toBe(lan);
    expect(connectionRoutes(configuration)).toEqual([tunnel, "https://studio.example.com", tailscale]);
    const updated = { ...configuration, lastReachedRoute: tailscale };
    const encoded = encodeConnectionConfiguration(updated);
    expect(encoded).toContain('"lastReachedRoute":"http:\\/\\/100.64.1.2:3774"');
    expect(decodeConnectionConfiguration(encoded)).toEqual(updated);
  });

  test("supports an older configuration with no T3 or route fields", () => {
    const source = '{"id":"C75A3620-B1A1-4CEE-8EE1-DE2BAC826FEF","serverURL":"https://hermes.example","username":"user","password":"value","connectionHeaders":{}}';
    const previous = decodeConnectionConfiguration(source)!;
    expect(previous.t3).toBeUndefined();
    const updated = { ...previous, t3: { environmentID: "environment", accessToken: "bearer", label: "Host", projectID: "project", workspaceRoot: "/home/botto", providerInstanceID: "codex", model: "model" } };
    expect(decodeConnectionConfiguration(encodeConnectionConfiguration(updated))).toEqual(updated);
    for (const invalid of ["", "{}", legacyBytes.replace('"environmentID":"environment-fixture"', '"environmentID":1')]) {
      expect(decodeConnectionConfiguration(invalid)).toBeUndefined();
    }
  });
});

describe("saved routes and re-pairing", () => {
  const confirmation = {
    environmentID: "environment-fixture", projectID: "project-fixture",
    workspaceRoot: "/Users/fixture/.botto/workspace", route: lan,
  };
  const previous = () => decodeConnectionConfiguration(legacyBytes)!;
  const candidate = (serverURL = lan, alternateRoutes: string[] = [tunnel]): ConnectionConfiguration => ({
    ...previous(), id: "C75A3620-B1A1-4CEE-8EE1-DE2BAC826FEF", serverURL, alternateRoutes,
    t3: { environmentID: confirmation.environmentID, accessToken: "rotated" },
  });

  test("leads each scheme group with the last route and ignores stale or duplicate routes", () => {
    const routes = candidate(lan, [tailscale, tunnel, "https://BOTTO.example.com:443", secureTailscale, lan]);
    expect(connectionRoutes(routes)).toEqual([tunnel, secureTailscale, lan, tailscale]);
    expect(connectionRoutes({ ...routes, lastReachedRoute: tailscale })).toEqual([tunnel, secureTailscale, tailscale, lan]);
    expect(connectionRoutes({ ...routes, lastReachedRoute: secureTailscale })).toEqual([secureTailscale, tunnel, lan, tailscale]);
    expect(connectionRoutes({ ...routes, lastReachedRoute: "http://10.0.0.9:3774" })).toEqual([tunnel, secureTailscale, lan, tailscale]);
    expect(connectionRoutes({ ...routes, alternateRoutes: [tailscale], lastReachedRoute: tailscale })).toEqual([tailscale, lan]);
  });

  test("keeps the setup and exact primary when a saved route confirms the workspace", () => {
    const saved = { ...previous(), serverURL: "https://Studio.example:443" };
    const exchanged = candidate(lan, ["https://studio.example"]);
    const verified = { ...confirmation, route: "https://studio.example" };
    expect(finalizePairing(exchanged, verified, saved)).toMatchObject({
      id: saved.id, serverURL: saved.serverURL, alternateRoutes: [lan], lastReachedRoute: verified.route,
      t3: { accessToken: "rotated", projectID: confirmation.projectID, workspaceRoot: confirmation.workspaceRoot },
    });
  });

  test("keeps the cache origin but excludes the old primary if it was not approved", () => {
    const saved = { ...previous(), alternateRoutes: [tunnel] };
    const verified = { ...confirmation, route: tunnel };
    const finalized = finalizePairing(candidate(tunnel, []), verified, saved);
    expect(finalized).toMatchObject({ id: saved.id, serverURL: tunnel, artifactCacheOrigin: lan });
    expect(finalized.alternateRoutes).toBeUndefined();
    expect(finalized.lastReachedRoute).toBeUndefined();
    expect(connectionRoutes(finalized)).toEqual([tunnel]);
  });

  test("keeps the new setup when only a new route or a different workspace confirms it", () => {
    const saved = previous();
    const exchanged = candidate();
    for (const verified of [
      { ...confirmation, route: tunnel },
      { ...confirmation, projectID: "other-project" },
      { ...confirmation, workspaceRoot: confirmation.workspaceRoot + "-other" },
    ]) {
      const finalized = finalizePairing(exchanged, verified, saved);
      expect(finalized.id).toBe(exchanged.id);
      expect(finalized.artifactCacheOrigin).toBeUndefined();
    }
    expect(finalizePairing(exchanged, { ...confirmation, workspaceRoot: "/cafe\u0301" }, {
      ...saved, t3: { ...saved.t3!, workspaceRoot: "/caf\u00e9" },
    }).id).toBe(exchanged.id);
  });

  test("cannot save a route or environment the pairing did not authorize", () => {
    const exchanged = candidate();
    expect(() => finalizePairing(exchanged, { ...confirmation, route: "https://other.example" }, previous()))
      .toThrow(expect.objectContaining({ code: "unreviewedRoute" }));
    expect(() => finalizePairing(exchanged, { ...confirmation, environmentID: "other-environment" }, previous()))
      .toThrow(expect.objectContaining({ code: "differentEnvironment" }));
  });
});
