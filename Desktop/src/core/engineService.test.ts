// The engine service at the BottoService boundary, against a scripted engine:
// the rules a real engine can't be made to break on demand (ADR 0003, 0005).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { type Engine, phonePairingLabel, type PhonePairing } from "@botto/core/contract";
import type { BottoEvent, UpdateChannel } from "@botto/core/contract";
import { PhoneNotifications } from "../main/push/notifications.ts";
import { type CredentialStore, EngineBottoService, type EngineHost, type EngineServiceOptions } from "./engineService.ts";
import { chooseLook, mirrorV1, rollLook } from "@botto/core/domain";
import { stableID } from "@botto/core/domain";
import { OneOffModelCallError } from "@botto/core/contract";
import { mimeTypeOf } from "@botto/core/presentation";
import { Http, type JsonObject, type Socket, WireError } from "@botto/core/t3";

const origin = "http://127.0.0.1:4100";
const environmentId = "environment-test";
const projectId = "project-test";
const workspace = "/tmp/botto-test/workspace";

type Answer = { value: unknown } | { fail: { _tag: string; message: string } } | "drop";

/** Just enough of T3 for a connection, a Space list and one open Space. */
class ScriptedEngine {
  readonly commands: JsonObject[] = [];
  readonly sockets: EngineSocket[] = [];
  shells: JsonObject[] = [];
  archivedShells: JsonObject[] = [];
  failNextArchiveRead = false;
  providers: JsonObject[] = [];
  configuredModel = "opus";
  holdConfigReply: Promise<void> | undefined;
  readonly iconFiles = new Map<string, string>();
  heldIconRead: { started(): void; release: Promise<void> } | undefined;
  dropIconWriteReply = false;
  manifest: string | undefined = `{"displayName":"Pip","mainThreadID":"main"}`;
  /** Thread projections by thread ID; an empty one otherwise. */
  readonly projections = new Map<string, JsonObject>();
  /** How the next dispatched commands are answered, in order; the rest succeed. */
  readonly answers: Answer[] = [];
  readonly assetRequests: JsonObject[] = [];
  assetBody = "file bytes";
  holdUpload: { started(): void; release: Promise<void> } | undefined;
  /** Pairing codes the engine refuses, as an expired or used one. */
  readonly refusedCodes = new Set<string>();
  /** Each pairing code offered for exchange, in order. */
  readonly codes: string[] = [];
  /** Each exchange's token, in order. */
  readonly tokens: string[] = [];
  /** Spaces whose stream fails at once. */
  readonly failingThreads = new Set<string>();
  /** End each Space stream right after it synchronizes, before anything else can run. */
  failThreadsAtOnce = false;
  readonly metadataRequests: string[][] = [];
  /** The bot project's workspace in the engine's project list. */
  projectRoot = workspace;
  /** Thread IDs the engine has no row for. */
  readonly missingThreads = new Set<string>();
  /** Fail every Space stream right after it synchronizes. */
  failThreads = false;
  /** Pins, unpins and pin moves show on the Space list a moment after their reply, as T3's can; off, they never show. */
  echoPins = true;
  /** How long after its reply a pin command shows on the Space list. */
  echoDelayMs = 0;
  /** Ends the connection just after the next pin's reply, before the client can wait to see it. */
  closeAfterPinReply = false;
  /** Holds each archive read this long before answering, or the next read by the first of `archiveDelays`. */
  archiveDelayMs = 0;
  archiveDelays: number[] = [];
  private sequence = 10;

  http(): Http {
    return new Http(async (url, init) => {
      const path = new URL(url).pathname;
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (path === "/.well-known/t3/environment") {
        return json({ environmentId, label: "Test Mac", serverVersion: "0.1.12", orchestrationProtocolVersion: 2 });
      }
      if (path === "/oauth/token") {
        const code = new URLSearchParams(String(init.body)).get("subject_token") ?? "";
        this.codes.push(code);
        if (this.refusedCodes.has(code)) return new Response(JSON.stringify({ code: "auth_invalid" }), { status: 401 });
        const token = `token-${this.tokens.length + 1}`;
        this.tokens.push(token);
        return json({ access_token: token, token_type: "Bearer" });
      }
      if (path === "/api/auth/websocket-ticket/rpc") return json({ ticket: "ticket", expiresAt: "2026-12-01T00:00:00Z" });
      if (path === "/api/projects") return json({ projects: [{ id: projectId, workspaceRoot: this.projectRoot, deletedAt: null }] });
      if (path.startsWith("/api/attachments/upload/")) {
        const hold = this.holdUpload;
        if (hold) {
          hold.started();
          await hold.release;
        }
        return new Response(null, { status: 204 });
      }
      if (path.startsWith("/api/assets/")) return new Response(init.method === "GET" ? this.assetBody : null, { status: 200 });
      return new Response("{}", { status: 404 });
    });
  }

  /** The latest connection's open request for `tag` (and `threadId`). */
  request(tag: string, threadId?: string): { socket: EngineSocket; id: unknown } {
    const socket = this.sockets.at(-1)!;
    const frame = socket.requests.findLast(
      (request) => request["tag"] === tag && (threadId === undefined || (request["payload"] as JsonObject)["threadId"] === threadId),
    )!;
    return { socket, id: frame["id"] };
  }

  /** An item on the latest connection's Space-list stream. */
  pushShell(item: JsonObject): void {
    const { socket, id } = this.request("orchestration.subscribeShell");
    socket.push({ _tag: "Chunk", requestId: id, values: [{ sequence: ++this.sequence, ...item }] });
  }

  /** A pin command's change, on the Space list of the connection that sent it. */
  private echoPin(socket: EngineSocket, command: JsonObject, sequence: number): void {
    const type = command["type"];
    if (type !== "thread.pin" && type !== "thread.unpin" && type !== "thread.pin.reorder") return;
    const at = this.shells.findIndex((shell) => shell["id"] === command["threadId"]);
    if (at < 0) return;
    const shell: JsonObject = { ...this.shells[at]! };
    if (type === "thread.unpin") Object.assign(shell, { pinnedAt: null, pinOrderKey: null });
    else Object.assign(shell, { pinnedAt: shell["pinnedAt"] ?? "2026-11-24T12:00:00Z", pinOrderKey: command["orderKey"] ?? null });
    this.shells[at] = shell;
    const frame = socket.requests.findLast((request) => request["tag"] === "orchestration.subscribeShell");
    if (frame) socket.push({ _tag: "Chunk", requestId: frame["id"], values: [{ kind: "thread.updated", thread: shell, sequence, location: "active" }] });
  }

  /** The engine ends one Space's stream on the latest connection. */
  endThread(threadId: string): void {
    const { socket, id } = this.request("orchestration.subscribeThread", threadId);
    socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: "ended" }] } });
  }

  open = async (): Promise<Socket> => {
    const socket = new EngineSocket(this);
    this.sockets.push(socket);
    return socket;
  };

  shell(id: string, title: string, extra: JsonObject = {}): JsonObject {
    return { id, projectId, title, status: "idle", updatedAt: "2026-11-24T12:00:00Z", archivedAt: null, ...extra };
  }

  /** Runs before each request is answered. */
  onRequest: ((tag: string, socket: EngineSocket) => void) | undefined;

  answer(socket: EngineSocket, frame: JsonObject): void {
    this.onRequest?.(String(frame["tag"]), socket);
    if (socket.closed) return;
    const id = frame["id"];
    const payload = (frame["payload"] ?? {}) as JsonObject;
    const success = (value: unknown) => socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Success", value } });
    const chunk = (...values: unknown[]) => socket.push({ _tag: "Chunk", requestId: id, values });
    switch (frame["tag"]) {
      case "server.getConfig": {
        const config = { environment: { environmentId }, settings: { defaultModelSelection: { instanceId: "claudeAgent", model: this.configuredModel } }, providers: this.providers };
        if (this.holdConfigReply) {
          void this.holdConfigReply.then(() => success(config));
          return;
        }
        return success(config);
      }
      case "server.refreshProviders":
        return success({ providers: this.providers });
      case "orchestration.subscribeShell":
        return chunk(
          { kind: "snapshot", snapshot: { projects: [{ id: projectId, workspaceRoot: workspace }], threads: this.shells, archivedThreads: [] } },
          { kind: "synchronized" },
        );
      case "orchestration.getArchivedShellSnapshot":
        if (this.failNextArchiveRead) {
          this.failNextArchiveRead = false;
          return socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: "archive unavailable" }] } });
        }
        const snapshotSequence = this.sequence;
        const delay = this.archiveDelays.shift() ?? this.archiveDelayMs;
        if (delay > 0) {
          const threads = this.archivedShells;
          setTimeout(() => success({ snapshotSequence, threads }), delay);
          return;
        }
        return success({ snapshotSequence, threads: this.archivedShells });
      case "orchestration.getThreadProjection":
        return success({ messages: [], ...this.projections.get(String(payload["threadId"])) });
      case "orchestration.getThreadLinkMetadata":
        this.metadataRequests.push(payload["threadIds"] as string[]);
        return success(
          Object.fromEntries((payload["threadIds"] as string[]).filter((thread) => !this.missingThreads.has(thread)).map((thread) => [thread, { projectId }])),
        );
      case "projects.listEntries":
        return success({ entries: [...this.iconFiles.keys()].map((path) => ({ path, kind: "file" })) });
      case "projects.readFile": {
        const path = String(payload["relativePath"]);
        if (path.startsWith(".botto-space-icons/")) {
          const contents = this.iconFiles.get(path);
          const reply = { exists: contents !== undefined, contents };
          if (this.heldIconRead) {
            const { started, release } = this.heldIconRead;
            started();
            void release.then(() => success(reply));
            return;
          }
          return success(reply);
        }
        return success(this.manifest === undefined ? { exists: false } : { exists: true, contents: this.manifest });
      }
      case "projects.writeFile": {
        const path = String(payload["relativePath"]);
        if (path.startsWith(".botto-space-icons/")) {
          this.iconFiles.set(path, String(payload["contents"]));
          if (this.dropIconWriteReply) return socket.drop();
        } else this.manifest = String(payload["contents"]);
        return success({ relativePath: payload["relativePath"] });
      }
      case "orchestration.subscribeThread":
        if (this.failingThreads.has(String(payload["threadId"]))) {
          return socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: { _tag: "ThreadNotFound", message: "gone" } }] } });
        }
        chunk(
          {
            kind: "snapshot",
            snapshotSequence: 1,
            projection: {
              thread: { id: payload["threadId"] },
              runs: [],
              messages: [],
              runtimeRequests: [],
              turnItems: [],
              visibleTurnItems: [],
              ...this.projections.get(String(payload["threadId"])),
            },
          },
          { kind: "synchronized" },
        );
        if (this.failThreadsAtOnce) {
          return socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: "ended" }] } });
        }
        if (this.failThreads) {
          setTimeout(() => socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: "boom" }] } }), 1);
        }
        return;
      case "attachments.createUploadUrl":
        return success({ attachmentId: "upload-1", relativeUrl: "/api/attachments/upload/signed" });
      case "assets.createUrl": {
        const resource = payload["resource"] as JsonObject;
        this.assetRequests.push(resource);
        if (resource["_tag"] === "workspace-file" && /\.(md|markdown|txt|log|csv|tsv|json|ts|py|cjs|ini|conf|ndjson|env)$/iu.test(String(resource["path"]))) {
          return socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: { _tag: "AssetPreviewTypeValidationError", message: "Unsupported workspace preview type." } }] } });
        }
        return success({ relativeUrl: "/api/assets/signed" });
      }
      case "orchestration.dispatchCommand": {
        this.commands.push(payload);
        const answer = this.answers.shift();
        if (answer === "drop") return socket.drop();
        if (answer && "fail" in answer) {
          return socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: answer.fail }] } });
        }
        const sequence = ++this.sequence;
        success(answer ? answer.value : { sequence });
        // T3's Space list hears it after the reply, so the client can't rely on seeing it at once.
        if (this.echoPins) setTimeout(() => this.echoPin(socket, payload, sequence), this.echoDelayMs);
        if (this.closeAfterPinReply && payload["type"] === "thread.pin") {
          this.closeAfterPinReply = false;
          socket.drop();
        }
        return;
      }
      default:
        return;
    }
  }
}

class EngineSocket implements Socket {
  onMessage: ((text: string) => void) | null = null;
  onClose: (() => void) | null = null;
  closed = false;
  constructor(private readonly engine: ScriptedEngine) {}
  readonly requests: JsonObject[] = [];
  /** Request IDs of streams the client let go. */
  readonly interrupts: unknown[] = [];
  send(text: string) {
    const frame = JSON.parse(text) as JsonObject;
    if (frame["_tag"] === "Interrupt") this.interrupts.push(frame["requestId"]);
    if (frame["_tag"] !== "Request") return;
    this.requests.push(frame);
    queueMicrotask(() => this.engine.answer(this, frame));
  }
  close() {
    this.closed = true;
  }
  push(frame: object) {
    if (!this.closed) this.onMessage?.(JSON.stringify(frame));
  }
  /** The connection drops before the reply arrives. */
  drop() {
    this.closed = true;
    this.onClose?.();
  }
}

/** The supervisor's side of the service: its state, events and operations. */
class ScriptedHost implements EngineHost {
  engine: Engine = { state: "starting", executableOverride: "", routes: {} };
  readonly calls: string[] = [];
  private readonly listeners = new Set<(event: { type: "engine"; engine: Engine }) => void>();
  set(engine: Engine) {
    this.engine = engine;
    for (const listener of this.listeners) listener({ type: "engine", engine });
  }
  subscribe(listener: (event: { type: "engine"; engine: Engine }) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  startEngine = async () => void this.calls.push("startEngine");
  stopEngine = async () => void this.calls.push("stopEngine");
  restartEngine = async () => void this.calls.push("restartEngine");
  setEngineExecutable = async () => void this.calls.push("setEngineExecutable");
  refreshEngineRoutes = async () => ({});
  engineLog = async () => [];
  /** What `pairPhone` answers. */
  pairing: PhonePairing = { routes: [], tunnel: "" };
  pairPhone = async () => {
    this.calls.push("pairPhone");
    return this.pairing;
  };
  setPairingTunnel = async () => void this.calls.push("setPairingTunnel");
  pairingTunnel = async () => "https://botto.example.com";
}

class MemoryCredentials implements CredentialStore {
  value: string | undefined;
  async load() {
    return this.value;
  }
  async save(value: string) {
    this.value = value;
  }
  async clear() {
    this.value = undefined;
  }
}

async function connected(
  engine = new ScriptedEngine(),
  reconnectDelaysMs: number[] = [],
  credentials: CredentialStore = new MemoryCredentials(),
  options: Pick<EngineServiceOptions, "oneOffModelCalls" | "pinConfirmTimeoutMs" | "settingsReadTimeoutMs" | "providerHomes"> = {},
) {
  if (engine.shells.length === 0) engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan")];
  const events: BottoEvent[] = [];
  const service = new EngineBottoService({
    access: { origin, pair: async () => `${origin}/pair#token=code` },
    credentials,
    workspaceRoot: workspace,
    http: engine.http(),
    openSocket: engine.open,
    reconnectDelaysMs,
    ...options,
  });
  service.subscribe((event) => events.push(event));
  await service.connect();
  return { engine, service, events };
}

const drawsCircle: Pick<EngineServiceOptions, "oneOffModelCalls"> = {
  oneOffModelCalls: {
    sweep: async () => {},
    run: async (_context, request) => {
      const value = request.output.decode({ svg: '<svg><circle cx="12" cy="12" r="8"/></svg>' });
      if (value === undefined) throw new Error("Invalid output fixture");
      return value;
    },
  },
};

describe("the engine service", () => {
  test("keeps side chats, workflow steps and provider subagents out of Space lists", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("ordinary-fork", "Garden notes", { lineage: { relationshipToParent: "fork" } }),
      engine.shell("side-chat", "Side chat", { lineage: { sideChat: true, relationshipToParent: "fork" } }),
      engine.shell("subagent", "Subagent", { lineage: { relationshipToParent: "subagent" } }),
      engine.shell("provider-child", "Provider child", { creationSource: "provider", lineage: { relationshipToParent: "subagent" } }),
    ];
    engine.archivedShells = [engine.shell("archived-child", "Archived side chat", {
      archivedAt: "2026-11-25T12:00:00Z", lineage: { sideChat: true },
    })];
    const { service } = await connected(engine);
    try {
      const listed = async () => (await service.snapshot()).spaces.map((space) => space.id).sort();
      expect(await listed()).toEqual(["main", "ordinary-fork", "subagent"]);
      await expect(service.setSpaceIcon("provider-child", null)).rejects.toMatchObject({ code: "notFound" });

      engine.pushShell({ kind: "thread.updated", thread: engine.shell("live-child", "Live side chat", { lineage: { sideChat: true } }) });
      engine.pushShell({ kind: "thread.updated", thread: engine.shell("live-step", "Workflow step", { lineage: { workflowStep: true } }) });
      engine.pushShell({ kind: "thread.updated", thread: engine.shell("live-space", "Lisbon trip") });
      await expect.poll(listed).toEqual(["live-space", "main", "ordinary-fork", "subagent"]);
    } finally {
      await service.disconnect();
    }
  });

  test("an older icon refresh cannot undo a choice made while the read was pending", async () => {
    const engine = new ScriptedEngine();
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const old = { svg: '<svg><path d="M4 4H20V20H4Z"/></svg>', color: "#386947", origin: "chosen" } as const;
    engine.iconFiles.set(`.botto-space-icons/${stableID("garden")}.json`, JSON.stringify(old));
    engine.heldIconRead = { started: started.resolve, release: release.promise };
    const { service, events } = await connected(engine);
    try {
      await started.promise;
      const chosen = { ...old, color: "#85558F" };
      await service.setSpaceIcon("garden", chosen);
      release.resolve();
      await new Promise<void>((done) => setImmediate(done));
      expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.icon).toMatchObject({
        color: chosen.color, origin: "chosen", svg: expect.stringContaining('viewBox="0 0 24 24"'),
      });
      expect(events.filter((event) => event.type === "spaceIconChanged")).toEqual([
        { type: "spaceIconChanged", spaceId: "garden", icon: expect.objectContaining({ color: chosen.color }) },
      ]);
    } finally {
      release.resolve();
      await service.disconnect();
    }
  });

  test("a saved first-letter choice wins over a generated icon from another client", async () => {
    const engine = new ScriptedEngine();
    const path = `.botto-space-icons/${stableID("garden")}`;
    engine.iconFiles.set(path + ".auto.json", JSON.stringify({
      svg: '<svg><path d="M4 4H20V20H4Z"/></svg>', color: "#386947", origin: "auto",
    }));
    const { service } = await connected(engine);
    try {
      const icon = async () => (await service.snapshot()).spaces.find((space) => space.id === "garden")?.icon;
      await expect.poll(icon).toMatchObject({ color: "#386947", origin: "auto" });
      await service.setSpaceIcon("garden", null);
      expect(await icon()).toBeUndefined();
      expect(engine.iconFiles.has(path + ".auto.json")).toBe(true);
      engine.iconFiles.set(`.botto-space-icons/${stableID("lisbon")}.json`, JSON.stringify({
        svg: '<svg><path d="M4 4H20V20H4Z"/></svg>', color: "#85558F", origin: "chosen",
      }));

      const { service: other } = await connected(engine);
      try {
        await expect.poll(async () => (await other.snapshot()).spaces.find((space) => space.id === "lisbon")?.icon?.color)
          .toBe("#85558F");
        expect((await other.snapshot()).spaces.find((space) => space.id === "garden")?.icon).toBeUndefined();
        expect(JSON.parse(engine.iconFiles.get(path + ".json")!)).toEqual({ letter: true });
      } finally {
        await other.disconnect();
      }
    } finally {
      await service.disconnect();
    }
  });

  test("a new Space draws once and a malformed Redraw keeps the current icon", async () => {
    const prompts: string[] = [];
    const { service } = await connected(undefined, [], undefined, {
      oneOffModelCalls: {
        sweep: async () => {},
        run: async (_context, request) => {
          prompts.push(request.prompt);
          const value = request.output.decode({
            svg: prompts.length === 1 ? '<svg><path d="M4 4H20V20H4Z"/></svg>' : "<svg/>",
          });
          if (value === undefined) throw new Error("Invalid output fixture");
          return value;
        },
      },
    });
    try {
      const space = await service.createSpace({ title: "Kitchen garden" });
      const current = async () => (await service.snapshot()).spaces.find(({ id }) => id === space.id)?.icon;
      expect(space.icon).toBeUndefined();
      await expect.poll(current).toMatchObject({ origin: "auto", svg: expect.stringContaining("viewBox") });
      const drawn = await current();
      await expect(service.redrawSpaceIcon(space.id, "a watering can")).rejects.toMatchObject({ code: "invalid" });
      expect(await current()).toEqual(drawn);
      expect(prompts).toHaveLength(2);
      expect(prompts[0]).toContain("Kitchen garden");
      expect(prompts[1]).toContain("a watering can");
      await expect(service.redrawSpaceIcon("main")).rejects.toMatchObject({ code: "invalid" });
    } finally {
      await service.disconnect();
    }
  });

  test("Redraw saves a staged tile colour from a first-letter tile", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [], undefined, drawsCircle);
    try {
      await service.setSpaceIcon("garden", null);
      await service.redrawSpaceIcon("garden", undefined, "#85558F");
      expect(JSON.parse(engine.iconFiles.get(`.botto-space-icons/${stableID("garden")}.json`)!))
        .toMatchObject({ origin: "auto", color: "#85558F" });
      expect((await service.snapshot()).spaces.find(({ id }) => id === "garden")?.icon?.color).toBe("#85558F");
    } finally {
      await service.disconnect();
    }
  });

  test("a lost icon save acknowledgement makes Redraw uncertain", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [], undefined, drawsCircle);
    try {
      engine.dropIconWriteReply = true;
      await expect(service.redrawSpaceIcon("garden", "a circle")).rejects.toMatchObject({ code: "uncertain" });
      expect(JSON.parse(engine.iconFiles.get(`.botto-space-icons/${stableID("garden")}.json`)!))
        .toMatchObject({ origin: "auto", prompt: "a circle" });
    } finally {
      await service.disconnect();
    }
  });

  test("Redraw reads legacy and incomplete model selections through the service contract", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("legacy", "Legacy", { modelSelection: { provider: "claude-1", model: "legacy-model" } }),
      engine.shell("incomplete", "Incomplete", { modelSelection: { instanceId: "claude-1" } }),
    ];
    const models: unknown[] = [];
    const { service } = await connected(engine, [], undefined, {
      oneOffModelCalls: {
        sweep: async () => {},
        run: async (context) => {
          models.push(context.model);
          throw new OneOffModelCallError("providerUnavailable");
        },
      },
    });
    try {
      for (const id of ["legacy", "incomplete"]) {
        await expect(service.redrawSpaceIcon(id)).rejects.toMatchObject({ code: "unavailable" });
      }
      expect(models).toEqual([
        { providerInstanceId: "claude-1", model: "legacy-model" },
        expect.objectContaining({ model: engine.configuredModel }),
      ]);
    } finally {
      await service.disconnect();
    }
  });

  test("the first message supplies the drawing context for an unnamed Space", async () => {
    const prompts: string[] = [];
    const { service } = await connected(undefined, [], undefined, {
      oneOffModelCalls: {
        sweep: async () => {},
        run: async (_context, request) => {
          prompts.push(request.prompt);
          const value = request.output.decode({ svg: '<svg><circle cx="12" cy="12" r="8"/></svg>' });
          if (value === undefined) throw new Error("Invalid output fixture");
          return value;
        },
      },
    });
    try {
      const space = await service.createSpace();
      const conversation = await service.selectSpace(space.id);
      expect(prompts).toEqual([]);
      await service.send({ spaceId: space.id, selection: conversation!.selection, text: "Plan a herb garden", attachments: [] });
      await expect.poll(async () => (await service.snapshot()).spaces.find(({ id }) => id === space.id)?.icon?.origin).toBe("auto");
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('"firstMessage":"Plan a herb garden"');
    } finally {
      await service.disconnect();
    }
  });

  test("keeps a Space icon on reconnect until the host confirms it was removed", async () => {
    const { engine, service } = await connected(undefined, [10]);
    const icon = { svg: '<svg><path d="M4 4H20V20H4Z"/></svg>', color: "#386947", origin: "chosen" } as const;
    const read = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    try {
      await service.setSpaceIcon("garden", icon);
      engine.iconFiles.clear();
      engine.heldIconRead = { started: read.resolve, release: release.promise };
      engine.sockets.at(-1)!.drop();

      await waitFor(async () => {
        expect(engine.sockets).toHaveLength(2);
        expect((await service.snapshot()).connection.state).toBe("connected");
      });
      expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.icon?.color).toBe(icon.color);
      await read.promise;
      release.resolve();
      await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.icon).toBeUndefined());
    } finally {
      release.resolve();
      await service.disconnect();
    }
  });

  test("reads the host update channel and refuses malformed writes", async () => {
    let channel: UpdateChannel = "beta";
    const service = new EngineBottoService({
      access: { origin, pair: async () => "" },
      credentials: new MemoryCredentials(),
      updates: { read: () => channel, write: (value) => { channel = value; } },
    });
    expect(await service.getUpdateChannel()).toBe("beta");
    await service.setUpdateChannel("stable");
    await expect(service.setUpdateChannel("preview" as UpdateChannel)).rejects.toMatchObject({ code: "invalid" });
    expect(channel).toBe("stable");
  });

  test("reports the build's version, and checks for updates only where the build can update itself", async () => {
    const base = { access: { origin, pair: async () => "" }, credentials: new MemoryCredentials(), version: "0.4.0" };
    const fromSource = new EngineBottoService({ ...base, updates: { read: () => "stable", write: () => {} } });
    expect(await fromSource.updateStatus()).toEqual({ version: "0.4.0", canCheck: false });
    await expect(fromSource.checkForUpdates()).rejects.toMatchObject({ code: "unavailable" });

    const released = new EngineBottoService({
      ...base,
      updates: { read: () => "stable", write: () => {}, checkNow: async () => ({ state: "downloading", version: "0.5.0" }) },
    });
    expect(await released.updateStatus()).toEqual({ version: "0.4.0", canCheck: true });
    expect(await released.checkForUpdates()).toEqual({ state: "downloading", version: "0.5.0" });
  });

  test("a delayed model read keeps the providers found by a more recent check", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [], new MemoryCredentials(), { settingsReadTimeoutMs: 20 });
    const requested = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    engine.holdConfigReply = release.promise;
    engine.onRequest = (tag) => {
      if (tag === "server.getConfig") requested.resolve();
    };
    try {
      const models = service.listModels();
      await requested.promise;
      engine.providers = [{
        instanceId: "claude",
        driver: "claudeAgent",
        enabled: true,
        installed: true,
        auth: { status: "authenticated" },
        models: [{ slug: "opus", name: "Claude Opus" }],
      }];
      // The check can't read T3's current settings meanwhile, so it names no sign-in home.
      await expect(service.checkProviders()).resolves.toEqual([{ id: "claude", driver: "claudeAgent", state: "ready", homeUnknown: true }]);
      release.resolve();
      await expect(models).resolves.toEqual([expect.objectContaining({ modelId: "opus", label: "Claude Opus" })]);
    } finally {
      release.resolve();
      await service.disconnect();
    }
  });

  test("a late model read cannot replace settings from a newer configuration read", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine);
    const requested = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    engine.holdConfigReply = release.promise;
    engine.onRequest = (tag) => {
      if (tag === "server.getConfig") requested.resolve();
    };
    try {
      const older = service.listModels();
      await requested.promise;
      engine.holdConfigReply = undefined;
      engine.configuredModel = "sonnet";
      await service.listModels();
      release.resolve();
      await older;
      const space = await service.createSpace({ title: "New notes" });
      expect(space.model).toEqual({ providerInstanceId: "claudeAgent", model: "sonnet" });
    } finally {
      release.resolve();
      await service.disconnect();
    }
  });

  test("overlapping model reads that finish in order use the newer provider list", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine);
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    const requested = Promise.withResolvers<void>();
    engine.holdConfigReply = first.promise;
    engine.onRequest = (tag) => {
      if (tag === "server.getConfig") requested.resolve();
    };
    try {
      const older = service.listModels();
      await requested.promise;
      engine.holdConfigReply = second.promise;
      engine.providers = [{
        instanceId: "claude", driver: "claudeAgent", enabled: true, installed: true,
        auth: { status: "authenticated" }, models: [{ slug: "sonnet", name: "Claude Sonnet" }],
      }];
      const newer = service.listModels();
      first.resolve();
      await expect(older).resolves.toEqual([]);
      second.resolve();
      await expect(newer).resolves.toEqual([expect.objectContaining({ modelId: "sonnet" })]);
    } finally {
      first.resolve();
      second.resolve();
      await service.disconnect();
    }
  });

  test("an automatic visit sends the rendered watermark and refuses a retired opening", async () => {
    const engine = new ScriptedEngine();
    const shown = "2026-11-24T12:01:00.000Z";
    const newer = "2026-11-24T12:02:00.000Z";
    engine.projections.set("lisbon", { thread: { id: "lisbon", createdAt: shown } });
    const { service } = await connected(engine, [5]);
    try {
      const opened = await service.selectSpace("lisbon");
      const { socket, id } = engine.request("orchestration.subscribeThread", "lisbon");
      socket.push({ _tag: "Chunk", requestId: id, values: [{
        kind: "event",
        sequence: 2,
        event: { threadId: "lisbon", type: "turn-item.updated", payload: {
          id: "later", type: "assistant_message", text: "New reply", ordinal: 1, updatedAt: newer,
        } },
      }] });
      await waitFor(async () => expect((await service.snapshot()).conversation?.messages.at(-1)?.text).toBe("New reply"));

      expect(opened?.visitMark).toBe(shown);
      expect((await service.snapshot()).conversation?.visitMark).toBe(newer);
      const visit = { spaceId: "lisbon", selection: opened!.selection, through: shown };
      await service.markSpaceReadThrough(visit);
      expect(engine.commands.at(-1)).toMatchObject({ type: "thread.visit", threadId: "lisbon", visitedAt: shown });
      expect(engine.commands.at(-1)).not.toHaveProperty("opened");
      const visited = engine.commands.length;
      await expect(service.markSpaceReadThrough({ ...visit, through: "2026-11-24T12:03:00.000Z" })).rejects.toMatchObject({ code: "invalid" });
      expect(engine.commands).toHaveLength(visited);
      const reopened = await service.selectSpace("lisbon");
      const before = engine.commands.length;
      await expect(service.markSpaceReadThrough(visit)).rejects.toMatchObject({ code: "invalid" });
      expect(engine.commands).toHaveLength(before);

      engine.sockets.at(-1)!.drop();
      await waitFor(async () => {
        const snapshot = await service.snapshot();
        expect(snapshot.connection.state).toBe("connected");
        expect(snapshot.conversation).toMatchObject({ spaceId: "lisbon" });
        expect(snapshot.conversation?.selection).not.toBe(reopened?.selection);
      });
      const reconnected = engine.commands.length;
      await expect(service.markSpaceReadThrough({ ...visit, selection: reopened!.selection })).rejects.toMatchObject({ code: "invalid" });
      expect(engine.commands).toHaveLength(reconnected);
    } finally {
      await service.disconnect();
    }
  });

  test("forwards activity from an unopened Space on the current connection", async () => {
    const directory = mkdtempSync(join(tmpdir(), "botto-push-connection-"));
    const file = join(directory, "bridge.json");
    const relay = "https://relay.example";
    const scope = { environmentID: environmentId, projectID: projectId };
    const deviceID = "1".repeat(32);
    const events: JsonObject[] = [];
    let now = 1_800_000_000;
    const time = () => new Date(now * 1_000).toISOString();
    writeFileSync(file, JSON.stringify({
      relay, token: "ab".repeat(32),
      devices: { [deviceID]: {
        codeExpiry: now - 300,
        confirmed: true,
        registration: { scope, generation: 1, target: {
          token: "12".repeat(32), bundleID: "com.sree.botto", environment: "sandbox",
        } },
      } },
    }));
    const notifications = new PhoneNotifications({
      relay, file, port: 0, host: "127.0.0.1", now: () => now,
      routes: () => ({ lan: "http://127.0.0.1:4100" }),
      fetch: async (_url, init) => {
        events.push(JSON.parse(String(init.body)));
        return Response.json({ v: 1, status: "accepted" });
      },
    });
    const engine = new ScriptedEngine();
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("garden", "Garden plan", {
        activityRunStatus: "completed", latestRunId: "old-run", latestRunCompletedAt: time(),
      }),
      engine.shell("foreign", "Different workspace", { projectId: "another-project" }),
    ];
    now += 5;
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [],
      notifications,
    });
    try {
      expect(await service.notificationBridgeStatus()).toEqual({ state: "waitingForConnection" });
      await service.connect();
      expect(await service.notificationBridgeStatus()).toEqual({ state: "ready", routes: ["lan"] });
      const rawCode = await service.createNotificationPairingCode("lan");
      const code = JSON.parse(Buffer.from(rawCode.slice("botto-push-v1.".length), "base64").toString());
      expect(code).toMatchObject({ host: "127.0.0.1", scope, expiresAt: now + 300 });
      expect(code.port).not.toBe(3775);
      expect(engine.sockets).toHaveLength(1);
      const { socket, id } = engine.request("orchestration.subscribeThread", "garden");
      expect(socket.requests.filter(({ tag }) => tag === "orchestration.subscribeThread").map(({ payload }) =>
        (payload as JsonObject)["threadId"])).toEqual(["main", "garden"]);

      const request = {
        id: "request-1", kind: "user_input", status: "pending", createdAt: time(), responseCapability: { type: "direct" },
      };
      const sendRequest = (threadId: string, status: string) => socket.push({
        _tag: "Chunk", requestId: id, values: [{
          kind: "event", event: { type: "runtime-request.updated", threadId, payload: { ...request, status } },
        }],
      });
      sendRequest("foreign", "pending");
      sendRequest("garden", "pending");
      sendRequest("garden", "pending");
      sendRequest("garden", "resolved");
      await waitFor(async () => expect(events.map(({ kind }) => kind)).toEqual(["question", undefined]));
      const completed = engine.shell("garden", "Garden plan", {
        activityRunStatus: "completed", latestRunId: "new-run", latestRunCompletedAt: time(),
      });
      engine.pushShell({ kind: "thread.updated", thread: {
        ...completed, title: "Work still running", pendingBackgroundTasks: [{ kind: "background_task" }],
      } });
      await waitFor(async () => expect((await service.snapshot()).spaces.find(({ id }) => id === "garden")?.title)
        .toBe("Work still running"));
      expect(events).toHaveLength(2);
      engine.pushShell({ kind: "thread.updated", thread: completed });
      await waitFor(async () => expect(events.map(({ kind }) => kind)).toEqual(["question", undefined, "reply"]));
      expect(events[0]?.["targets"]).toMatchObject([{ device_id: deviceID, generation: 1 }]);
      expect(events[0]?.["request_id"]).toMatch(/^[a-f0-9]{64}$/);
      expect(events[1]?.["request_id"]).toBe(events[0]?.["request_id"]);
      expect((await service.snapshot()).selectedSpaceId).toBeUndefined();

      engine.pushShell({ kind: "thread.removed", threadId: "garden" });
      await waitFor(async () => expect((await service.snapshot()).spaces.map(({ id }) => id)).toEqual(["main"]));
      sendRequest("garden", "expired");
      socket.drop();
      await waitFor(async () => expect(await service.notificationBridgeStatus()).toEqual({ state: "waitingForConnection" }));
      await expect(service.createNotificationPairingCode("lan")).rejects.toMatchObject({ code: "disconnected" });
      expect(events).toHaveLength(3);
    } finally {
      await service.disconnect();
      await notifications.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("reconnects if opening the notification stream synchronously loses the connection", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: async () => {
        const socket = await engine.open();
        const send = socket.send.bind(socket);
        if (engine.sockets.length === 1) {
          socket.send = (message) => {
            if (JSON.parse(message).tag === "orchestration.subscribeThread") throw new Error("Connection closed");
            send(message);
          };
        }
        return socket;
      },
      notifications: {
        notificationBridgeStatus: async () => ({ state: "ready", routes: [] }),
        createNotificationPairingCode: async () => { throw new Error("No notification route"); },
        onSpaceActivity: (session) => session?.subscribeThread("main"),
      },
      reconnectDelaysMs: [10],
    });
    try {
      await service.connect();
      expect((await service.snapshot()).connection.state).toBe("disconnected");
      await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
      expect(engine.sockets).toHaveLength(2);
      expect((await service.snapshot()).bot?.mainSpaceId).toBe("main");
    } finally {
      await service.disconnect();
    }
  });

  test("connects, adopts the Main Space from bot.json and lists Spaces in shelf order", async () => {
    const { service, events } = await connected();
    const snapshot = await service.snapshot();
    expect(snapshot.connection).toEqual({ state: "connected" });
    expect(snapshot.bot).toMatchObject({ id: projectId, name: "Pip", mainSpaceId: "main" });
    expect(snapshot.spaces.map((space) => [space.id, space.isMain])).toEqual([
      ["main", true],
      ["garden", false],
      ["lisbon", false],
    ]);
    expect(events.map((event) => event.type)).toContain("spaces");
    expect(events.at(-1)).toEqual({ type: "connection", connection: { state: "connected" } });
  });

  test("moves a pinned Space by dispatching a key between its new neighbours", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip", { pinnedAt, pinOrderKey: "z" }),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "h" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
    ];
    const { service } = await connected(engine);

    await service.movePinnedSpace("taxes", { before: "garden" });
    const reorder = engine.commands.at(-1);
    expect(reorder).toMatchObject({ type: "thread.pin.reorder", threadId: "taxes" });
    const key = reorder?.["orderKey"];
    expect(typeof key === "string" && "g" < key && key < "h").toBe(true);

    await service.movePinnedSpace("lisbon", {});
    const append = engine.commands.at(-1);
    expect(append).toMatchObject({ type: "thread.pin.reorder", threadId: "lisbon" });
    const lastKey = append?.["orderKey"];
    // The Main Space keeps its own place, so the end is after Taxes, clear of the Main Space's key.
    expect(typeof lastKey === "string" && "m" < lastKey && lastKey !== "z").toBe(true);
  });

  test("plans pins clear of other projects' keys", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "t" }),
      // Another project's pin shares the key space.
      engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "j", projectId: "another-project" }),
    ];
    const { service } = await connected(engine);
    const reorders = () => engine.commands.filter((command) => command["type"] === "thread.pin.reorder");

    // Taxes before Garden plan: "j", their midpoint, is another project's, so one key past it.
    await service.movePinnedSpace("taxes", { before: "garden" });
    expect(reorders()).toHaveLength(1);
    const key = String(reorders()[0]!["orderKey"]);
    expect(key > "g" && key < "m" && key !== "j").toBe(true);

  });

  test("follows a pinned thread moved to another project, and one moved here", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "t" }),
      engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "j", projectId: "another-project" }),
    ];
    const { service } = await connected(engine);
    // Taxes leaves for another project: it leaves Botto's Spaces, and its key is now held elsewhere.
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "t", projectId: "another-project" }) });
    await waitFor(async () => expect((await service.snapshot()).spaces.map((space) => space.id)).not.toContain("taxes"));
    // Elsewhere arrives here, unpinned: its "j" is no longer kept clear of.
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("elsewhere", "Elsewhere", { pinnedAt: null }) });
    await waitFor(async () => expect((await service.snapshot()).spaces.map((space) => space.id)).toContain("elsewhere"));
    await service.setSpacePinned("lisbon", false);
    await service.setSpacePinned("lisbon", true);
    // After "m", "t" is held by Taxes in the other project: the new pin steps past it.
    expect(engine.commands.at(-1)?.["type"]).toBe("thread.pin");
    const pin = engine.commands.at(-1)?.["orderKey"];
    expect(typeof pin === "string" && pin > "m" && pin !== "t").toBe(true);
    await service.disconnect();
  });

  test("rewrites the pinned keys, as T3 does, when a move lands next to a keyless pin", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("garden", "Garden plan", { pinnedAt }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "t" }),
    ];
    const { service } = await connected(engine);
    // T3's order: keyed pins by key, then keyless ones.
    expect((await service.snapshot()).spaces.filter((space) => space.isPinned).map((space) => space.id)).toEqual(["lisbon", "taxes", "garden"]);

    await service.movePinnedSpace("lisbon", {});
    const keys = new Map<string, string | undefined>([["lisbon", "m"], ["garden", undefined], ["taxes", "t"]]);
    for (const command of engine.commands.filter((candidate) => candidate["type"] === "thread.pin.reorder")) {
      keys.set(String(command["threadId"]), String(command["orderKey"]));
    }
    const order = [...keys].sort(([, lhs], [, rhs]) => ((lhs ?? "~") < (rhs ?? "~") ? -1 : 1)).map(([id]) => id);
    expect(order).toEqual(["taxes", "garden", "lisbon"]);
  });

  test("never makes up a key next to a corrupt one", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "NOT-A-KEY" }),
      engine.shell("garden", "Garden plan"),
    ];
    const { service } = await connected(engine);
    await service.setSpacePinned("garden", true);
    // A corrupt last key: the pin goes without a key, as T3's own clients send it.
    expect(engine.commands.at(-1)).toEqual(expect.not.objectContaining({ orderKey: expect.anything() }));
    expect(engine.commands.at(-1)).toMatchObject({ type: "thread.pin", threadId: "garden" });
  });

  test("pins a Space at the end of the pinned ones", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("garden", "Garden plan"),
    ];
    const { service } = await connected(engine);
    await service.setSpacePinned("garden", true);
    const pin = engine.commands.at(-1);
    expect(pin).toMatchObject({ type: "thread.pin", threadId: "garden" });
    const key = pin?.["orderKey"];
    expect(typeof key === "string" && key > "m").toBe(true);
    await service.setSpacePinned("garden", false);
    expect(engine.commands.at(-1)).toMatchObject({ type: "thread.unpin", threadId: "garden" });
  });

  test("pins a Space just before a pinned one in one pin, keying older keyless pins first (W19's pinChannel)", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("garden", "Garden plan"),
      engine.shell("notes", "Notes"),
      engine.shell("loose", "Loose ends"),
    ];
    const { service } = await connected(engine);
    const written = engine.commands.length;
    // Into the gap between Lisbon trip and Taxes: one pin, with its key, and nothing else; it's done once it shows.
    expect(await service.setSpacePinned("garden", true, { before: "taxes" })).toEqual([{ id: "garden", orderKey: "j" }]);
    expect(engine.commands.slice(written)).toEqual([expect.objectContaining({ type: "thread.pin", threadId: "garden", orderKey: "j" })]);
    expect((await service.snapshot()).spaces.find((space) => space.id === "garden")).toMatchObject({ isPinned: true, pinOrder: "j" });
    // Already pinned: nothing is sent.
    expect(await service.setSpacePinned("garden", true, { before: "lisbon" })).toEqual([]);
    expect(engine.commands).toHaveLength(written + 1);

    // With a keyless pin in the section, the section is keyed first, then the pin goes in.
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("garden", "Garden plan", { pinnedAt }) });
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.pinOrder).toBeUndefined());
    const before = engine.commands.length;
    const writes = await service.setSpacePinned("notes", true, { before: "taxes" });
    const sent = engine.commands.slice(before);
    expect(sent.map((command) => command["type"])).toEqual([...sent.slice(0, -1).map(() => "thread.pin.reorder"), "thread.pin"]);
    expect(sent.map((command) => [command["threadId"], command["orderKey"]])).toEqual(writes.map(({ id, orderKey }) => [id, orderKey]));
    const order = (await service.snapshot()).spaces.filter((space) => space.isPinned && !space.isMain).sort((a, b) => (a.pinOrder! < b.pinOrder! ? -1 : 1));
    expect(order.map((space) => space.id)).toEqual(["lisbon", "notes", "taxes", "garden"]);
    // Before the Main Space, or a Space that isn't pinned, is refused before anything is sent.
    const after = engine.commands.length;
    await expect(service.setSpacePinned("loose", true, { before: "main" })).rejects.toMatchObject({ code: "invalid" });
    await expect(service.setSpacePinned("loose", true, { before: "loose" })).rejects.toMatchObject({ code: "invalid" });
    expect(engine.commands).toHaveLength(after);
    await service.disconnect();
  });

  test("takes pins and moves in turn, each planned from the pins the last one left", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan"), engine.shell("taxes", "Taxes")];
    const { service } = await connected(engine);
    // Asked at once, as two quick drops: the second plans after the first shows, so the keys differ.
    const pins = await Promise.all([service.setSpacePinned("lisbon", true), service.setSpacePinned("garden", true), service.setSpacePinned("taxes", true, { before: "lisbon" })]);
    const keys = pins.map((writes) => writes.at(-1)!.orderKey!);
    expect(new Set(keys).size).toBe(3);
    expect(keys[2]! < keys[0]! && keys[0]! < keys[1]!).toBe(true);
    await service.disconnect();
  });

  test("refuses pins queued behind one that may have gone through unseen, and plans later ones around its key", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan"), engine.shell("taxes", "Taxes")];
    const { service } = await connected(engine, undefined, undefined, { pinConfirmTimeoutMs: 40 });
    // The first pin shows only after its wait is over.
    engine.echoDelayMs = 120;
    const first = service.setSpacePinned("lisbon", true);
    const queued = service.setSpacePinned("garden", true);
    await expect(first).rejects.toMatchObject({ code: "uncertain" });
    await expect(queued).rejects.toMatchObject({ code: "uncertain" });
    expect(engine.commands.filter((command) => command["type"] === "thread.pin").map((command) => command["threadId"])).toEqual(["lisbon"]);
    // Asked before the late update comes, the next pin still steps past the key T3 took.
    engine.echoDelayMs = 0;
    const taken = String(engine.commands.find((command) => command["type"] === "thread.pin")?.["orderKey"]);
    const next = await service.setSpacePinned("taxes", true);
    expect(next.at(-1)!.orderKey! > taken).toBe(true);
    await service.disconnect();
  });

  test("keys nothing for an archived Space, and calls a pin that failed after a key was written uncertain", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }), engine.shell("garden", "Garden plan", { pinnedAt }), engine.shell("notes", "Notes")];
    engine.archivedShells = [engine.shell("taxes", "Taxes", { archivedAt: "2026-11-25T12:00:00Z" })];
    const { service } = await connected(engine);
    const sent = engine.commands.length;
    await expect(service.setSpacePinned("taxes", true, { before: "lisbon" })).rejects.toMatchObject({ code: "invalid" });
    expect(engine.commands).toHaveLength(sent);
    // A keyless pin means the section is keyed first; the engine takes those keys, then refuses the pin.
    engine.answers.push({ value: { sequence: 90 } }, { value: { sequence: 91 } }, { fail: { _tag: "OrchestrationV2DispatchCommandError", message: "Thread is archived." } });
    await expect(service.setSpacePinned("notes", true)).rejects.toMatchObject({ code: "uncertain" });
    expect(engine.commands.slice(sent).map((command) => command["type"])).toEqual(["thread.pin.reorder", "thread.pin.reorder", "thread.pin"]);
    await service.disconnect();
  });

  test("calls a pin waiting to show uncertain as soon as the connection ends", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan")];
    const { service } = await connected(engine);
    engine.echoPins = false;
    const pin = service.setSpacePinned("lisbon", true);
    const queued = service.setSpacePinned("garden", true);
    await waitFor(async () => expect(engine.commands.some((command) => command["type"] === "thread.pin")).toBe(true));
    const ended = Date.now();
    await service.disconnect();
    await expect(pin).rejects.toMatchObject({ code: "uncertain" });
    await expect(queued).rejects.toMatchObject({ code: expect.stringMatching(/^(disconnected|uncertain)$/u) });
    // Well inside the default ten seconds.
    expect(Date.now() - ended).toBeLessThan(1_000);
  });

  test("keeps a key that may have been taken from later pins, whatever else of its Space changes", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan"), engine.shell("taxes", "Taxes")];
    const { service } = await connected(engine, undefined, undefined, { pinConfirmTimeoutMs: 40 });
    engine.echoPins = false;
    const keys = () => engine.commands.filter((command) => command["type"] === "thread.pin").map((command) => command["orderKey"]);
    // T3 takes Lisbon's pin, but the reply says nothing usable.
    engine.answers.push({ value: {} });
    await expect(service.setSpacePinned("lisbon", true)).rejects.toMatchObject({ code: "uncertain" });
    // T3 takes Garden's pin and says so, but the Spaces don't show it; then only Garden's name changes.
    await expect(service.setSpacePinned("garden", true)).rejects.toMatchObject({ code: "uncertain" });
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("garden", "Garden ideas") });
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.title).toBe("Garden ideas"));
    engine.echoPins = true;
    await service.setSpacePinned("taxes", true);
    expect(new Set(keys()).size).toBe(3);
    await service.disconnect();
  });

  test("keeps a newer key for a Space clear even after an older one for it shows", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "b" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("notes", "Notes"),
    ];
    const { service } = await connected(engine, undefined, undefined, { pinConfirmTimeoutMs: 40 });
    engine.echoPins = false;
    // Two moves of Lisbon trip that T3 takes, neither shown in time.
    await expect(service.movePinnedSpace("lisbon", { before: "taxes" })).rejects.toMatchObject({ code: "uncertain" });
    await expect(service.movePinnedSpace("lisbon", { before: "taxes" })).rejects.toMatchObject({ code: "uncertain" });
    const [older, newer] = engine.commands.filter((command) => command["type"] === "thread.pin.reorder").map((command) => String(command["orderKey"]));
    expect(older).not.toBe(newer);
    // The older one shows late; the newer may still land.
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: older! }) });
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "lisbon")?.pinOrder).toBe(older));
    engine.echoPins = true;
    const [pin] = (await service.setSpacePinned("notes", true, { before: "taxes" })).slice(-1);
    expect([older, newer]).not.toContain(pin!.orderKey);
    await service.disconnect();
  });

  test("reads the archive before assigning keys when the connection's first archive read failed", async () => {
    const engine = new ScriptedEngine();
    engine.archivedShells = [engine.shell("elsewhere", "Elsewhere", {
      projectId: "another-project", archivedAt: "2026-11-25T12:00:00Z", pinnedAt: "2026-11-24T12:00:00Z", pinOrderKey: "n",
    })];
    engine.failNextArchiveRead = true;
    const { service } = await connected(engine);
    try {
      engine.failNextArchiveRead = true;
      await expect(service.setSpacePinned("garden", true)).rejects.toBeDefined();
      expect(engine.commands.some((command) => command["type"] === "thread.pin")).toBe(false);
      expect(await service.setSpacePinned("garden", true)).toEqual([{ id: "garden", orderKey: "u" }]);
    } finally {
      await service.disconnect();
    }
  });

  test("reserves a pin archived after the first archive read while the connection is saving", async () => {
    const engine = new ScriptedEngine();
    const garden = engine.shell("garden", "Garden plan", { pinnedAt: "2026-11-24T12:00:00Z", pinOrderKey: "n" });
    engine.shells = [engine.shell("main", "Pip"), garden, engine.shell("notes", "Notes")];
    const credentials = new MemoryCredentials();
    credentials.save = async () => {
      engine.archivedShells = [{ ...garden, archivedAt: "2026-11-25T12:00:00Z" }];
      engine.pushShell({ kind: "thread.removed", location: "active", threadId: "garden" });
    };
    const { service } = await connected(engine, [], credentials);
    try {
      expect(await service.setSpacePinned("notes", true)).toEqual([{ id: "notes", orderKey: "u" }]);
      await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")?.isArchived).toBe(true));
    } finally {
      await service.disconnect();
    }
  });

  test("keeps a pin's key clear while its Space may be on its way into the archive", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "j" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("notes", "Notes"),
    ];
    const { service } = await connected(engine);
    // Another device archives Garden plan: it leaves the active list before the archive is read again.
    engine.archiveDelayMs = 200;
    engine.archivedShells = [engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "j", archivedAt: "2026-11-25T12:00:00Z" })];
    engine.pushShell({ kind: "thread.removed", threadId: "garden", location: "active" });
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")).toBeUndefined());
    const [pin] = (await service.setSpacePinned("notes", true, { before: "taxes" })).slice(-1);
    expect(pin!.orderKey).not.toBe("j");
    await service.disconnect();
  });

  test("keeps clear of another project's pin key once it's archived", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("notes", "Notes"),
      engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "j", projectId: "another-project" }),
    ];
    const { service } = await connected(engine);
    // Another project's pin is archived: it leaves the active list, and the archive lists it.
    engine.archivedShells = [engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "j", projectId: "another-project", archivedAt: "2026-11-25T12:00:00Z" })];
    engine.pushShell({ kind: "thread.removed", threadId: "elsewhere", location: "active" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const [pin] = (await service.setSpacePinned("notes", true, { before: "taxes" })).slice(-1);
    expect(pin!.orderKey).not.toBe("j");
    await service.disconnect();
  });

  test("keeps a pin's key clear when an earlier archive read answers while a later one is out", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "j" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("notes", "Notes"),
    ];
    const { service } = await connected(engine);
    const gone = async () => waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")).toBeUndefined());
    // Archived, restored and archived again: the first read answers quickly, from before; the second is slow.
    engine.archiveDelays = [50, 2_000];
    engine.pushShell({ kind: "thread.removed", threadId: "garden", location: "active" });
    await gone();
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "j" }) });
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "garden")).toBeDefined());
    engine.pushShell({ kind: "thread.removed", threadId: "garden", location: "active" });
    await gone();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const [pin] = (await service.setSpacePinned("notes", true, { before: "taxes" })).slice(-1);
    expect(pin!.orderKey).not.toBe("j");
    await service.disconnect();
  });

  test("lets go of another project's pin key once the archive shows it was deleted", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("notes", "Notes"),
      engine.shell("gone", "Gone", { pinnedAt, pinOrderKey: "n", projectId: "another-project" }),
      engine.shell("kept", "Kept", { pinnedAt, pinOrderKey: "q", projectId: "another-project" }),
    ];
    const { service } = await connected(engine);
    // Deleted, which T3 says as it says an archive: the archive read then doesn't list it.
    engine.pushShell({ kind: "thread.removed", threadId: "gone", location: "active" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const [pin] = (await service.setSpacePinned("notes", true)).slice(-1);
    expect(pin!.orderKey).toBe("n");
    await service.disconnect();
  });

  test("keeps another project's restored pin key clear when an archive read from before answers late", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "g" }),
      engine.shell("taxes", "Taxes", { pinnedAt, pinOrderKey: "m" }),
      engine.shell("notes", "Notes"),
      engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "h", projectId: "another-project" }),
    ];
    const { service } = await connected(engine);
    // Archived at "h"; the archive read is slow. Meanwhile it's restored and moved to "j".
    engine.archiveDelays = [200];
    engine.archivedShells = [engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "h", projectId: "another-project", archivedAt: "2026-11-25T12:00:00Z" })];
    engine.pushShell({ kind: "thread.removed", threadId: "elsewhere", location: "active" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("elsewhere", "Elsewhere", { pinnedAt, pinOrderKey: "j", projectId: "another-project" }) });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const [pin] = (await service.setSpacePinned("notes", true, { before: "taxes" })).slice(-1);
    expect(pin!.orderKey).not.toBe("j");
    await service.disconnect();
  });

  test("sees a pin's key on a Space archived just after T3 took the pin", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("notes", "Notes")];
    const { service } = await connected(engine, undefined, undefined, { pinConfirmTimeoutMs: 1_000 });
    engine.echoPins = false;
    const pin = service.setSpacePinned("notes", true);
    await waitFor(async () => expect(engine.commands.some((command) => command["type"] === "thread.pin")).toBe(true));
    const key = String(engine.commands.find((command) => command["type"] === "thread.pin")?.["orderKey"]);
    // Another device archives it before the stream shows the pin: only the archive lists the key.
    engine.archivedShells = [engine.shell("notes", "Notes", { pinnedAt: "2026-11-24T12:00:00Z", pinOrderKey: key, archivedAt: "2026-11-25T12:00:00Z" })];
    engine.pushShell({ kind: "thread.removed", threadId: "notes", location: "active" });
    expect(await pin).toEqual([{ id: "notes", orderKey: key }]);
    await service.disconnect();
  });

  test("stops a section rewrite if another project's pin takes the next key between writes", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [engine.shell("main", "Pip"), engine.shell("old", "Older pin", { pinnedAt }), engine.shell("notes", "Notes")];
    const { service } = await connected(engine);
    try {
      engine.onRequest = (tag) => {
        if (tag !== "orchestration.dispatchCommand") return;
        engine.onRequest = undefined;
        engine.pushShell({ kind: "thread.updated", thread: engine.shell("other", "Other pin", {
          projectId: "another-project", pinnedAt, pinOrderKey: "rj",
        }) });
      };
      await expect(service.setSpacePinned("notes", true)).rejects.toMatchObject({ code: "uncertain" });
      expect(engine.commands.filter((command) => command["type"] === "thread.pin.reorder")).toHaveLength(1);
      expect(engine.commands.some((command) => command["type"] === "thread.pin")).toBe(false);
    } finally {
      await service.disconnect();
    }
  });

  test("leaves no two pins with one key when a pin's keying is cut short", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [
      engine.shell("main", "Pip"),
      engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "ff" }),
      engine.shell("garden", "Garden plan", { pinnedAt, pinOrderKey: "kk" }),
      engine.shell("taxes", "Taxes", { pinnedAt }),
      engine.shell("notes", "Notes"),
    ];
    const { service } = await connected(engine);
    // The section is keyed first; T3 takes the first key, then refuses the second.
    engine.answers.push({ value: { sequence: 90 } }, { fail: { _tag: "OrchestrationV2DispatchCommandError", message: "Busy." } });
    await expect(service.setSpacePinned("notes", true, { before: "lisbon" })).rejects.toMatchObject({ code: "uncertain" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const keys = engine.shells.flatMap((shell) => (shell["pinnedAt"] != null && shell["pinOrderKey"] != null ? [String(shell["pinOrderKey"])] : []));
    expect(engine.commands.filter((command) => command["type"] === "thread.pin.reorder")).toHaveLength(2);
    expect(new Set(keys).size).toBe(keys.length);
    await service.disconnect();
  });

  test("pins again a Space just unpinned, once the unpin shows", async () => {
    const engine = new ScriptedEngine();
    const pinnedAt = "2026-11-24T12:00:00Z";
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip", { pinnedAt, pinOrderKey: "n" })];
    const { service } = await connected(engine);
    engine.echoDelayMs = 30;
    expect(await service.setSpacePinned("lisbon", false)).toEqual([]);
    const pin = await service.setSpacePinned("lisbon", true);
    expect(engine.commands.slice(-2).map((command) => command["type"])).toEqual(["thread.unpin", "thread.pin"]);
    expect(pin).toEqual([{ id: "lisbon", orderKey: expect.any(String) }]);
    await waitFor(async () => expect((await service.snapshot()).spaces.find((space) => space.id === "lisbon")?.isPinned).toBe(true));
    await service.disconnect();
  });

  test("calls a pin uncertain at once when the connection ends just after its reply", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip")];
    const { service } = await connected(engine);
    engine.echoPins = false;
    engine.closeAfterPinReply = true;
    const asked = Date.now();
    await expect(service.setSpacePinned("lisbon", true)).rejects.toMatchObject({ code: "uncertain" });
    expect(Date.now() - asked).toBeLessThan(1_000);
    await service.disconnect();
  });

  test("calls a pin that never shows uncertain, and lets the next one go", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("lisbon", "Lisbon trip"), engine.shell("garden", "Garden plan")];
    const { service } = await connected(engine, undefined, undefined, { pinConfirmTimeoutMs: 50 });
    engine.echoPins = false;
    await expect(service.setSpacePinned("lisbon", true)).rejects.toMatchObject({ code: "uncertain" });
    engine.echoPins = true;
    expect(await service.setSpacePinned("garden", true)).toHaveLength(1);
    await service.disconnect();
  });

  test("a lost reply makes a send uncertain, and nothing replays it (ADR 0005)", async () => {
    const { engine, service } = await connected(undefined, [10]);
    const opened = await service.selectSpace("lisbon");
    const visits = engine.commands.length;
    engine.answers.push("drop");
    await expect(service.send({ spaceId: "lisbon", selection: opened!.selection, text: "Book the 8:12", attachments: [] })).rejects.toMatchObject({ code: "uncertain" });
    // The service reconnects and reopens the Space, but never sends the message again.
    await waitFor(async () => expect((await service.snapshot()).selectedSpaceId).toBe("lisbon"));
    // Reopening after the reconnect is a new opening, so nothing taken on the old one still applies (W3-F11).
    await waitFor(async () => expect((await service.snapshot()).conversation?.selection).toBeDefined());
    expect((await service.snapshot()).conversation?.selection).not.toBe(opened!.selection);
    const sends = engine.commands.slice(visits).filter((command) => command["type"] === "message.dispatch");
    expect(sends.map((command) => command["text"])).toEqual(["Book the 8:12"]);
    await service.disconnect();
  });

  test("an engine's refusal is a plain failure, not an uncertain one", async () => {
    const { engine, service } = await connected();
    engine.answers.push({ fail: { _tag: "OrchestrationV2DispatchCommandError", message: "Thread is archived." } });
    await expect(service.renameSpace("lisbon", "Porto")).rejects.toMatchObject({ code: "failed", message: "Thread is archived." });
    engine.answers.push({ value: { sequence: null } });
    await expect(service.setSpacePinned("lisbon", true)).rejects.toMatchObject({ code: "uncertain" });
  });

  test.each([
    ["archive", true, "thread.archive"],
    ["restore", false, "thread.unarchive"],
  ] as const)("retries %s once when the engine rejected a deleted child", async (_, archived, type) => {
    const { engine, service } = await connected();
    const deletedChild = { fail: { _tag: "OrchestrationV2DispatchCommandError", message: "Thread drawing-child is deleted." } };
    const changes = () => engine.commands.filter((command) => command["type"] === type);
    engine.answers.push(deletedChild, { value: { sequence: 90 } });
    await service.setSpaceArchived("lisbon", archived);
    expect(changes()).toHaveLength(2);
    expect(changes()[0]?.["commandId"]).not.toBe(changes()[1]?.["commandId"]);

    engine.answers.push(deletedChild, deletedChild);
    await expect(service.setSpaceArchived("lisbon", archived)).rejects.toMatchObject({ code: "failed" });
    expect(changes()).toHaveLength(4);
    await service.disconnect();
  });

  test.each([
    ["archive", true, "thread.archive"],
    ["restore", false, "thread.unarchive"],
  ] as const)("does not retry %s when the Space itself is deleted or the outcome is uncertain", async (_, archived, type) => {
    const { engine, service } = await connected();
    const changes = () => engine.commands.filter((command) => command["type"] === type);
    engine.answers.push({ fail: { _tag: "OrchestrationV2DispatchCommandError", message: "Thread lisbon is deleted." } });
    await expect(service.setSpaceArchived("lisbon", archived)).rejects.toMatchObject({ code: "failed", message: "Thread lisbon is deleted." });
    expect(changes()).toHaveLength(1);

    engine.answers.push("drop");
    await expect(service.setSpaceArchived("lisbon", archived)).rejects.toMatchObject({ code: "uncertain" });
    expect(changes()).toHaveLength(2);
    await service.disconnect();
  });

  test("conversation actions need the current selection of the current connection (ADR 0003)", async () => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", {
      visibleTurnItems: [
        {
          position: 0,
          visibility: "local",
          item: {
            id: "sent",
            type: "user_message",
            text: "Here",
            attachments: [{ type: "file", id: "shown-1", name: "shown.txt", mimeType: "text/plain", sizeBytes: 10 }],
          },
        },
      ],
    });
    const { service } = await connected(engine);
    await expect(service.send({ spaceId: "lisbon", selection: "none", text: "hi", attachments: [] })).rejects.toMatchObject({ code: "invalid" });
    const first = (await service.selectSpace("lisbon"))!.selection;
    const attachment = await service.uploadAttachment({ spaceId: "lisbon", name: "a.txt", mimeType: "text/plain", data: new Uint8Array([1]) });
    await service.selectSpace("garden");
    await expect(service.send({ spaceId: "lisbon", selection: first, text: "late", attachments: [] })).rejects.toMatchObject({ code: "invalid" });
    const again = (await service.selectSpace("lisbon"))!.selection;
    expect(again).not.toBe(first);
    // An action taken before switching away and back belongs to the earlier opening (W3-F11).
    const before = engine.commands.length;
    await expect(service.send({ spaceId: "lisbon", selection: first, text: "stale", attachments: [] })).rejects.toMatchObject({ code: "invalid" });
    await expect(service.stop("lisbon", first)).rejects.toMatchObject({ code: "invalid" });
    await expect(
      service.respondToRequest({ spaceId: "lisbon", selection: first, requestId: "any", response: { kind: "text", text: "x" } }),
    ).rejects.toMatchObject({ code: "invalid" });
    // An action that names no opening at all, as an IPC caller could send, is refused too.
    await expect(
      service.send({ spaceId: "lisbon", selection: undefined as unknown as string, text: "none", attachments: [] }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(service.stop("lisbon", null as unknown as string)).rejects.toMatchObject({ code: "invalid" });
    expect(engine.commands.slice(before).map((command) => command["type"])).toEqual([]);
    // Selecting the same Space again doesn't revive what the earlier selection held.
    await expect(service.send({ spaceId: "lisbon", selection: again, text: "with file", attachments: [attachment] })).rejects.toMatchObject({ code: "invalid" });
    // A download belongs to the conversation that shows it.
    const shown = (await service.snapshot()).conversation?.messages[0]?.attachments[0];
    expect(shown?.name).toBe("shown.txt");
    await expect(service.downloadAttachment(attachment)).rejects.toMatchObject({ code: "invalid" });
    // A file a reply names resolves in the open Space, as BottoCore resolves it.
    await expect(service.downloadAttachment({ name: "report.pdf", path: "./outputs/report.pdf", mimeType: "application/pdf" })).resolves.toMatchObject({
      name: "report.pdf",
    });
    expect(engine.assetRequests.at(-1)).toEqual({ _tag: "workspace-file", threadId: "lisbon", path: "./outputs/report.pdf" });
    // A file card names the Space it shows in; another open Space refuses it before asking the engine.
    const requests = engine.assetRequests.length;
    const named = { name: "report.pdf", path: "./outputs/report.pdf", mimeType: "application/pdf" };
    await expect(service.downloadAttachment(named, { spaceId: "garden" })).rejects.toMatchObject({ code: "invalid" });
    expect(engine.assetRequests).toHaveLength(requests);
    await expect(service.downloadAttachment(named, { spaceId: "lisbon" })).resolves.toMatchObject({ name: "report.pdf" });
    await service.selectSpace("garden");
    await expect(service.downloadAttachment(shown!)).rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace("lisbon");
    await expect(service.downloadAttachment(shown!)).resolves.toMatchObject({ name: "shown.txt", data: new TextEncoder().encode("file bytes") });
  });

  test.each([
    ["note.MD", "text/markdown", "\uFEFF# Café\r\n"],
    ["notes.txt", "text/plain", "\uFEFFCafé\r\n"],
    ["activity.log", "text/plain", "INFO Café\r\n"],
    ["plants.csv", "text/csv", "Plant,Quantity\r\nBasil,2\r\n"],
    ["plan.json", "application/json", '{"amount":2}\r\n'],
    ["water.ts", "text/x-typescript", "export const liters = 2;\r\n"],
    ["water.cjs", "text/javascript", "module.exports = { liters: 2 };\r\n"],
  ])("%s downloads the original bytes inside the open Space's workspace", async (name, mimeType, source) => {
    const engine = new ScriptedEngine();
    const worktree = "/tmp/botto-test/lisbon-worktree";
    engine.projections.set("lisbon", { thread: { id: "lisbon", projectId, worktreePath: worktree } });
    engine.assetBody = source;
    const { service } = await connected(engine);
    await service.selectSpace("lisbon");
    const path = `./outputs/${name}`;
    const attachment = { name, path, mimeType };
    await expect(service.downloadAttachment(attachment, { spaceId: "lisbon" })).resolves.toEqual({
      name, mimeType, data: new TextEncoder().encode(source),
    });
    expect(engine.assetRequests.at(-1)).toEqual({
      _tag: "draft-workspace-file", cwd: worktree, path, disposition: "attachment",
    });
    await expect(service.downloadAttachment({ ...attachment, path: `${worktree}/outputs/${name}` })).resolves.toMatchObject({
      name,
    });
    expect(engine.assetRequests.at(-1)).toEqual({
      _tag: "draft-workspace-file", cwd: worktree, path, disposition: "attachment",
    });

    const requests = engine.assetRequests.length;
    await expect(service.downloadAttachment({ ...attachment, path: `${worktree}-other/${name}` })).rejects.toMatchObject({ code: "invalid" });
    await expect(service.downloadAttachment({ ...attachment, path: `~/${name}` })).rejects.toMatchObject({ code: "invalid" });
    expect(engine.assetRequests).toHaveLength(requests);
  });

  test.each([
    "md", "markdown", "txt", "text", "log", "csv", "tsv", "json", "jsonl", "xml", "yaml", "yml", "toml",
    "js", "cjs", "mjs", "jsx", "ts", "cts", "mts", "tsx", "py", "rb", "go", "rs", "swift", "java", "kt",
    "c", "h", "cpp", "css", "sh", "sql", "ini", "conf", "ndjson", "env",
  ])("a .%s reply file downloads through the attachment route", async (extension) => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", { thread: { id: "lisbon", projectId, worktreePath: null } });
    const { service } = await connected(engine);
    await service.selectSpace("lisbon");
    const name = `example.${extension}`;
    const path = `./outputs/${name}`;
    const mimeType = mimeTypeOf(name);
    await expect(service.downloadAttachment({ name, path, mimeType }, { spaceId: "lisbon" })).resolves.toEqual({
      name, mimeType, data: new TextEncoder().encode("file bytes"),
    });
    expect(engine.assetRequests.at(-1)).toEqual({
      _tag: "draft-workspace-file", cwd: workspace, path, disposition: "attachment",
    });
  });

  test.each([
    ["notes", "text/plain; charset=utf-8", "draft-workspace-file"],
    ["result", "application/problem+json", "draft-workspace-file"],
    ["page.html", "text/html", "workspace-file"],
    ["diagram.svg", "image/svg+xml", "workspace-file"],
    ["formatted.rtf", "text/rtf", "workspace-file"],
    ["archive.zip", "application/zip", "workspace-file"],
    ["example", "application/octet-stream", "workspace-file"],
  ])("a reply file %s with type %s uses %s", async (name, mimeType, expectedRoute) => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", { thread: { id: "lisbon", projectId, worktreePath: null } });
    const { service } = await connected(engine);
    await service.selectSpace("lisbon");
    await service.downloadAttachment({ name, path: `./${name}`, mimeType }, { spaceId: "lisbon" });
    expect(engine.assetRequests.at(-1)).toMatchObject({ _tag: expectedRoute });
  });

  test.each(["before", "during"])("a Markdown download stops if the Space changes projects %s URL signing", async (when) => {
    const engine = new ScriptedEngine();
    const thread = { id: "lisbon", projectId, worktreePath: "/tmp/botto-test/lisbon-worktree" };
    engine.projections.set(thread.id, { thread });
    const { service } = await connected(engine);
    await service.selectSpace(thread.id);
    const { socket, id } = engine.request("orchestration.subscribeThread", thread.id);
    const move = () => socket.push({ _tag: "Chunk", requestId: id, values: [{
      kind: "event", sequence: 2,
      event: { threadId: thread.id, type: "thread.metadata-updated", payload: { ...thread, projectId: "another-project", worktreePath: null } },
    }] });
    // The detail stream can deliver the move before the Space list removes the thread.
    if (when === "before") {
      move();
      await new Promise<void>((resolve) => setImmediate(resolve));
    } else {
      engine.onRequest = (tag) => { if (tag === "assets.createUrl") move(); };
    }
    const markdown = { name: "note.md", path: "./note.md", mimeType: "text/markdown" };
    await expect(service.downloadAttachment(markdown, { spaceId: thread.id })).rejects.toMatchObject({ code: "invalid" });
    expect(engine.assetRequests).toHaveLength(when === "before" ? 0 : 1);
  });

  test("a window told to close a Space gets its conversation again when it reopens", async () => {
    const { service, events } = await connected();
    await service.selectSpace("lisbon");
    await service.selectSpace(null);
    const before = events.length;
    await service.selectSpace("lisbon");
    expect(events.slice(before).map((event) => event.type)).toEqual(["selection", "conversation"]);
  });

  test("a Space stream the engine ends with an error reopens that Space on the same connection", async () => {
    const { engine, service } = await connected(undefined, [10]);
    await service.selectSpace("lisbon");
    const thread = engine.sockets.at(-1)!;
    const request = thread.requests.find((frame) => frame["tag"] === "orchestration.subscribeThread")!;
    thread.push({ _tag: "Exit", requestId: request["id"], exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: { _tag: "ThreadNotFound", message: "gone" } }] } });
    const opens = () => thread.requests.filter((frame) => frame["tag"] === "orchestration.subscribeThread").length;
    await waitFor(async () => expect(opens()).toBe(2));
    await waitFor(async () => expect((await service.snapshot()).conversation?.spaceId).toBe("lisbon"));
    expect((await service.snapshot()).selectedSpaceId).toBe("lisbon");
    expect((await service.snapshot()).connection.state).toBe("connected");
    expect(engine.sockets).toHaveLength(1);
    await service.disconnect();
  });

  test("a connection lost while its pairing is saved isn't announced as connected", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const credentials = new MemoryCredentials();
    let drops = 1;
    credentials.save = async (value: string) => {
      credentials.value = value;
      if (drops-- > 0) engine.sockets.at(-1)?.drop();
    };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials,
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [10],
    });
    await expect(service.connect()).rejects.toMatchObject({ code: "disconnected" });
    expect((await service.snapshot()).connection.state).not.toBe("connected");
    // The reconnect that follows connects for real.
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    expect(engine.sockets.at(-1)?.closed).toBe(false);
    await service.disconnect();
  });

  test("a Space stream the engine keeps ending closes that Space, not the connection", async () => {
    const engine = new ScriptedEngine();
    const { service, events } = await connected(engine, [5, 5, 5]);
    await service.selectSpace("lisbon");
    engine.failThreads = true;
    engine.endThread("lisbon");
    await waitFor(async () => expect((await service.snapshot()).selectedSpaceId).toBeUndefined());
    await new Promise((done) => setTimeout(done, 50));
    expect(engine.sockets).toHaveLength(1);
    expect((await service.snapshot()).connection.state).toBe("connected");
    expect(events.filter((event) => event.type === "selection").at(-1)).toEqual({ type: "selection", spaceId: null });
    // Other Spaces still open, and a reconnect after a disconnect doesn't reopen Lisbon.
    engine.failThreads = false;
    await service.selectSpace("garden");
    await service.disconnect();
    await service.connect();
    expect((await service.snapshot()).selectedSpaceId).toBeUndefined();
    await service.disconnect();
  });

  test("a dropped connection still reopens the Space that was open", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [5]);
    await service.selectSpace("lisbon");
    engine.sockets.at(-1)!.drop();
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    expect((await service.snapshot()).selectedSpaceId).toBe("lisbon");
    await service.disconnect();
  });

  test("another Botto's replacement Main Space is adopted, and can't be archived here", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine);
    engine.manifest = `{"displayName":"Pip","mainThreadID":"main2"}`;
    engine.pushShell({ kind: "thread.updated", thread: engine.shell("main2", "Pip") });
    engine.pushShell({ kind: "thread.removed", threadId: "main", location: "active" });
    await waitFor(async () => expect((await service.snapshot()).bot?.mainSpaceId).toBe("main2"));
    const commands = engine.commands.length;
    await expect(service.setSpaceArchived("main2", true)).rejects.toMatchObject({ code: "invalid" });
    expect(engine.commands).toHaveLength(commands);
    await service.disconnect();
  });

  test("the archive guard reads bot.json fresh", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine);
    // bot.json changes with no list event to prompt a re-read.
    engine.manifest = `{"displayName":"Pip","mainThreadID":"garden"}`;
    await expect(service.setSpaceArchived("garden", true)).rejects.toMatchObject({ code: "invalid" });
    await service.disconnect();
  });

  test("pairing again drops the saved pairing first, even when the new one fails", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [10]);
    const credentials = (service as unknown as { options: { credentials: MemoryCredentials } }).options.credentials;
    expect(credentials.value).toBeDefined();
    let pairs = 0;
    (service as unknown as { options: { access: { pair: () => Promise<string> } } }).options.access.pair = async () => {
      pairs += 1;
      throw new Error("no pairing today");
    };
    await expect(service.connect({ pairAgain: true })).rejects.toBeDefined();
    expect(credentials.value).toBeUndefined();
    expect(pairs).toBe(1);
    await service.disconnect();
  });

  test("a spent startup pairing link falls back to a fresh t3 pair", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    engine.refusedCodes.add("expired");
    const pairs: string[] = [];
    const service = new EngineBottoService({
      access: {
        origin,
        startupPairing: () => `${origin}/pair#token=expired`,
        pair: async () => {
          pairs.push("t3 pair");
          return `${origin}/pair#token=fresh`;
        },
      },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [],
    });
    await service.connect();
    expect(engine.codes).toEqual(["expired", "fresh"]);
    expect(pairs).toEqual(["t3 pair"]);
    expect((await service.snapshot()).connection.state).toBe("connected");
    await service.disconnect();
  });

  test("a superseded connection's credential save never overwrites a newer pairing", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const credentials = new MemoryCredentials();
    let release: () => void = () => {};
    const firstSave = new Promise<void>((done) => (release = done));
    let saves = 0;
    credentials.save = async (value: string) => {
      saves += 1;
      if (saves === 1) await firstSave;
      credentials.value = value;
    };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials,
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [],
    });
    const first = service.connect().catch((error: unknown) => error);
    await waitFor(async () => expect(saves).toBe(1));
    // Not connected while its pairing is still being saved.
    expect((await service.snapshot()).connection.state).toBe("connecting");
    const second = service.connect({ pairAgain: true });
    setTimeout(release, 20);
    await second;
    await first;
    expect(engine.tokens).toEqual(["token-1", "token-2"]);
    expect(JSON.parse(credentials.value ?? "{}").accessToken).toBe("token-2");
    await service.disconnect();
  });

  test("a failed switch tells windows nothing is open, and a reconnect doesn't retry it", async () => {
    const engine = new ScriptedEngine();
    const { service, events } = await connected(engine, [5]);
    await service.selectSpace("lisbon");
    engine.failingThreads.add("garden");
    const before = events.length;
    await expect(service.selectSpace("garden")).rejects.toMatchObject({ code: "failed" });
    expect(events.slice(before)).toContainEqual({ type: "selection", spaceId: null });
    expect((await service.snapshot()).selectedSpaceId).toBeUndefined();
    // Garden works again, but a reconnect doesn't reopen the Space that failed.
    engine.failingThreads.clear();
    const sockets = engine.sockets.length;
    engine.sockets.at(-1)!.drop();
    await waitFor(async () => expect(engine.sockets.length > sockets && (await service.snapshot()).connection.state === "connected").toBe(true));
    expect((await service.snapshot()).selectedSpaceId).toBeUndefined();
    await service.disconnect();
  });

  test("callers waiting on a failed connection all join the one retry", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    let fail = true;
    const http = engine.http();
    const environment = http.environment.bind(http);
    http.environment = async (origin) => {
      if (fail) {
        fail = false;
        throw new WireError({ kind: "transport", sent: false });
      }
      return environment(origin);
    };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http,
      openSocket: engine.open,
      reconnectDelaysMs: [],
    });
    const first = service.connect().catch((error: unknown) => error);
    const waiters = [service.connect(), service.connect()];
    await expect(Promise.all(waiters)).resolves.toEqual([undefined, undefined]);
    await first;
    expect((await service.snapshot()).connection.state).toBe("connected");
    await service.disconnect();
  });

  test("callers waiting on a connection that keeps failing share one retry", async () => {
    const engine = new ScriptedEngine();
    const http = engine.http();
    let attempts = 0;
    http.environment = async () => {
      attempts += 1;
      throw new WireError({ kind: "transport", sent: false });
    };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http,
      openSocket: engine.open,
      reconnectDelaysMs: [],
    });
    const first = service.connect().catch((error: unknown) => error);
    const waiters = [1, 2, 3].map(() => service.connect().catch((error: unknown) => error));
    await Promise.all([first, ...waiters]);
    expect(attempts).toBe(2);
  });

  test("a connection dropped while it reopens the open Space still reopens it next time", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [5, 5]);
    await service.selectSpace("lisbon");
    const first = engine.sockets.at(-1)!;
    engine.onRequest = (tag, socket) => {
      if (tag === "orchestration.subscribeThread" && socket !== first && engine.sockets.length === 2) socket.drop();
    };
    first.drop();
    await waitFor(async () => expect(engine.sockets.length).toBeGreaterThanOrEqual(3));
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    expect((await service.snapshot()).selectedSpaceId).toBe("lisbon");
    await service.disconnect();
  });

  test("a connection dropped before it reopens the open Space still reopens it next time", async () => {
    const engine = new ScriptedEngine();
    const { service } = await connected(engine, [5, 5]);
    await service.selectSpace("lisbon");
    const first = engine.sockets.at(-1)!;
    engine.onRequest = (tag, socket) => {
      if (tag === "orchestration.getArchivedShellSnapshot" && socket !== first && engine.sockets.length === 2) socket.drop();
    };
    first.drop();
    await waitFor(async () => expect(engine.sockets.length).toBeGreaterThanOrEqual(3));
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    expect((await service.snapshot()).selectedSpaceId).toBe("lisbon");
    await service.disconnect();
  });

  test("a connection whose project goes away while it starts doesn't save its pairing", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const credentials = new MemoryCredentials();
    engine.onRequest = (tag) => {
      if (tag === "projects.readFile") engine.pushShell({ kind: "project.removed", projectId });
    };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials,
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [],
    });
    await expect(service.connect()).rejects.toBeDefined();
    expect(credentials.value).toBeUndefined();
  });

  test("a saved workspace that changed stops reconnecting", async () => {
    const engine = new ScriptedEngine();
    const credentials = new MemoryCredentials();
    const { service } = await connected(engine, [5, 5], credentials);
    await service.disconnect();
    engine.projectRoot = "/tmp/elsewhere";
    const sockets = engine.sockets.length;
    await expect(service.connect()).rejects.toMatchObject({ code: "failed" });
    await new Promise((done) => setTimeout(done, 40));
    expect(engine.sockets.length - sockets).toBeLessThanOrEqual(1);
    expect((await service.snapshot()).connection).toMatchObject({ state: "disconnected", reason: expect.stringContaining("Pair again") });
  });

  test("a Space stream that ends while reconnecting is retired, and the connection still opens", async () => {
    const engine = new ScriptedEngine();
    const { service, events } = await connected(engine, [5, 5]);
    await service.selectSpace("lisbon");
    engine.failThreadsAtOnce = true;
    engine.sockets.at(-1)!.drop();
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    expect((await service.snapshot()).selectedSpaceId).toBeUndefined();
    expect(events.filter((event) => event.type === "selection").at(-1)).toEqual({ type: "selection", spaceId: null });
    await expect(service.send({ spaceId: "lisbon", selection: "none", text: "hi", attachments: [] })).rejects.toBeDefined();
    await service.disconnect();
  });

  test("a transient archive read failure on reconnect still reopens the archived Space", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    engine.archivedShells = [engine.shell("lisbon", "Lisbon trip", { archivedAt: "2026-11-25T12:00:00Z" })];
    const { service } = await connected(engine, [5]);
    await service.selectSpace("lisbon");
    engine.failNextArchiveRead = true;
    engine.sockets.at(-1)!.drop();
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
    const snapshot = await service.snapshot();
    expect(engine.sockets).toHaveLength(2);
    expect(snapshot.spaces.find((space) => space.id === "lisbon")?.isArchived).toBe(true);
    expect(snapshot.conversation?.spaceId).toBe("lisbon");
    await service.disconnect();
  });

  test("refreshing the archive retires an open Space the archive no longer lists", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("taxes", "Tax documents")];
    engine.archivedShells = [engine.shell("lisbon", "Lisbon trip", { archivedAt: "2026-11-25T12:00:00Z" })];
    const { service } = await connected(engine);
    try {
      const open = await service.selectSpace("lisbon");
      engine.archivedShells = [engine.shell("taxes", "Tax documents", { archivedAt: "2026-11-26T12:00:00Z" })];
      // Archiving another Space refreshes the directory before Lisbon's removal event arrives.
      await service.setSpaceArchived("taxes", true);
      const snapshot = await service.snapshot();
      expect(snapshot.spaces.map((space) => space.id)).not.toContain("lisbon");
      expect(snapshot.conversation).toBeUndefined();
      await expect(service.send({ spaceId: "lisbon", selection: open!.selection, text: "hello", attachments: [] })).rejects.toBeDefined();
    } finally {
      await service.disconnect();
    }
  });

  describe("while a reconnect saves its pairing", () => {
    // Reconnects with Lisbon open, and holds the pairing save so `act` lands before the service is ready.
    async function reconnecting(act: (engine: ScriptedEngine) => void, location: "active" | "archive" = "active") {
      const engine = new ScriptedEngine();
      if (location === "archive") {
        engine.shells = [engine.shell("main", "Pip")];
        engine.archivedShells = [engine.shell("lisbon", "Lisbon trip", { archivedAt: "2026-11-25T12:00:00Z" })];
      }
      const credentials = new MemoryCredentials();
      const { service, events } = await connected(engine, [5, 5], credentials);
      await service.selectSpace("lisbon");
      let release: () => void = () => {};
      const held = new Promise<void>((done) => (release = done));
      let saving = false;
      credentials.save = async (value: string) => {
        saving = true;
        await held;
        credentials.value = value;
      };
      const sockets = engine.sockets.length;
      engine.sockets.at(-1)!.drop();
      await waitFor(async () => expect(saving && engine.sockets.length > sockets).toBe(true));
      act(engine);
      await new Promise((done) => setTimeout(done, 10));
      release();
      await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
      return { service, events, engine };
    }

    test("a Space removed from the list isn't published as open", async () => {
      const { service, events } = await reconnecting((engine) => engine.pushShell({ kind: "thread.removed", threadId: "lisbon", location: "active" }));
      const snapshot = await service.snapshot();
      expect(snapshot.spaces.map((space) => space.id)).not.toContain("lisbon");
      expect(snapshot.selectedSpaceId).toBeUndefined();
      expect(events.filter((event) => event.type === "selection").at(-1)).toEqual({ type: "selection", spaceId: null });
      await service.disconnect();
    });

    test("an archived Space removed from the directory isn't published as open", async () => {
      const { service, events } = await reconnecting((engine) => {
        engine.archivedShells = [];
        engine.pushShell({ kind: "thread.removed", threadId: "lisbon", location: "archive" });
      }, "archive");
      const snapshot = await service.snapshot();
      expect(snapshot.spaces.map((space) => space.id)).not.toContain("lisbon");
      expect(snapshot.selectedSpaceId).toBeUndefined();
      expect(events.filter((event) => event.type === "selection").at(-1)).toEqual({ type: "selection", spaceId: null });
      await service.disconnect();
    });

    test("a dropped connection during the pairing save is never published as connected", async () => {
      const { service, events, engine } = await reconnecting((engine) => engine.sockets.at(-1)!.drop());
      expect(engine.sockets).toHaveLength(3);
      expect(events.filter((event) => event.type === "connection").map((event) => event.connection.state)).toEqual([
        "connecting", "connected", "disconnected", "connecting", "disconnected", "connecting", "connected",
      ]);
      expect((await service.snapshot()).selectedSpaceId).toBe("lisbon");
      await service.disconnect();
    });

    test("a Space stream that ends retires that Space and keeps the connection", async () => {
      const { service } = await reconnecting((engine) => engine.endThread("lisbon"));
      await new Promise((done) => setTimeout(done, 30));
      const snapshot = await service.snapshot();
      expect(snapshot.connection.state).toBe("connected");
      expect(snapshot.selectedSpaceId).toBeUndefined();
      await service.disconnect();
    });

    test.each(["shell", "Space"])("a pre-ready shell and Space failure still reopen the Space on retry (%s first)", async (first) => {
      const { service, engine } = await reconnecting((engine) => {
        const endShell = () => engine.pushShell({ kind: "snapshot-required" });
        const endSpace = () => engine.endThread("lisbon");
        for (const end of first === "shell" ? [endShell, endSpace] : [endSpace, endShell]) end();
      });
      expect(engine.sockets).toHaveLength(3);
      expect((await service.snapshot()).conversation?.spaceId).toBe("lisbon");
      await service.disconnect();
    });
  });

  test("a re-pair cancelled while it waits for the credential store leaves the pairing saved", async () => {
    const engine = new ScriptedEngine();
    const credentials = new MemoryCredentials();
    const { service } = await connected(engine, [], credentials);
    const pairing = credentials.value;
    await service.disconnect();
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    const load = credentials.load.bind(credentials);
    credentials.load = async () => {
      await held;
      return load();
    };
    const first = service.connect().catch((error: unknown) => error);
    const second = service.connect({ pairAgain: true }).catch((error: unknown) => error);
    await service.disconnect();
    release();
    await Promise.all([first, second]);
    expect(credentials.value).toBe(pairing);
  });

  test("a Main Space replacement ID the engine already reserved is looked up, not just retried", async () => {
    const engine = new ScriptedEngine();
    engine.manifest = `{"displayName":"Pip","mainThreadID":"gone"}`;
    engine.shells = [engine.shell("other", "Other")];
    engine.missingThreads.add("gone");
    const replacement = stableID(`botto-main:${projectId}:replacement:gone`);
    engine.answers.push({ fail: { _tag: "OrchestrationV2DispatchCommandError", message: `Thread ${replacement} already exists. Use a new thread id.` } });
    const { service } = await connected(engine);
    expect(engine.metadataRequests).toContainEqual([replacement]);
    expect((await service.snapshot()).connection.state).toBe("connected");
    // Someone deleted the unsaved replacement, so T3 keeps its ID reserved. Connecting
    // stayed quiet about the Main Space; a bare open says how to recover (ADR 0014).
    engine.missingThreads.add(replacement);
    engine.answers.push({ fail: { _tag: "OrchestrationV2DispatchCommandError", message: `Thread ${replacement} already exists. Use a new thread id.` } });
    await expect(service.selectSpace(null)).rejects.toMatchObject({ code: "failed", message: expect.stringMatching(/reserved the Main Space.s replacement ID/u) });
    expect((await service.snapshot()).connection.state).toBe("connected");
    await service.disconnect();
  });

  test("sends carry their staged uploads, a title seed for an untitled Space, and the turn's model", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip"), engine.shell("fresh", "New thread")];
    const { service } = await connected(engine);
    const { selection } = (await service.selectSpace("fresh"))!;
    const attachment = await service.uploadAttachment({ spaceId: "fresh", name: "notes.txt", mimeType: "text/plain", data: new Uint8Array([1, 2]) });
    await service.send({
      spaceId: "fresh",
      selection,
      text: "  Plan the\nKyoto trip ",
      attachments: [attachment],
      model: { id: "m", providerInstanceId: "codex", providerName: "Codex", modelId: "gpt", label: "GPT" },
    });
    expect(engine.commands.at(-1)).toMatchObject({
      type: "message.dispatch",
      threadId: "fresh",
      text: "Plan the\nKyoto trip",
      titleSeed: "Plan the Kyoto trip",
      dispatchMode: { type: "start_immediately" },
      attachments: [{ type: "file", id: "upload-1", name: "notes.txt", mimeType: "text/plain", sizeBytes: 2 }],
      modelSelection: { instanceId: "codex", model: "gpt" },
    });
    // A sent upload is spent.
    await expect(service.send({ spaceId: "fresh", selection, text: "again", attachments: [attachment] })).rejects.toMatchObject({ code: "invalid" });
  });

  test("an upload uses the captured opening and a cancelled POST never stages its attachment", async () => {
    const { engine, service } = await connected();
    const spaceId = "lisbon";
    const first = (await service.selectSpace(spaceId))!.selection;
    await service.selectSpace("garden");
    const { selection } = (await service.selectSpace(spaceId))!;
    const input = { spaceId, name: "notes.txt", mimeType: "text/plain", data: new Uint8Array([1]) };
    const socket = engine.sockets.at(-1)!;
    const before = socket.requests.filter((request) => request["tag"] === "attachments.createUploadUrl").length;
    await expect(service.uploadAttachment(input, { origin: { selection: first } })).rejects.toMatchObject({ code: "invalid" });
    expect(socket.requests.filter((request) => request["tag"] === "attachments.createUploadUrl")).toHaveLength(before);

    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const controller = new AbortController();
    engine.holdUpload = { started: started.resolve, release: release.promise };
    const upload = service.uploadAttachment(input, { origin: { selection }, signal: controller.signal });
    await started.promise;
    controller.abort();
    release.resolve();
    await expect(upload).rejects.toThrow("Attachment cancelled.");
    const cancelled = { name: input.name, path: "t3-attachment:upload-1", mimeType: input.mimeType };
    await expect(service.send({ spaceId, selection, text: "", attachments: [cancelled] })).rejects.toMatchObject({ code: "invalid" });

    const attachment = await service.uploadAttachment(input, { origin: { selection } });
    await service.send({ spaceId, selection, text: "", attachments: [attachment] });
    expect(engine.commands.at(-1)).toMatchObject({ type: "message.dispatch", attachments: [{ name: "notes.txt" }] });
  });

  test("the Main Space can't be archived, and limits are checked before anything is sent", async () => {
    const { engine, service } = await connected();
    const before = engine.commands.length;
    await expect(service.setSpaceArchived("main", true)).rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace("lisbon");
    await expect(
      service.uploadAttachment({ spaceId: "lisbon", name: "big.png", mimeType: "image/png", data: new Uint8Array(10 * 1024 * 1024 + 1) }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(service.renameSpace("lisbon", "   ")).rejects.toMatchObject({ code: "invalid" });
    await expect(service.renameSpace("gone", "Name")).rejects.toMatchObject({ code: "notFound" });
    expect(engine.commands.slice(before).map((command) => command["type"])).toEqual(["thread.visit"]);
  });

  test("a new Space is dated from the start, before the engine's own shell arrives (W9-F1)", async () => {
    const { service } = await connected();
    const created = await service.createSpace({ title: "Kyoto" });
    expect(created.createdAt).toBeDefined();
    expect(created.createdAt).toBe(created.updatedAt);
    const listed = (await service.snapshot()).spaces.find((space) => space.id === created.id);
    expect(listed?.createdAt).toBe(created.createdAt);
  });

  test("says whether a phone is paired from T3's client sessions, and lets the stream go (W13-F3)", async () => {
    const { engine, service } = await connected();
    const later = new Date(Date.now() + 60_000).toISOString();
    const session = (sessionId: string, label: string) => ({ sessionId, subject: "one-time-token", client: { label }, expiresAt: later });
    const read = async (sessions: unknown[]) => {
      const before = engine.sockets.at(-1)!.requests.filter((request) => request["tag"] === "subscribeAuthAccess").length;
      const answer = service.hasPairedPhone();
      await waitFor(async () =>
        expect(engine.sockets.at(-1)!.requests.filter((request) => request["tag"] === "subscribeAuthAccess").length).toBe(before + 1),
      );
      const { socket, id } = engine.request("subscribeAuthAccess");
      socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 1, type: "snapshot", payload: { pairingLinks: [], clientSessions: sessions } }] });
      const paired = await answer;
      expect(socket.interrupts).toContain(id);
      return paired;
    };
    expect(await read([session("desktop", "t3 pair")])).toBe(false);
    expect(await read([session("desktop", "t3 pair"), session("phone", phonePairingLabel)])).toBe(true);
    await service.disconnect();
    await expect(service.hasPairedPhone()).rejects.toMatchObject({ code: "disconnected" });
  });

  test("a paired-phone read that gets no snapshot gives up and lets the stream go", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      subscribeTimeoutMs: 50,
    });
    await service.connect();
    // Still connected: the read failed, not the connection, so Home can still offer pairing.
    await expect(service.hasPairedPhone()).rejects.toMatchObject({ code: "failed" });
    expect((await service.snapshot()).connection.state).toBe("connected");
    const { socket, id } = engine.request("subscribeAuthAccess");
    expect(socket.interrupts).toContain(id);
  });

  test("a new bot gets its manifest and a Main Space named after it", async () => {
    const engine = new ScriptedEngine();
    engine.manifest = undefined;
    engine.shells = [engine.shell("other", "Other")];
    const { service } = await connected(engine);
    const create = engine.commands.find((command) => command["type"] === "thread.create");
    expect(create).toMatchObject({ title: "Botto", titleRenamed: true, projectId, modelSelection: { instanceId: "claudeAgent", model: "opus" } });
    expect(JSON.parse(engine.manifest ?? "{}")).toMatchObject({ displayName: "Botto", mainThreadID: create?.["threadId"] });
    expect((await service.snapshot()).bot?.mainSpaceId).toBe(create?.["threadId"]);
  });

  test("answers approvals with a decision and questions with their answers", async () => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", {
      runs: [{ id: "run", status: "waiting", ordinal: 1 }],
      runtimeRequests: [
        { id: "approval", kind: "command", status: "pending" },
        { id: "question", kind: "user_input", status: "pending" },
      ],
      turnItems: [
        { id: "a", type: "approval_request", requestId: "approval", options: [{ decision: "acceptForSession", label: "Always" }] },
        { id: "q", type: "user_input_request", requestId: "question", questions: [{ id: "day", options: [{ label: "Friday", value: "fri" }] }] },
      ],
    });
    const { service } = await connected(engine);
    const opened = await service.selectSpace("lisbon");
    expect(opened?.pendingRequests.map((request) => request.kind)).toEqual(["approval", "question"]);
    expect(opened?.isWorking).toBe(true);
    const selection = opened!.selection;
    await expect(
      service.respondToRequest({ spaceId: "lisbon", selection, requestId: "approval", response: { kind: "choice", choiceId: "accept" } }),
    ).rejects.toMatchObject({ code: "invalid" });
    await service.respondToRequest({ spaceId: "lisbon", selection, requestId: "approval", response: { kind: "choice", choiceId: "acceptForSession" } });
    await service.respondToRequest({ spaceId: "lisbon", selection, requestId: "question", response: { kind: "text", text: "Friday" } });
    await expect(
      service.respondToRequest({ spaceId: "lisbon", selection, requestId: "gone", response: { kind: "text", text: "x" } }),
    ).rejects.toMatchObject({ code: "notFound" });
    expect(engine.commands.filter((command) => command["type"] === "runtime-request.respond")).toMatchObject([
      { threadId: "lisbon", requestId: "approval", decision: "acceptForSession" },
      { threadId: "lisbon", requestId: "question", answers: { day: "fri" } },
    ]);
    await service.stop("lisbon", selection);
    expect(engine.commands.at(-1)).toMatchObject({ type: "run.interrupt", threadId: "lisbon", runId: "run" });
  });

  test("answers a Codex group in one engine command after checking every question's revision", async () => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", {
      runs: [{ id: "run", status: "waiting", ordinal: 1 }],
      runtimeRequests: [{ id: "group", kind: "user_input", status: "pending" }],
      turnItems: [{
        id: "q", type: "user_input_request", requestId: "group",
        questions: [
          { id: "color", question: "Which color?", options: [{ label: "Green", value: "green" }] },
          { id: "shape", question: "Which shape?", options: [{ label: "Square", value: "square" }] },
        ],
      }],
    });
    const { service } = await connected(engine);
    const opened = (await service.selectSpace("lisbon"))!;
    const request = opened.pendingRequests[0]!;
    const target = { spaceId: "lisbon", selection: opened.selection, requestId: request.id };
    const reply = { kind: "answers", answers: { color: ["green"], shape: ["square"] } } as const;
    const oldRevision = { ...request, questions: request.questions!.map((question) => ({ ...question, prompt: "An old prompt" })) };
    const responses = () => engine.commands.filter((command) => command["type"] === "runtime-request.respond");

    await expect(service.respondToRequest({ ...target, revision: oldRevision, response: reply })).rejects.toMatchObject({ code: "conflict" });
    await expect(service.respondToRequest({
      ...target, revision: request, response: { kind: "answers", answers: { color: ["green"] } },
    })).rejects.toMatchObject({ code: "invalid" });
    expect(responses()).toEqual([]);
    await service.respondToRequest({ ...target, revision: request, response: reply });
    expect(responses()).toMatchObject([{ threadId: "lisbon", requestId: "group", answers: { color: "green", shape: "square" } }]);
  });

  test("sends Claude a custom answer to AskUserQuestion with offered options", async () => {
    const engine = new ScriptedEngine();
    const question = "Which sample color?";
    engine.projections.set("lisbon", {
      runs: [{ id: "run", status: "waiting", ordinal: 1 }],
      runtimeRequests: [{
        id: "claude-question", kind: "user_input", status: "pending",
        nativeRequestRef: { driver: "claudeAgent", nativeId: "native-question", strength: "strong" },
        responseCapability: { type: "live", providerSessionId: "claude-session" },
      }],
      turnItems: [{
        id: "q", type: "user_input_request", requestId: "claude-question",
        questions: [{ id: question, question, options: [{ label: "Blue" }, { label: "Green" }], multiSelect: false }],
      }],
    });
    const { service } = await connected(engine);
    const opened = (await service.selectSpace("lisbon"))!;
    const request = opened.pendingRequests[0]!;
    expect(request).toMatchObject({ allowsTextAnswer: true, choices: [{ label: "Blue" }, { label: "Green" }] });
    await service.respondToRequest({
      spaceId: "lisbon", selection: opened.selection, requestId: request.id, revision: request,
      response: { kind: "text", text: "Violet" },
    });
    expect(engine.commands.at(-1)).toMatchObject({
      type: "runtime-request.respond", requestId: request.id, answers: { [question]: "Violet" },
    });
  });

  test("refuses an answer to a request that changed since the person read it, and sends nothing", async () => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", {
      runs: [{ id: "run", status: "waiting", ordinal: 1 }],
      runtimeRequests: [{ id: "approval", kind: "command", status: "pending" }],
      turnItems: [{ id: "a", type: "approval_request", requestId: "approval", options: [{ decision: "acceptForSession", label: "Always" }] }],
    });
    const { service } = await connected(engine);
    const opened = await service.selectSpace("lisbon");
    const read = opened!.pendingRequests[0]!;
    const response = { kind: "choice", choiceId: "acceptForSession" } as const;
    const before = engine.commands.length;
    // The window read different words than the host now holds, as when an update is still on its way.
    await expect(
      service.respondToRequest({ spaceId: "lisbon", selection: opened!.selection, requestId: "approval", response, revision: { ...read, detail: `${read.detail} (older)` } }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(engine.commands.length).toBe(before);
    await service.respondToRequest({ spaceId: "lisbon", selection: opened!.selection, requestId: "approval", response, revision: read });
    expect(engine.commands.filter((command) => command["type"] === "runtime-request.respond")).toMatchObject([
      { requestId: "approval", decision: "acceptForSession" },
    ]);
  });

  test("refuses to answer a request whose ID shows twice (ADR 0015)", async () => {
    const engine = new ScriptedEngine();
    engine.projections.set("lisbon", {
      runs: [{ id: "run", status: "waiting", ordinal: 1 }],
      runtimeRequests: [
        { id: "twice", kind: "command", status: "pending" },
        { id: "twice", kind: "command", status: "pending" },
      ],
      turnItems: [{ id: "a", type: "approval_request", requestId: "twice", options: [{ decision: "accept", label: "Allow" }] }],
    });
    const { service } = await connected(engine);
    const opened = await service.selectSpace("lisbon");
    expect(opened?.pendingRequests.map((request) => request.id)).toEqual(["twice", "twice"]);
    const before = engine.commands.length;
    await expect(
      service.respondToRequest({
        spaceId: "lisbon",
        selection: opened!.selection,
        requestId: "twice",
        response: { kind: "choice", choiceId: "accept" },
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(engine.commands.slice(before)).toEqual([]);
  });

  test("follows the engine host: connects when it runs, and stops trying while it is down", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const host = new ScriptedHost();
    const events: BottoEvent[] = [];
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      engine: host,
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
      reconnectDelaysMs: [10, 10, 10],
    });
    service.subscribe((event) => events.push(event));
    expect((await service.snapshot()).engine).toEqual(host.engine);
    await expect(service.connect()).rejects.toMatchObject({ code: "disconnected" });
    expect(engine.sockets).toHaveLength(0);

    host.set({ state: "running", executableOverride: "", routes: {} });
    expect(events.at(0)).toEqual({ type: "engine", engine: host.engine });
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));

    // A stop: the socket drops and the engine says so. Nothing reconnects until it runs again.
    engine.sockets.at(-1)!.drop();
    host.set({ state: "stopped", executableOverride: "", routes: {} });
    const sockets = engine.sockets.length;
    await new Promise((done) => setTimeout(done, 60));
    expect(engine.sockets).toHaveLength(sockets);
    const stopped = await service.snapshot();
    expect(stopped.connection).toEqual({ state: "disconnected", reason: "Botto's engine stopped." });
    expect(stopped.spaces.map((space) => space.id)).toEqual(["main"]);

    host.set({ state: "starting", executableOverride: "", routes: {} });
    host.set({ state: "running", executableOverride: "", routes: {} });
    await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));

    await service.restartEngine();
    expect(host.calls).toEqual(["restartEngine"]);
    await service.disconnect();
    // Routes and settings arrive as `running` too; they don't undo a disconnect.
    const after = engine.sockets.length;
    host.set({ state: "running", executableOverride: "", routes: { lan: "http://192.168.1.2:3774" } });
    await new Promise((done) => setTimeout(done, 30));
    expect(engine.sockets).toHaveLength(after);
    expect((await service.snapshot()).connection.state).toBe("disconnected");
  });

  test("says when a phone used a link it minted, from T3's access stream", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const host = new ScriptedHost();
    host.engine = { state: "running", executableOverride: "", routes: {} };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      engine: host,
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
    });
    const events: BottoEvent[] = [];
    service.subscribe((event) => events.push(event));
    await service.connect();
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    host.pairing = {
      routes: [{ kind: "lan", origin: "http://192.168.1.20:3774" }, { kind: "tailscale", problem: "missing" }, { kind: "tunnel", problem: "missing" }],
      tunnel: "",
      link: { id: "link-1", url: "http://192.168.1.20:3774/pair#token=ABCDEFGHJKLM", code: "ABCDEFGHJKLM", expiresAt },
    };
    await expect(service.pairPhone()).resolves.toEqual(host.pairing);
    const { socket, id } = engine.request("subscribeAuthAccess");
    const session = (sessionId: string, label: string) => ({
      sessionId,
      subject: "one-time-token",
      client: { label, deviceType: "mobile" },
      issuedAt: new Date().toISOString(),
    });
    socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 1, type: "snapshot", payload: { pairingLinks: [], clientSessions: [session("desktop", "t3 pair")] } }] });
    socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 2, type: "clientUpserted", payload: session("desktop", "t3 pair") }] });
    await new Promise((done) => setTimeout(done, 20));
    expect(events.some((event) => event.type === "phonePaired")).toBe(false);
    socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 3, type: "clientUpserted", payload: session("phone", phonePairingLabel) }] });
    await waitFor(async () => expect(events.filter((event) => event.type === "phonePaired")).toEqual([{ type: "phonePaired", linkId: "link-1" }]));
    // A pairing that mints nothing keeps the one stream, then lets it go since no link is waiting;
    // the next link follows it again.
    host.pairing = { routes: [], tunnel: "" };
    await service.pairPhone();
    const subscriptions = () => engine.sockets.at(-1)!.requests.filter((request) => request["tag"] === "subscribeAuthAccess");
    expect(subscriptions()).toHaveLength(1);
    await new Promise((done) => setTimeout(done, 20));
    host.pairing = { routes: [], tunnel: "", link: { id: "link-2", url: "", code: "", expiresAt } };
    await service.pairPhone();
    expect(subscriptions()).toHaveLength(2);
    await service.disconnect();
  });

  test("keeps following the access stream while a later pairing is still being made", async () => {
    const engine = new ScriptedEngine();
    engine.shells = [engine.shell("main", "Pip")];
    const host = new ScriptedHost();
    host.engine = { state: "running", executableOverride: "", routes: {} };
    const service = new EngineBottoService({
      access: { origin, pair: async () => `${origin}/pair#token=code` },
      engine: host,
      credentials: new MemoryCredentials(),
      workspaceRoot: workspace,
      http: engine.http(),
      openSocket: engine.open,
    });
    const events: BottoEvent[] = [];
    service.subscribe((event) => events.push(event));
    await service.connect();
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    let release!: () => void;
    const answers: (() => Promise<PhonePairing>)[] = [
      async () => ({ routes: [], tunnel: "" }),
      () => new Promise((done) => (release = () => done({ routes: [], tunnel: "", link: { id: "link-b", url: "", code: "", expiresAt } }))),
    ];
    host.pairPhone = async () => answers.shift()!();
    const first = service.pairPhone();
    const second = service.pairPhone();
    await first;
    // The first pairing minted nothing; the stream stays for the second.
    await new Promise((done) => setTimeout(done, 20));
    const { socket, id } = engine.request("subscribeAuthAccess");
    socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 1, type: "snapshot", payload: { pairingLinks: [], clientSessions: [] } }] });
    release();
    await second;
    const phone = { sessionId: "phone", subject: "one-time-token", client: { label: phonePairingLabel }, issuedAt: new Date(Date.now() + 10).toISOString() };
    socket.push({ _tag: "Chunk", requestId: id, values: [{ version: 1, revision: 2, type: "clientUpserted", payload: phone }] });
    await waitFor(async () => expect(events.filter((event) => event.type === "phonePaired")).toEqual([{ type: "phonePaired", linkId: "link-b" }]));
    await service.disconnect();
  });

  test("without an engine host, the engine is taken as running and can't be controlled", async () => {
    const { service } = await connected();
    expect((await service.snapshot()).engine.state).toBe("running");
    await expect(service.startEngine()).rejects.toMatchObject({ code: "unavailable" });
    await expect(service.pairPhone()).rejects.toMatchObject({ code: "unavailable" });
  });

  test("look edits preserve newer manifest fields and publish a revision for every save", async () => {
    const engine = new ScriptedEngine();
    const original = rollLook();
    engine.manifest = JSON.stringify({
      displayName: "Pip", mainThreadID: "main", look: { ...original, future: [true] }, avatar: { expression: "happy" },
    });
    const { service, events } = await connected(engine);
    const look = chooseLook(original, { shape: "cat" });
    await expect(service.setLook({ ...look, origin: "migrated" })).rejects.toMatchObject({ code: "invalid" });
    for (const lookRevision of [1, 2]) {
      expect(await service.setLook(look)).toMatchObject({ look, lookRevision });
      expect(events).toContainEqual(expect.objectContaining({ type: "bot", bot: expect.objectContaining({ look, lookRevision }) }));
    }
    expect(JSON.parse(engine.manifest!)).toMatchObject({
      look: { ...look, future: [true] }, avatar: { ...mirrorV1(look, look.definition!), expression: "happy" },
    });
    await service.disconnect();
  });
});

async function waitFor(check: () => Promise<void>, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((done) => setTimeout(done, 10));
    }
  }
}
