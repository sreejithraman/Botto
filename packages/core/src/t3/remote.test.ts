import { afterEach, expect, test, vi } from "vitest";

import type { Platform } from "../platform.ts";
import { EngineBottoService } from "./engineService.ts";
import { Http, phoneClient } from "./wire.ts";

afterEach(() => vi.useRealTimers());

function phonePlatform(fetchWithTimeout: Platform["fetchWithTimeout"]): Platform {
  return {
    randomUUID: vi.fn(), encodeBase64: vi.fn(), decodeBase64: vi.fn(),
    encodeUTF8: vi.fn(), decodeUTF8: vi.fn(), deepEqual: vi.fn(), openSocket: vi.fn(),
    fetchWithTimeout,
  };
}

test("a phone only sends its token on a reviewed route that matches its environment; refusal ends reconnection", async () => {
  vi.useFakeTimers();
  const routes = ["https://unverified.test", "https://foreign.test", "https://tunnel.test", "http://100.64.1.2:4000"];
  const requests: string[] = [];
  const platform = phonePlatform(async (url, init) => {
    expect(init.redirect).toBe("manual");
    const { origin, pathname } = new URL(url);
    requests.push(origin + pathname);
    if (pathname === "/.well-known/t3/environment") {
      expect(init.headers?.["Authorization"]).toBeUndefined();
      if (origin === routes[0]) return Response.json({ code: "auth_invalid" }, { status: 401 });
      return Response.json({ environmentId: origin === routes[1] ? "other" : "mac", orchestrationProtocolVersion: 2 });
    }
    expect(init.headers?.["Authorization"]).toBe("Bearer saved");
    if (origin === routes[2]) return new Response("relay denied", { status: 403 });
    return Response.json({ code: "auth_invalid" }, { status: 401 });
  });
  const service = new EngineBottoService({
    platform,
    access: { kind: "remote", routes, pairing: { environmentID: "mac", accessToken: "saved" } },
  });
  const attempt = service.connect();
  await expect(service.connect({ pairAgain: true })).rejects.toThrow(/pair again/i);
  await expect(Promise.all([attempt, service.connect()])).rejects.toThrow(/pair again/i);
  await vi.runAllTimersAsync();
  expect((await service.snapshot()).connection).toMatchObject({ state: "disconnected", reason: expect.stringMatching(/pair again/i) });
  expect(requests).toEqual([
    routes[0] + "/.well-known/t3/environment",
    routes[1] + "/.well-known/t3/environment",
    routes[2] + "/.well-known/t3/environment", routes[2] + "/api/auth/websocket-ticket/rpc",
    routes[3] + "/.well-known/t3/environment", routes[3] + "/api/auth/websocket-ticket/rpc",
  ]);
  expect(platform.openSocket).not.toHaveBeenCalled();
  await service.disconnect();
});

test("exhausted routes are retried even when the last relay answered 403", async () => {
  vi.useFakeTimers();
  const routes = ["https://tunnel.test", "http://100.64.1.2:4000"];
  const fetch = vi.fn<Platform["fetchWithTimeout"]>(async (url) => {
    if (url.startsWith(routes[0]!)) throw new Error("offline");
    return new Response("relay", { status: 403 });
  });
  const service = new EngineBottoService({
    platform: phonePlatform(fetch),
    access: { kind: "remote", routes, pairing: { environmentID: "mac", accessToken: "saved" } },
    reconnectDelaysMs: [10],
  });
  await expect(service.connect()).rejects.toThrow(/tunnel[.]test[\s\S]*100[.]64[.]1[.]2/);
  await vi.advanceTimersByTimeAsync(10);
  expect(fetch).toHaveBeenCalledTimes(4);
  await service.disconnect();
});

test("phone exchange identifies the mobile iOS client", async () => {
  const http = new Http(async (_url, init) => {
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toMatchObject({
      client_label: "Botto phone", client_device_type: "mobile", client_os: "ios",
    });
    return Response.json({ access_token: "phone", token_type: "Bearer" });
  });
  expect(await http.exchange("https://mac.test", "code", phoneClient)).toBe("phone");
});
