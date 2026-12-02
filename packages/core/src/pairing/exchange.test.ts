import { expect, test, vi } from "vitest";
import type { RequestSignal } from "../platform.ts";
import { Http, type HttpRequest, PhonePairingExchange, type Platform } from "../t3/index.ts";
import { reviewPairing } from "./index.ts";

const lan = "http://192.168.1.20:3774";
const tailscale = "http://100.64.1.2:3774";
const tunnel = "https://botto.example.com";
const probe = "/.well-known/t3/environment";
const exchange = "/oauth/token";
const ticket = "/api/auth/websocket-ticket/rpc";
const environment = { environmentId: "env", label: "Host", serverVersion: "2.0", orchestrationProtocolVersion: 2 };
const token = { token_type: "Bearer", access_token: "access" };

function review(...routes: string[]) {
  const [primary, ...others] = routes;
  return reviewPairing(primary + "/pair#token=a%2Bb%3Dc" + others.map((route) => "&route=" + encodeURIComponent(route)).join(""));
}

function transport(reply: (url: URL, init: HttpRequest, signal?: RequestSignal) => Response | Promise<Response>) {
  const fetchWithTimeout = vi.fn<Platform["fetchWithTimeout"]>(
    async (url, init, _timeout, signal) => reply(new URL(url), init, signal),
  );
  const pairing = new PhonePairingExchange({ fetchWithTimeout, randomUUID: () => "C75A3620-B1A1-4CEE-8EE1-DE2BAC826FEF" });
  return { pairing, fetchWithTimeout, requested: () => fetchWithTimeout.mock.calls.map(([url]) => url) };
}

test("exchanges the phone credential and uses W64's ticket client on the reached route", async () => {
  const { pairing, fetchWithTimeout } = transport((url, init) => {
    switch (url.pathname) {
      case probe:
        expect(init.method).toBe("GET");
        expect(init.headers).toBeUndefined();
        return Response.json(environment);
      case exchange:
        expect(init.method).toBe("POST");
        expect(init.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
        expect(new Set(String(init.body).split("&"))).toEqual(new Set([
          "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Atoken-exchange",
          "subject_token=a%2Bb%3Dc",
          "subject_token_type=urn%3At3%3Aparams%3Aoauth%3Atoken-type%3Aenvironment-bootstrap",
          "requested_token_type=urn%3Aietf%3Aparams%3Aoauth%3Atoken-type%3Aaccess_token",
          "client_label=Botto+iOS", "client_device_type=mobile", "client_os=ios",
        ]));
        return Response.json(token);
      case ticket:
        expect(init.method).toBe("POST");
        expect(init.headers).toEqual({ Authorization: "Bearer access" });
        return Response.json({ ticket: "short", expiresAt: "2026-11-24T12:34:56.123Z" });
      default: throw new Error("Unexpected request");
    }
  });
  const saved = await pairing.exchange(review(tunnel), { clientLabel: "Botto iOS" });
  expect(saved).toEqual({
    id: "C75A3620-B1A1-4CEE-8EE1-DE2BAC826FEF", serverURL: tunnel,
    username: "", password: "", connectionHeaders: {}, installID: "env",
    t3: { environmentID: "env", label: "Host", accessToken: "access" },
  });
  await expect(new Http(fetchWithTimeout).socketTicket(saved.serverURL, saved.t3!.accessToken)).resolves.toBe("short");
  expect(fetchWithTimeout.mock.calls.every(([, init]) => init.redirect === "manual")).toBe(true);
});

test("saves only routes approved in this review and never sends HTTP without consent", async () => {
  const { pairing, requested } = transport((url) => Response.json(url.pathname === probe ? environment : token));
  await expect(pairing.exchange(review(lan))).rejects.toMatchObject({ code: "insecureHTTP" });
  expect(requested()).toEqual([]);
  const saved = await pairing.exchange(review(lan, tailscale, tunnel));
  expect(saved).toMatchObject({ serverURL: tunnel });
  expect(saved.alternateRoutes).toBeUndefined();
  expect(saved.lastReachedRoute).toBeUndefined();
  expect(requested()).toEqual([tunnel + probe, tunnel + exchange]);
});

test("prefers HTTPS, then moves on after a proven unsent exchange and saves the reached route", async () => {
  const { pairing, requested } = transport((url) => {
    if (url.pathname === probe) return Response.json(environment);
    if (url.origin === tunnel) throw new Error("Refused", { cause: { code: "ECONNREFUSED" } });
    return Response.json(token);
  });
  const saved = await pairing.exchange(review(lan, tunnel, lan), { allowHTTP: true });
  expect(requested()).toEqual([tunnel + probe, tunnel + exchange, lan + probe, lan + exchange]);
  expect(saved).toMatchObject({ serverURL: lan, alternateRoutes: [tunnel], lastReachedRoute: lan });
});

test.each([
  ["timeout", () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }],
  ["connection lost", () => { throw new Error("connection lost", { cause: { code: "ECONNRESET" } }); }],
  ["gateway", () => new Response("", { status: 504 })],
  ["relay refusal", () => new Response("Unauthorized", { status: 401 })],
  ["unavailable", () => new Response("Unavailable", { status: 503 })],
  ["server error", () => Response.json({ code: "internal_error" }, { status: 500 })],
  ["request error", () => Response.json({ code: "invalid_request" }, { status: 400 })],
  ["redirect", () => Response.redirect("https://elsewhere.example", 307)],
  ["unreadable success", () => new Response("<html>")],
  ["unsupported token", () => Response.json({ ...token, token_type: "DPoP" })],
] as const)("stops and retires an ambiguous code after %s", async (_, post) => {
  const { pairing, requested } = transport((url) => url.pathname === probe ? Response.json(environment) : post());
  const input = review(lan, tunnel);
  const options = { allowHTTP: true };
  await expect(pairing.exchange(input, options)).rejects.toMatchObject({ code: "codeMayBeUsed" });
  await expect(pairing.exchange(input, options)).rejects.toMatchObject({ code: "codeMayBeUsed" });
  expect(requested()).toEqual([tunnel + probe, tunnel + exchange]);
});

test("treats T3's own 401 auth_invalid as a terminal refusal", async () => {
  const { pairing, requested } = transport((url) => url.pathname === probe
    ? Response.json(environment)
    : Response.json({ code: "auth_invalid" }, { status: 401 }));
  const input = review(lan, tunnel);
  await expect(pairing.exchange(input, { allowHTTP: true })).rejects.toMatchObject({ code: "credentialRefused" });
  await expect(pairing.exchange(input, { allowHTTP: true })).rejects.toMatchObject({ code: "codeMayBeUsed" });
  expect(requested()).toEqual([tunnel + probe, tunnel + exchange]);
});

test.each([probe, exchange])("settles cancellation at %s even if an adapter only supports deadlines", async (stage) => {
  const controller = new AbortController();
  const entered = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<Response>();
  let held = false;
  const { pairing, requested, fetchWithTimeout } = transport((url) => {
    if (url.pathname === stage && !held) {
      held = true;
      entered.resolve();
      return pending.promise;
    }
    return Response.json(url.pathname === probe ? environment : token);
  });
  const input = review(lan, tunnel);
  const attempt = pairing.exchange(input, { allowHTTP: true, signal: controller.signal });
  await entered.promise;
  const failed = expect(attempt).rejects.toMatchObject({ code: stage === probe ? "cancelled" : "codeMayBeUsed" });
  await expect(pairing.exchange(input)).rejects.toMatchObject({ code: "inProgress" });
  expect(fetchWithTimeout.mock.calls.at(-1)?.[3]).toBe(controller.signal);
  controller.abort();
  await failed;
  if (stage === probe) {
    expect(requested()).toEqual([tunnel + probe]);
    await expect(pairing.exchange(input)).resolves.toMatchObject({ serverURL: tunnel });
  } else {
    expect(requested()).toEqual([tunnel + probe, tunnel + exchange]);
    await expect(pairing.exchange(input)).rejects.toMatchObject({ code: "codeMayBeUsed" });
  }
  // A response that arrives after the cancelled operation settles cannot resume its exchange.
  pending.resolve(Response.json(stage === probe ? environment : token));
  await pending.promise;
  expect(requested()).toEqual(stage === probe
    ? [tunnel + probe, tunnel + probe, tunnel + exchange]
    : [tunnel + probe, tunnel + exchange]);
});

test("an abort-capable adapter can cancel an in-flight exchange", async () => {
  const controller = new AbortController();
  const entered = Promise.withResolvers<void>();
  const aborted = vi.fn();
  const { pairing } = transport((url, _init, signal) => {
    if (url.pathname === probe) return Response.json(environment);
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () => {
        aborted();
        reject(new DOMException("Cancelled", "AbortError"));
      });
      entered.resolve();
    });
  });
  const attempt = pairing.exchange(review(tunnel), { signal: controller.signal });
  await entered.promise;
  const failed = expect(attempt).rejects.toMatchObject({ code: "codeMayBeUsed" });
  controller.abort();
  await failed;
  expect(aborted).toHaveBeenCalledOnce();
});

test("tries every route with its own probe limit and names every failure", async () => {
  const { pairing, fetchWithTimeout, requested } = transport((url) => {
    if (url.origin === tunnel) return Response.json({ orchestrationProtocolVersion: 1 });
    if (url.origin === tailscale) return new Response("Unavailable", { status: 503 });
    throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
  });
  await expect(pairing.exchange(review(lan, tailscale, tunnel), { allowHTTP: true })).rejects.toMatchObject({
    attempts: [
      { route: tunnel, reason: "needsUpdate" },
      { route: lan, reason: "noAnswer" },
      { route: tailscale, reason: "httpError", status: 503 },
    ],
    message: "Couldn’t reach your Mac. botto.example.com needs a newer Botto; " +
      "Local network (192.168.1.20) didn’t answer; Tailscale (100.64.1.2) answered with an error (HTTP 503). " +
      "Check that Botto is running on your Mac, then try again.",
  });
  expect(requested()).toEqual([tunnel + probe, lan + probe, tailscale + probe]);
  expect(fetchWithTimeout.mock.calls.map(([, , timeout]) => timeout)).toEqual([15_000, 5_000, 30_000]);
});

test("preserves a single route's own failure and default probe limit", async () => {
  const { pairing, fetchWithTimeout } = transport(() => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
  await expect(pairing.exchange(review(lan), { allowHTTP: true })).rejects.toMatchObject({ failure: { kind: "timeout" } });
  expect(fetchWithTimeout.mock.calls.map(([, , timeout]) => timeout)).toEqual([30_000]);
});
