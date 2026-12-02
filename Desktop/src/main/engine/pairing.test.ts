import { describe, expect, it } from "vitest";

import { PairingOutput } from "./pairing.ts";
import { pairingLinkCode, phonePairingLink, phonePairingRoutes, routePairingURL } from "@botto/core/pairing";

describe("PairingOutput", () => {
  it("takes the pairing URL and app link and leaves other lines", () => {
    const output = new PairingOutput();
    expect(output.consume("T3 Code server is ready.")).toBe(false);
    expect(output.consume("  Pairing URL: http://192.168.1.5:3774/pair#token=abc  ")).toBe(true);
    expect(output.consume("App link: t3code://pair?pairingUrl=x")).toBe(true);
    expect(output.pairingURL).toBe("http://192.168.1.5:3774/pair#token=abc");
    expect(output.appLink).toBe("t3code://pair?pairingUrl=x");
  });
});

describe("routePairingURL", () => {
  const raw = "http://192.168.1.5:3774/pair#token=abc";

  it("moves the credential onto the route", () => {
    expect(routePairingURL(raw, "http://127.0.0.1:3774")).toBe("http://127.0.0.1:3774/pair#token=abc");
    expect(routePairingURL(raw, "http://100.64.1.2:3774/")).toBe("http://100.64.1.2:3774/pair#token=abc");
  });

  it("takes the route's scheme and port, or none", () => {
    expect(routePairingURL(raw, "https://botto.example.ts.net")).toBe("https://botto.example.ts.net/pair#token=abc");
  });

  it("refuses a URL without a token", () => {
    expect(routePairingURL("http://192.168.1.5:3774/pair", "http://127.0.0.1:3774")).toBeUndefined();
    expect(routePairingURL("http://192.168.1.5:3774/pair#token=", "http://127.0.0.1:3774")).toBeUndefined();
    expect(routePairingURL("http://192.168.1.5:3774/pair#code=abc", "http://127.0.0.1:3774")).toBeUndefined();
  });

  it("refuses anything but a plain web origin", () => {
    for (const route of [
      "ftp://127.0.0.1:3774",
      "http://user:pass@127.0.0.1:3774",
      "http://127.0.0.1:3774/path",
      "http://127.0.0.1:3774/?query",
      "http://127.0.0.1:3774/#fragment",
      "http://127.0.0.1:0",
      "not a url",
    ]) {
      expect(routePairingURL(raw, route), route).toBeUndefined();
    }
    expect(routePairingURL("t3code://pair#token=abc", "http://127.0.0.1:3774")).toBeUndefined();
    expect(routePairingURL("http://me@192.168.1.5:3774/pair#token=abc", "http://127.0.0.1:3774")).toBeUndefined();
  });
});

describe("phone pairing", () => {
  const printed = "http://192.168.1.5:3774/pair#token=7KQ2MZ9WD4HT";

  it("writes each further route percent-encoded after the credential", () => {
    expect(phonePairingLink(printed, ["http://192.168.1.20:3774", "http://[fe80::1]:3774", "https://botto.example.com"])).toBe(
      "http://192.168.1.20:3774/pair#token=7KQ2MZ9WD4HT&route=http%3A%2F%2F%5Bfe80%3A%3A1%5D%3A3774&route=https%3A%2F%2Fbotto.example.com",
    );
    expect(phonePairingLink(printed, [])).toBeUndefined();
    expect(phonePairingLink("http://192.168.1.5:3774/pair", ["http://192.168.1.20:3774"])).toBeUndefined();
  });

  it("reads the code out of a link", () => {
    expect(pairingLinkCode(`${printed}&route=x`)).toBe("7KQ2MZ9WD4HT");
    expect(pairingLinkCode("http://192.168.1.5:3774/pair#token=")).toBeUndefined();
    expect(pairingLinkCode("not a link")).toBeUndefined();
  });

  it("names a missing route apart from one a phone can't use", () => {
    expect(phonePairingRoutes({ lan: "http://8.8.8.8:3774" }, "  https://Botto.Example.com/  ")).toEqual([
      { kind: "lan", problem: "unusable" },
      { kind: "tailscale", problem: "missing" },
      { kind: "tunnel", origin: "https://botto.example.com" },
    ]);
  });
});
