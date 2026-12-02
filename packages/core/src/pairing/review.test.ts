import { describe, expect, test } from "vitest";
import { fixture } from "../../../../scripts/shared-fixtures.ts";
import { pairingOrigin, reviewPairing } from "./index.ts";

const lan = "http://192.168.1.20:3774";
const tailscale = "http://100.64.1.2:3774";
const tunnel = "https://botto.example.com";
const link = (origin: string, routes: string[]) =>
  origin + "/pair#token=Ab%2bc" + routes.map((route) => "&route=" + encodeURIComponent(route)).join("");

describe("phone pairing review", () => {
  test("reads a web link, both deep link forms, and a typed address and code", () => {
    const origin = "https://host.example:1234";
    const web = origin + "/pair#token=a%2Bb";
    const review = { credential: "a+b", routes: [origin] };
    expect(reviewPairing(" " + web + " ")).toEqual(review);
    expect(reviewPairing("t3code://pair?url=" + encodeURIComponent(origin) + "&credential=a%2Bb")).toEqual(review);
    expect(reviewPairing("t3code://pair?pairingUrl=" + encodeURIComponent(web))).toEqual(review);
    expect(reviewPairing(origin, " a+b ")).toEqual(review);
    expect(reviewPairing(origin + "/pair#token=a+b")).toEqual(review);
    expect(reviewPairing("t3code://pair?pairingUrl=" + encodeURIComponent(origin) + "&token=a+b")).toEqual(review);
    expect(() => reviewPairing("t3code://user@pair?url=" + encodeURIComponent(origin))).toThrow(expect.objectContaining({ code: "invalidOrigin" }));
    expect(() => reviewPairing("file:///tmp", "token")).toThrow(expect.objectContaining({ code: "invalidOrigin" }));
    expect(() => reviewPairing(origin)).toThrow(expect.objectContaining({ code: "missingCredential" }));
  });

  test("a manually typed code uses only the typed web origin", () => {
    const web = link(lan, [tunnel]);
    expect(reviewPairing(web, "new-code")).toEqual({ credential: "new-code", routes: [lan] });
    expect(() => reviewPairing("t3code://pair?pairingUrl=" + encodeURIComponent(web), "new-code"))
      .toThrow(expect.objectContaining({ code: "invalidOrigin" }));
  });

  test("reviews every route written by Desktop using the shared fixture", () => {
    const { links } = JSON.parse(fixture("Pairing/desktop-pairing.json")) as {
      links: { name: string; link: string | null; code: string | null; routes: { origin?: string }[] }[];
    };
    for (const entry of links) {
      if (entry.link === null) continue;
      const review = { credential: entry.code, routes: entry.routes.flatMap(({ origin }) => origin ?? []) };
      expect(reviewPairing(entry.link), entry.name).toEqual(review);
      expect(reviewPairing("t3code://pair?pairingUrl=" + encodeURIComponent(entry.link)), entry.name).toEqual(review);
    }
  });

  test("drops invalid alternates, strips paths, and compares scheme, host and effective port", () => {
    const routes = [
      "https://Botto.Example.com:443",
      "http://100.64.1.2:3774/prefix?q=1",
      "HTTPS://botto.example.com:8443",
    ];
    expect(reviewPairing(link(tunnel, routes)).routes).toEqual([tunnel, tailscale, tunnel + ":8443"]);
    expect(reviewPairing(link(tunnel, ["http://192.168.1.20:80"])).routes).toEqual([tunnel, "http://192.168.1.20"]);
    expect(reviewPairing(link(tunnel, ["ftp://host.example", "https://user:pass@host.example", lan])).routes).toEqual([tunnel, lan]);
    expect(reviewPairing(link(lan, [tunnel, "http://8.8.8.8", "http://botto.example.com"])).routes).toEqual([lan, tunnel]);
    expect(() => reviewPairing(link("http://public.example", [tunnel]))).toThrow(expect.objectContaining({ code: "insecureHTTP" }));
  });

  test("counts four advertised alternates as too many, even if some would be dropped", () => {
    const four = link(lan, [tailscale, tunnel, "http://192.168.1.22"]);
    expect(reviewPairing(four).routes).toHaveLength(4);
    for (const input of [four + "&route", "t3code://pair?pairingUrl=" + encodeURIComponent(four + "&route=")]) {
      expect(() => reviewPairing(input)).toThrow(expect.objectContaining({ code: "tooManyRoutes" }));
    }
  });
});

test.each([
  "", "https://", "https:example.com", "https:///example.com", "ftp://example.com",
  "https://user:password@example.com", "https://user@example.com", "https://example.com?token=private",
  "https://example.com?", "https://example.com#private", "https://example.com#",
  "https://example.com/api", "https://example.com/..", "https://example.com/%2e%2e",
  "https://example.com/%2f", "https://example.com/%5c", "https://example.com/%",
  "https://example.com/%GG", "https://example.com/%00", "https://example.com:0",
  "https://example.com:65536", "https://example.com:", "https://example.com:abc",
  "https://example.com\\@evil.example", " https://example.com", "https://example.com\n",
  "https://exam\tple.com", "https://example.com\u007f", "https://example.com\u200b",
  "https://%65xample.com", "https://example..com", "https://-example.com", "https://[garbage]",
  "https://127.1", "https://999.999.999.999", "https://[::ffff:01.2.3.4]", "t3code://pair", "custom://connect",
])("rejects an untrusted address without silently normalizing it (%j)", (input) => {
  expect(pairingOrigin(input, { allowHTTP: true })).toBeUndefined();
});

test("normalizes valid origins and only allows local HTTP with consent", () => {
  expect(pairingOrigin("https://BOTTO.example/")).toBe("https://botto.example");
  expect(pairingOrigin("https://[::1]:9119")).toBe("https://[::1]:9119");
  expect(pairingOrigin("https://my-host.trycloudflare.com")).toBe("https://my-host.trycloudflare.com");
  expect(pairingOrigin("https://192.168.1.2")).toBe("https://192.168.1.2");
  expect(pairingOrigin(lan)).toBeUndefined();
  expect(pairingOrigin(lan, { allowHTTP: true })).toBe(lan);
  expect(pairingOrigin("http://localhost:9119", { allowHTTP: true })).toBe("http://localhost:9119");
  for (const host of ["public.example", "example.10.0.0.1", "[fc::1]"]) {
    expect(pairingOrigin("http://" + host, { allowHTTP: true })).toBeUndefined();
  }
  expect(pairingOrigin(tunnel + "/" + "x".repeat(4096))).toBeUndefined();
  expect(pairingOrigin("🦀".repeat(1025))).toBeUndefined();
});
