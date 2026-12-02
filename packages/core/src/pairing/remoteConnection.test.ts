import { expect, test, vi } from "vitest";
import { stableID } from "../domain/identity.ts";
import type { Platform, Socket } from "../platform.ts";
import { EngineBottoService, PhonePairingExchange } from "../t3/index.ts";
import { connectionRoutes, finalizePairing, reviewPairing } from "./index.ts";

const tunnel = "https://studio.example";
const lan = "http://192.168.1.20:3774";
const environmentID = "studio-mac";
const projectID = stableID("botto-main-project:" + environmentID);
const workspaceRoot = "/Users/fixture/Botto";
const envPath = "/.well-known/t3/environment";
const ticketPath = "/api/auth/websocket-ticket/rpc";

interface FileSpaceFixture { onSign(): void; changeReply?: (text: string) => void }

function workspaceSocket(fileSpace?: FileSpaceFixture): Socket {
  const thread = { id: "canvas", projectId: projectID, title: "Canvas", status: "idle", archivedAt: null };
  const socket: Socket = {
    onMessage: null,
    onClose: null,
    close() {},
    send(body) {
      const request = JSON.parse(body) as { _tag: string; tag: string; id: string };
      if (request._tag !== "Request") return;
      const reply = (frame: object) =>
        queueMicrotask(() => socket.onMessage?.(JSON.stringify({ requestId: request.id, ...frame })));
      const success = (value: unknown) => reply({ _tag: "Exit", exit: { _tag: "Success", value } });
      switch (request.tag) {
        case "server.getConfig":
          return success({ environment: { environmentId: environmentID }, providers: [] });
        case "orchestration.subscribeShell":
          return reply({ _tag: "Chunk", values: [
            { kind: "snapshot", snapshot: { projects: [{ id: projectID, workspaceRoot }], threads: fileSpace ? [thread] : [] } },
            { kind: "synchronized" },
          ] });
        case "orchestration.subscribeThread": {
          if (!fileSpace) throw new Error("Unexpected thread request");
          const snapshot = (text: string) => ({ kind: "snapshot", snapshotSequence: 1, projection: { thread, visibleTurnItems: [
            { position: 0, visibility: "local", item: { id: "reply", type: "assistant_message", text } },
          ] } });
          fileSpace.changeReply = (text) => reply({ _tag: "Chunk", values: [snapshot(text)] });
          return reply({ _tag: "Chunk", values: [snapshot("Read report.html"), { kind: "synchronized" }] });
        }
        case "orchestration.dispatchCommand":
          return success({});
        case "assets.createUrl":
          if (!fileSpace) throw new Error("Unexpected file read");
          fileSpace.onSign();
          return success({ relativeUrl: "/api/assets/report" });
        case "projects.readFile":
          return success({ exists: true, contents: '{"displayName":"Studio Bot"}' });
        case "projects.writeFile":
          return success({});
        case "projects.listEntries":
          return success({ entries: [] });
        case "orchestration.getArchivedShellSnapshot":
          return success({ snapshotSequence: 1, threads: [] });
        default:
          throw new Error("Unexpected RPC " + request.tag);
      }
    },
  };
  return socket;
}

test("re-pairing preserves a setup only through the route that reached its workspace", async () => {
  const fetchWithTimeout = vi.fn<Platform["fetchWithTimeout"]>(async (address) => {
    const url = new URL(address);
    switch (url.pathname) {
      case envPath:
        return Response.json({ environmentId: environmentID, label: "Studio Mac", serverVersion: "2.0", orchestrationProtocolVersion: 2 });
      case "/oauth/token":
        return Response.json({ access_token: "new-token", token_type: "Bearer" });
      case ticketPath:
        return url.origin === tunnel ? new Response("Relay did not connect", { status: 403 }) : Response.json({ ticket: "short" });
      case "/api/projects":
        return Response.json({ projects: [{ id: projectID, workspaceRoot }] });
      default:
        throw new Error("Unexpected HTTP " + url.pathname);
    }
  });
  const platform: Platform = {
    randomUUID: () => "5E0D3B52-9E4A-4F0B-9B7E-2D8A5C1E7F10",
    fetchWithTimeout,
    openSocket: async (origin) => {
      expect(origin).toBe(lan);
      return workspaceSocket();
    },
    encodeBase64: vi.fn(),
    decodeBase64: vi.fn(),
    encodeUTF8: vi.fn(),
    decodeUTF8: vi.fn(),
    deepEqual: vi.fn(),
  };
  const review = reviewPairing(tunnel + "/pair#token=code&route=" + encodeURIComponent(lan));
  const candidate = await new PhonePairingExchange(platform).exchange(review, { allowHTTP: true });
  expect(candidate.lastReachedRoute).toBe(tunnel);
  const service = new EngineBottoService({
    platform,
    access: { kind: "remote", routes: connectionRoutes(candidate), pairing: candidate.t3! },
    reconnectDelaysMs: [],
  });
  try {
    expect(service.pairingConfirmation()).toBeUndefined();
    fetchWithTimeout.mockClear();
    await service.connect();
    const verified = service.pairingConfirmation()!;
    expect(verified).toEqual({ route: lan, environmentID, projectID, workspaceRoot });
    expect(fetchWithTimeout.mock.calls
      .filter(([url]) => url.endsWith(envPath))
      .map(([url, , timeout]) => [url, timeout])).toEqual([[tunnel + envPath, 15_000], [lan + envPath, 30_000]]);
    const saved = {
      ...candidate,
      id: "C75A3620-B1A1-4CEE-8EE1-DE2BAC826FEF",
      serverURL: lan,
      alternateRoutes: undefined,
      t3: { environmentID, projectID, workspaceRoot, accessToken: "old-token" },
    };
    // The exchange happened on the tunnel, but the LAN is where the workspace was verified.
    const { alternateRoutes: _, ...singleRouteSaved } = saved;
    expect(finalizePairing(candidate, verified, singleRouteSaved)).toMatchObject({
      id: saved.id, serverURL: lan, lastReachedRoute: lan,
      t3: { environmentID, projectID, workspaceRoot, accessToken: "new-token" },
    });
  } finally {
    await service.disconnect();
  }
  expect(service.pairingConfirmation()).toBeUndefined();
});

test("a remote attachment read validates its originating opening and reply through signing and fetching", async () => {
  const onSign = vi.fn();
  const onFetch = vi.fn();
  const fixture = { onSign } as FileSpaceFixture;
  const platform: Platform = {
    randomUUID: () => crypto.randomUUID(),
    encodeBase64: vi.fn(), decodeBase64: vi.fn(), encodeUTF8: vi.fn(), decodeUTF8: vi.fn(), deepEqual: vi.fn(),
    openSocket: async () => workspaceSocket(fixture),
    fetchWithTimeout: async (address) => {
      switch (new URL(address).pathname) {
        case envPath: return Response.json({ environmentId: environmentID, orchestrationProtocolVersion: 2 });
        case ticketPath: return Response.json({ ticket: "short" });
        case "/api/projects": return Response.json({ projects: [{ id: projectID, workspaceRoot }] });
        case "/api/assets/report":
          onFetch();
          return new Response("Offline report");
        default: throw new Error("Unexpected HTTP " + address);
      }
    },
  };
  const service = new EngineBottoService({ platform, reconnectDelaysMs: [],
    access: { kind: "remote", routes: [tunnel], pairing: { environmentID, projectID, workspaceRoot, accessToken: "test" } },
  });
  try {
    await service.connect();
    const opened = (await service.selectSpace("canvas"))!;
    const message = opened.messages[0]!;
    const file = { path: "report.html", name: "report.html", mimeType: "text/html" };
    const origin = { selection: opened.selection, messageId: message.id, text: message.text };
    const expected = await service.downloadAttachment(file);
    expect(await service.downloadAttachment(file, { origin })).toEqual(expected);
    expect(onSign).toHaveBeenCalledTimes(2);
    await expect(service.downloadAttachment(file, { origin: { ...origin, text: "Replaced" } })).rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace(null);
    await service.selectSpace("canvas");
    await expect(service.downloadAttachment(file, { origin })).rejects.toMatchObject({ code: "invalid" });
    expect(onSign).toHaveBeenCalledTimes(2);

    const current = (await service.snapshot()).conversation!;
    const reopened = { ...origin, selection: current.selection };
    onSign.mockImplementationOnce(() => fixture.changeReply!("Updated during signing"));
    await expect(service.downloadAttachment(file, { origin: reopened })).rejects.toMatchObject({ code: "invalid" });
    expect(onFetch).toHaveBeenCalledTimes(2);

    onFetch.mockImplementationOnce(() => fixture.changeReply!("Updated during fetch"));
    await expect(service.downloadAttachment(file, { origin: { ...reopened, text: "Updated during signing" } }))
      .rejects.toMatchObject({ code: "invalid" });
    expect(onFetch).toHaveBeenCalledTimes(3);
  } finally {
    await service.disconnect();
  }
});
