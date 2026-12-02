// The TypeScript twin of scripts/check-t3-live.py: Botto's engine service
// against a disposable pinned T3 engine, run by W2's supervisor and wired to
// it as the app wires them (src/main/serviceHost.ts). Run with `npm run check:live`.
//
// No provider is installed, so no model turn runs. The engine's default model
// is set to one it can't start, which lets Spaces exist and a send be accepted:
// the run then fails, as a turn would without a working provider.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { type BottoEvent, BottoServiceError, phonePairingLabel } from "@botto/core/contract";
import { readSavedPairing, watchPairedPhone } from "@botto/core/pairing";
import { EngineBottoService as PhoneService, Http, pairingCode, phoneClient } from "@botto/core/t3";
import { fetchWithTimeout, nodePlatform } from "../../src/core/network.ts";
import { EngineBottoService } from "../../src/core/engineService.ts";
import { supervisedAccess, supervisedEngine } from "../../src/main/engine/service.ts";
import { type DisposableEngine, enginePin, MemoryCredentials, startDisposableEngine } from "./disposableEngine.ts";

const live = process.env["BOTTO_LIVE_T3"] === "1";
const log = (line: string) => console.log(`[live] ${line}`);

describe.runIf(live)("Botto's engine service against a disposable pinned T3", { timeout: 120_000 }, () => {
  let engine: DisposableEngine;
  const credentials = new MemoryCredentials();
  let service: EngineBottoService;
  const events: BottoEvent[] = [];

  beforeAll(async () => {
    engine = await startDisposableEngine();
    const pin = enginePin();
    log(`T3 ${pin.ref} (${pin.commit.slice(0, 12)}) at ${engine.origin}, data in a temporary folder`);
  }, 60_000);

  afterAll(async () => {
    await service?.disconnect();
    await engine?.stop();
    log("Stopped T3 and removed its temporary data.");
  });

  const makeService = () =>
    new EngineBottoService({
      access: supervisedAccess(engine.supervisor),
      engine: supervisedEngine(engine.supervisor),
      credentials,
      workspaceRoot: engine.workspaceRoot,
      clientLabel: "Botto Desktop live check",
    });

  test("pairs locally, connects and opens the bot's project without a model", async () => {
    service = makeService();
    service.subscribe((event) => events.push(event));
    await service.connect();
    const snapshot = await service.snapshot();
    expect(snapshot.connection.state).toBe("connected");
    expect(snapshot.bot?.name).toBe("Botto");
    // Without a model the host can't hold a Main Space yet, and still connects.
    expect(snapshot.spaces).toEqual([]);
    expect(await service.listModels()).toEqual([]);
    await expect(service.createSpace({ title: "No model" })).rejects.toMatchObject({ code: "unavailable" });
    const saved = readSavedPairing(credentials.value);
    expect(saved?.projectID).toBe(snapshot.bot?.id);
    expect(saved?.workspaceRoot).toBe(engine.workspaceRoot);
    expect(snapshot.engine.state).toBe("running");
    log(`paired with the engine's startup link and connected: project ${snapshot.bot?.id}, no models, no Spaces`);
  });

  test("bootstraps the brain and persists expected-text saves on the engine", async () => {
    const brain = await service.loadBrain();
    expect(brain).toEqual({
      workspaceRoot: engine.workspaceRoot,
      soulMarkdown: "# Soul\n\nBe a thoughtful, clear collaborator.\n",
      memoryMarkdown: "# Memory\n\nKeep durable decisions and useful context here.\n",
      skills: [],
    });
    const read = (name: string) => readFile(join(engine.workspaceRoot, name), "utf8");
    const agents = await read("AGENTS.md");
    expect(agents).toContain("You are Botto, one person's companion.");
    expect(await read("CLAUDE.md")).toBe(agents);
    log("fresh workspace bootstrapped bot.json, SOUL.md, MEMORY.md, AGENTS.md and CLAUDE.md");

    const soulMarkdown = "# Soul\n\nBe curious and clear.\n";
    const memoryMarkdown = "# Memory\n\nKeep the garden notes.\n";
    await service.saveSoul(soulMarkdown, { expected: brain.soulMarkdown });
    await service.saveMemory(memoryMarkdown, { expected: brain.memoryMarkdown });
    expect(await service.loadBrain()).toMatchObject({ soulMarkdown, memoryMarkdown });
    expect(await read("SOUL.md")).toBe(soulMarkdown);
    expect(await read("MEMORY.md")).toBe(memoryMarkdown);
    log("saved both brain files with expected text and read back the saved bytes through the service and on disk");
  });

  test("reconnects with the saved pairing, and re-pairs when the engine refuses it", async () => {
    await service.disconnect();
    await service.connect();
    expect((await service.snapshot()).connection.state).toBe("connected");
    await service.disconnect();
    credentials.value = JSON.stringify({ ...readSavedPairing(credentials.value), accessToken: "refused-token" });
    await service.connect();
    expect((await service.snapshot()).connection.state).toBe("connected");
    expect(readSavedPairing(credentials.value)?.accessToken).not.toBe("refused-token");
    log("reconnected with the saved pairing; a refused one was replaced by a fresh `t3 pair` from the supervisor");
  });

  test("with a default model, creates the Main Space and lists, renames, pins, archives and marks Spaces read", async () => {
    await engine.setDefaultModel();
    expect(await service.listModels()).toEqual([]);
    let snapshot = await service.snapshot();
    const main = snapshot.spaces.find((space) => space.isMain);
    expect(main?.title).toBe("Botto");
    expect(snapshot.bot?.mainSpaceId).toBe(main?.id);
    await expect(service.setSpaceArchived(main?.id ?? "", true)).rejects.toMatchObject({ code: "invalid" });

    const created = await service.createSpace({ title: "Live check" });
    expect(created.title).toBe("Live check");
    await service.renameSpace(created.id, "Live check renamed");
    await service.setSpacePinned(created.id, true);
    await eventually(async () => {
      const space = (await service.snapshot()).spaces.find((candidate) => candidate.id === created.id);
      expect(space).toMatchObject({ title: "Live check renamed", isPinned: true });
    });
    await service.markSpaceRead(created.id);
    await service.setSpaceArchived(created.id, true);
    await eventually(async () => {
      expect((await service.snapshot()).spaces.find((candidate) => candidate.id === created.id)?.isArchived).toBe(true);
    });
    await service.setSpaceArchived(created.id, false);
    await eventually(async () => {
      expect((await service.snapshot()).spaces.find((candidate) => candidate.id === created.id)?.isArchived).toBe(false);
    });
    snapshot = await service.snapshot();
    expect(snapshot.spaces.map((space) => space.id).slice(0, 2)).toEqual([main?.id, created.id]);
    log(`Main Space "${main?.title}" created; "${created.title}" renamed, pinned, read, archived and restored`);
  });

  test("opens an untitled Space, uploads, sends without a model, stops, downloads and sets its model", async () => {
    const space = await service.createSpace();
    expect(space.title).toBe("New thread");
    const opened = await service.selectSpace(space.id);
    expect(opened?.spaceId).toBe(space.id);
    expect(opened?.messages).toEqual([]);
    expect(events.some((event) => event.type === "selection" && event.spaceId === space.id)).toBe(true);

    const bytes = new TextEncoder().encode("Botto Desktop live check\n");
    const attachment = await service.uploadAttachment({ spaceId: space.id, name: "notes.txt", mimeType: "text/plain", data: bytes });
    expect(attachment.path.startsWith("t3-attachment:")).toBe(true);
    await expect(
      service.uploadAttachment({ spaceId: space.id, name: "big.bin", mimeType: "application/octet-stream", data: new Uint8Array(26 * 1024 * 1024) }),
    ).rejects.toMatchObject({ code: "invalid" });

    const selection = (await service.snapshot()).conversation?.selection ?? "";
    await service.send({ spaceId: space.id, selection, text: "Plan the Kyoto trip", attachments: [attachment] });
    const sent = await eventually(async () => {
      const conversation = (await service.snapshot()).conversation;
      const message = conversation?.messages.find((candidate) => candidate.role === "user");
      expect(message?.text).toBe("Plan the Kyoto trip");
      expect(message?.attachments[0]?.name).toBe("notes.txt");
      return message;
    });
    // T3 titles the untitled Space from the send's seed.
    await eventually(async () => {
      expect((await service.snapshot()).spaces.find((candidate) => candidate.id === space.id)?.title).toBe("Plan the Kyoto trip");
    });
    // The run can't start without an installed provider; stopping a stopped Space does nothing.
    await eventually(async () => expect((await service.snapshot()).conversation?.isWorking).toBe(false), 20_000);
    await service.stop(space.id, selection);

    const received = sent?.attachments[0];
    if (!received) throw new Error("The sent message lost its attachment.");
    const downloaded = await service.downloadAttachment(received);
    expect(new TextDecoder().decode(downloaded.data)).toBe("Botto Desktop live check\n");

    await service.setSpaceModel(space.id, {
      id: "x",
      providerInstanceId: "claudeAgent",
      providerName: "Claude",
      modelId: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
    });
    await eventually(async () => {
      expect((await service.snapshot()).spaces.find((candidate) => candidate.id === space.id)?.model).toEqual({
        providerInstanceId: "claudeAgent",
        model: "claude-sonnet-5-5",
      });
    });
    log(`sent with an upload into an untitled Space, which T3 titled; downloaded ${downloaded.data.byteLength} bytes back; set its model`);
  });

  test("a remote phone pairs, opens a Space and sends while Desktop sees the phone", async () => {
    const paired: boolean[] = [];
    const indicator = watchPairedPhone(service, (value) => paired.push(value));
    const stopReading = indicator.connected();
    let phone: PhoneService | undefined;
    try {
      await eventually(() => expect(paired.at(-1)).toBe(false));
      const link = await engine.supervisor.mintPairingLink({ label: phonePairingLabel });
      const code = pairingCode(link);
      const saved = readSavedPairing(credentials.value);
      if (!saved || !code) throw new Error("The desktop pairing is missing.");
      const http = new Http(fetchWithTimeout);
      const token = await http.exchange(engine.origin, code, phoneClient);
      phone = new PhoneService({
        platform: nodePlatform,
        access: {
          // The disposable listener serves HTTP. A failed TLS route must fall back before any write.
          kind: "remote", routes: [engine.origin.replace("http:", "https:"), engine.origin],
          pairing: { ...saved, accessToken: token },
        },
        reconnectDelaysMs: [],
      });
      await phone.connect();
      await expect(phone.connect({ pairAgain: true })).rejects.toThrow(/pair again/i);
      expect((await phone.snapshot()).connection.state).toBe("connected");
      const stopPhoneRead = indicator.connected();
      await eventually(() => expect(paired.at(-1)).toBe(true));
      stopPhoneRead();
      expect(await service.hasPairedPhone()).toBe(true);
      const space = await phone.createSpace({ title: "Phone live check" });
      const opened = await phone.selectSpace(space.id);
      if (!opened) throw new Error("The phone did not open its Space.");
      await phone.send({ spaceId: space.id, selection: opened.selection, text: "Sent by Botto phone", attachments: [] });
      await eventually(async () => expect((await service.snapshot()).spaces.some((item) => item.id === space.id)).toBe(true));
      await service.selectSpace(space.id);
      await eventually(async () => {
        const conversation = (await service.snapshot()).conversation;
        expect(conversation?.messages).toContainEqual(expect.objectContaining({ role: "user", text: "Sent by Botto phone" }));
      });
      log("Botto phone paired remotely, opened a Space and sent; Desktop read the message and its Phone indicator saw the pairing");
    } finally {
      stopReading();
      indicator.stop();
      await phone?.disconnect();
    }
  });

  test("a chosen Space icon persists and reaches another connected client", async () => {
    const { id } = await service.createSpace({ title: "Garden" });
    const icon = { svg: '<svg><path d="M4 4H20V20H4Z"/></svg>', color: "#386947", origin: "chosen" } as const;
    const peer = new EngineBottoService({
      access: supervisedAccess(engine.supervisor), engine: supervisedEngine(engine.supervisor),
      credentials: new MemoryCredentials(), workspaceRoot: engine.workspaceRoot,
    });
    const peerEvents: BottoEvent[] = [];
    peer.subscribe((event) => peerEvents.push(event));
    await peer.connect();
    try {
      expect((await peer.snapshot()).spaces.find((space) => space.id === id)?.icon).toBeUndefined();
      await expect(service.setSpaceIcon(id, { ...icon, svg: "<svg><script/></svg>" })).rejects.toMatchObject({ code: "invalid" });
      const main = (await service.snapshot()).spaces.find((space) => space.isMain);
      expect(main).toBeDefined();
      await expect(service.setSpaceIcon(main!.id, icon)).rejects.toMatchObject({ code: "invalid" });
      await service.setSpaceIcon(id, icon);
      await eventually(() => expect(peerEvents).toContainEqual(expect.objectContaining({
        type: "spaceIconChanged", spaceId: id, icon: expect.objectContaining({ color: icon.color, origin: "chosen" }),
      })), 12_000);
      await peer.disconnect();
      await peer.connect();
      await eventually(async () => {
        const saved = (await peer.snapshot()).spaces.find((space) => space.id === id)?.icon;
        expect(saved).toMatchObject({ color: icon.color, origin: "chosen" });
        expect(saved?.svg).toContain('viewBox="0 0 24 24"');
      }, 12_000);
    } finally {
      await peer.disconnect();
    }
  });

  test("refuses conversation actions once another Space is selected (ADR 0003)", async () => {
    const snapshot = await service.snapshot();
    const previous = snapshot.selectedSpaceId ?? "";
    const selection = snapshot.conversation?.selection ?? "";
    const main = snapshot.spaces.find((space) => space.isMain);
    await service.selectSpace(main?.id ?? null);
    await expect(service.send({ spaceId: previous, selection, text: "late", attachments: [] })).rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace(null);
    expect((await service.snapshot()).selectedSpaceId).toBeUndefined();
    log("a send for a Space that is no longer open was refused");
  });

  test("follows the supervisor through a restart, reconnecting when the engine runs again", async () => {
    const selected = (await service.snapshot()).spaces.find((space) => space.isMain)?.id ?? "";
    await service.selectSpace(selected);
    const before = events.length;
    await service.restartEngine();
    await eventually(() => {
      const seen = events.slice(before);
      expect(seen.some((event) => event.type === "connection" && event.connection.state === "disconnected")).toBe(true);
      expect(seen.some((event) => event.type === "engine" && event.engine.state === "running")).toBe(true);
    }, 40_000);
    await eventually(async () => {
      const snapshot = await service.snapshot();
      expect(snapshot.connection.state).toBe("connected");
      expect(snapshot.selectedSpaceId).toBe(selected);
    }, 40_000);
    log("restarted the engine through the service; it reconnected on `running` and reopened the Main Space");
  }, 90_000);

  test("stops trying while the engine is stopped, and connects when it starts", async () => {
    await service.stopEngine();
    await eventually(async () => {
      const snapshot = await service.snapshot();
      expect(snapshot.engine.state).toBe("stopped");
      expect(snapshot.connection.state).toBe("disconnected");
    }, 20_000);
    await expect(service.connect()).rejects.toMatchObject({ code: "disconnected" });
    // The last bot and Spaces stay on screen while the engine is down.
    expect((await service.snapshot()).spaces.length).toBeGreaterThan(0);
    await service.startEngine();
    await eventually(async () => expect((await service.snapshot()).connection.state).toBe("connected"), 40_000);
    log("stopped the engine: disconnected and refused to connect; started it: connected on its own");
  }, 90_000);

  test("an unreachable engine fails to connect with a plain reason", async () => {
    const offline = new EngineBottoService({
      access: { origin: "http://127.0.0.1:9", pair: async () => "" },
      credentials: new MemoryCredentials(),
      reconnectDelaysMs: [],
    });
    const error = await offline.connect().catch((caught: unknown) => caught);
    expect(BottoServiceError.is(error, "disconnected")).toBe(true);
    expect((await offline.snapshot()).connection).toMatchObject({ state: "disconnected" });
  });
});

async function eventually<T>(check: () => T | Promise<T>, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}
