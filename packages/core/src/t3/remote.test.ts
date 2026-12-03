import { afterEach, expect, test, vi } from "vitest";

import type { Platform, Socket } from "../platform.ts";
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

test("a paired phone sends only uploads admitted by its current opening", async () => {
  const mac = "https://mac.test";
  const projectId = "project-test";
  const workspaceRoot = "/tmp/botto-remote-fixture";
  const spaceId = "main";
  const posted = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let posts = 0;
  const platform = phonePlatform(async (address, init) => {
    const url = new URL(address);
    switch (url.pathname) {
      case "/.well-known/t3/environment": return Response.json({ environmentId: "mac", orchestrationProtocolVersion: 2 });
      case "/api/auth/websocket-ticket/rpc": return Response.json({ ticket: "fixture" });
      case "/api/projects": return Response.json({ projects: [{ id: projectId, workspaceRoot }] });
      case "/api/attachments/upload/fixture":
        expect(init.body).toEqual(Uint8Array.of(3));
        posts++;
        posted.resolve();
        await finish.promise;
        return new Response(null, { status: 204 });
      default: throw new Error(`Unexpected request ${url.pathname}`);
    }
  });
  let signs = 0;
  let id = 0;
  const commands: unknown[] = [];
  const socket: Socket = {
    onMessage: null,
    onClose: null,
    close() {},
    send(body) {
      const request = JSON.parse(body) as { _tag: string; tag: string; id: string; payload: unknown };
      if (request._tag !== "Request") return;
      const reply = (frame: object) => queueMicrotask(() => socket.onMessage?.(JSON.stringify({ requestId: request.id, ...frame })));
      const success = (value: unknown) => reply({ _tag: "Exit", exit: { _tag: "Success", value } });
      const synchronize = (snapshot: object) => reply({ _tag: "Chunk", values: [snapshot, { kind: "synchronized" }] });
      switch (request.tag) {
        case "server.getConfig": return success({ environment: { environmentId: "mac" }, providers: [] });
        case "orchestration.subscribeShell": return synchronize({ kind: "snapshot", snapshot: {
          projects: [{ id: projectId, workspaceRoot }], threads: [{ id: spaceId, projectId, title: "Botto", status: "idle", archivedAt: null }],
        } });
        case "orchestration.subscribeThread": return synchronize({ kind: "snapshot", snapshotSequence: 1, projection: { thread: { id: spaceId } } });
        case "projects.readFile": return success({ exists: true, contents: '{"displayName":"Botto","mainThreadID":"main"}' });
        case "projects.listEntries": return success({ entries: [] });
        case "orchestration.getArchivedShellSnapshot": return success({ snapshotSequence: 1, threads: [] });
        case "orchestration.getThreadLinkMetadata": return success({ main: { projectId } });
        case "orchestration.dispatchCommand": commands.push(request.payload); return success({ sequence: commands.length });
        case "attachments.createUploadUrl":
          signs++;
          return success({ attachmentId: `attachment-${signs}`, relativeUrl: "/api/attachments/upload/fixture" });
        default: throw new Error(`Unexpected RPC ${request.tag}`);
      }
    },
  };
  const service = new EngineBottoService({
    platform: { ...platform, openSocket: async () => socket, randomUUID: () => `fixture-${++id}` },
    access: { kind: "remote", routes: [mac], pairing: { environmentID: "mac", projectID: projectId, workspaceRoot, accessToken: "fixture" } },
    reconnectDelaysMs: [],
  });
  const input = { spaceId, name: "phone.txt", mimeType: "text/plain", data: Uint8Array.of(3) };
  try {
    await service.connect();
    const { selection } = (await service.selectSpace(spaceId))!;
    await expect(service.uploadAttachment(input, { origin: { selection: "retired" } })).rejects.toMatchObject({ code: "invalid" });
    expect(signs).toBe(0);
    const controller = new AbortController();
    const upload = service.uploadAttachment(input, { origin: { selection }, signal: controller.signal });
    await posted.promise;
    controller.abort();
    finish.resolve();
    await expect(upload).rejects.toThrow("Attachment cancelled.");
    const cancelled = { name: input.name, path: "t3-attachment:attachment-1", mimeType: input.mimeType };
    await expect(service.send({ spaceId, selection, text: "", attachments: [cancelled] })).rejects.toMatchObject({ code: "invalid" });
    const attachment = await service.uploadAttachment(input);
    await service.send({ spaceId, selection, text: "", attachments: [attachment] });
    expect(posts).toBe(2);
    expect(commands.at(-1)).toMatchObject({ type: "message.dispatch", attachments: [{ id: "attachment-2", name: "phone.txt" }] });
  } finally {
    finish.resolve();
    await service.disconnect();
  }
});
