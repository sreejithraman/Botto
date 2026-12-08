import { describe, expect, it, vi } from "vitest";

import { applyEvent } from "../contract/snapshot.ts";
import type { BottoEvent, BottoService } from "../contract/service.ts";
import { BottoServiceError } from "../contract/service.ts";
import { richSeedFiles, richSpaceId } from "./richSeed.ts";
import { FakeBottoService } from "./fakeService.ts";
import { chooseLook, mirrorV1, rollLook } from "../domain/look.ts";
import { fakeSeeds, mainSpaceId } from "./seed.ts";

const now = () => new Date("2026-11-29T12:00:00.000Z");

function record(service: FakeBottoService): BottoEvent[] {
  const events: BottoEvent[] = [];
  service.subscribe((event) => events.push(event));
  return events;
}

/** The open Space's selection, opening `spaceId` first unless it is already open, as a window would. */
async function opened(service: FakeBottoService, spaceId: string): Promise<string> {
  const snapshot = await service.snapshot();
  if (snapshot.selectedSpaceId === spaceId && snapshot.conversation) return snapshot.conversation.selection;
  return (await service.selectSpace(spaceId))?.selection ?? "";
}

async function rejection(promise: Promise<unknown>): Promise<BottoServiceError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof BottoServiceError)) throw new Error(`Expected a BottoServiceError, got ${String(error)}`);
  return error;
}

describe("FakeBottoService", () => {
  it("uses a staged tile colour when redrawing a first-letter tile", async () => {
    const service = new FakeBottoService({ now });
    await service.setSpaceIcon("thread-garden", null);
    await service.redrawSpaceIcon("thread-garden", undefined, "#85558F");
    expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden")?.icon)
      .toMatchObject({ origin: "auto", color: "#85558F" });
  });

  it("uses the service's description rules when redrawing an icon", async () => {
    const service = new FakeBottoService({ now });
    const readIcon = async () => (await service.snapshot()).spaces.find((space) => space.id === "thread-garden")?.icon;
    await service.redrawSpaceIcon("thread-garden", "  a watering can  ");
    expect(await readIcon()).toMatchObject({ origin: "auto", prompt: "a watering can" });
    await service.redrawSpaceIcon("thread-garden", "   ");
    const drawn = await readIcon();
    expect(drawn).toMatchObject({ origin: "auto" });
    expect(drawn).not.toHaveProperty("prompt");
    await expect(service.redrawSpaceIcon("thread-garden", "x".repeat(1001))).rejects.toMatchObject({
      code: "invalid", message: "Describe the icon in 1000 characters or fewer.",
    });
    expect(await readIcon()).toEqual(drawn);
  });

  it("starts with a set-up bot, its Main Space and a few Spaces", async () => {
    const snapshot = await new FakeBottoService({ now }).snapshot();
    expect(snapshot.connection.state).toBe("connected");
    expect(snapshot.bot?.name).toBe("Pip");
    expect(snapshot.spaces.filter((space) => space.isMain).map((space) => space.id)).toEqual([mainSpaceId]);
    expect(snapshot.spaces.filter((space) => !space.isMain && !space.isArchived).length).toBeGreaterThanOrEqual(3);
    expect(snapshot.selectedSpaceId).toBeUndefined();
  });

  it("starts a fresh install with a bot nobody has set up, and no Spaces", async () => {
    const service = new FakeBottoService({ seed: "fresh", now });
    const snapshot = await service.snapshot();
    expect(snapshot.bot).toMatchObject({ name: "Botto" });
    expect(snapshot.bot?.look).toBeUndefined();
    expect(snapshot.spaces).toEqual([]);
    const providers = await service.checkProviders();
    expect(providers.every((provider) => provider.state !== "ready")).toBe(true);
  });

  it("sets up a bot with a Main Space", async () => {
    const service = new FakeBottoService({ seed: "fresh", now });
    const events = record(service);
    const look = rollLook();
    const bot = await service.setUpBot({ name: " Juno ", look });
    expect(bot.name).toBe("Juno");
    expect(bot.look).toEqual(look);
    expect(service.botFile()).toEqual({ look, avatar: mirrorV1(look, look.definition!) });
    const { spaces } = await service.snapshot();
    expect(spaces).toHaveLength(1);
    expect(spaces[0]).toMatchObject({ isMain: true, title: "Juno" });
    expect(events.map((event) => event.type).sort()).toEqual(["bot", "spaces"]);
  });

  it("reads an unconfigured default-named bot without saving the proposed look", async () => {
    const service = new FakeBottoService();
    service.reset({ ...fakeSeeds.fresh, bot: { id: "project", name: "Botto", description: "", status: "idle" } });
    await service.connect();
    await service.loadBrain();
    expect((await service.snapshot()).bot?.look).toBeUndefined();
    expect(service.lookWrites()).toBe(0);
    const look = chooseLook(undefined, { shape: "cat" });
    expect(await service.setUpBot({ name: "Juno", look })).toMatchObject({ look, lookRevision: 1 });
    expect(service.lookWrites()).toBe(1);
  });

  it("migrates the legacy seed once on read", async () => {
    const service = new FakeBottoService({ seed: "legacy", connected: false });
    expect(service.lookWrites()).toBe(0);
    await service.connect();
    const look = (await service.snapshot()).bot!.look!;
    expect(look).toMatchObject({ shape: "bot", color: "#14b3a5", texture: "flat", origin: "migrated" });
    expect(service.botFile()).toEqual({ look, avatar: mirrorV1(look, look.definition!) });
    await service.connect();
    expect(service.lookWrites()).toBe(1);
  });

  it("preserves stored fields across random and chosen look saves", async () => {
    const service = new FakeBottoService();
    const initial = (await service.snapshot()).bot!.look!;
    expect(initial).toMatchObject({ shape: "mug", color: "#ff6a1a", texture: "fluffy", origin: "chosen" });
    service.reset({ ...fakeSeeds.default, botFile: { look: { ...initial, extra: [1] }, avatar: { expression: "happy" } } });
    for (const look of [rollLook(), chooseLook(initial, { texture: "glass" })]) {
      expect((await service.setLook(look)).look).toEqual(look);
      expect(service.botFile()).toEqual({ look: { ...look, extra: [1] }, avatar: { ...mirrorV1(look, look.definition!), expression: "happy" } });
    }
    expect(service.lookWrites()).toBe(2);
  });

  it("rejects invalid looks in setup and edits before changing the bot", async () => {
    const service = new FakeBottoService();
    const initial = service.botFile();
    const look = chooseLook(undefined, { shape: "cat" });
    for (const changes of [{ shape: "mug" }, { color: "#bad" }, { texture: "marble" }, { origin: "migrated" }]) {
      const invalid = { ...look, ...changes };
      await expect(service.setLook(invalid)).rejects.toMatchObject({ code: "invalid" });
      await expect(service.setUpBot({ name: "Juno", look: invalid })).rejects.toMatchObject({ code: "invalid" });
    }
    expect(service.botFile()).toEqual(initial);
    expect(service.lookWrites()).toBe(0);
  });

  it("opens a Space and delivers its conversation", async () => {
    const service = new FakeBottoService({ now });
    const events = record(service);
    const conversation = await service.selectSpace("thread-garden");
    expect(conversation?.pendingRequests.map((request) => request.id)).toEqual(["request-trays"]);
    // Garden was unread; opening it is a visit that marks it read.
    expect(events.map((event) => event.type)).toEqual(["selection", "conversation", "workflowRoutineActivity", "spaces"]);
    expect((await service.snapshot()).selectedSpaceId).toBe("thread-garden");
  });

  it("sends, then the bot replies and the turn ends", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      await service.selectSpace(mainSpaceId);
      const events = record(service);
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Hi there", attachments: [] });
      let { conversation, spaces } = await service.snapshot();
      expect(conversation?.isWorking).toBe(true);
      expect(conversation?.messages.at(-1)).toMatchObject({ role: "user", text: "Hi there" });
      expect(spaces.find((space) => space.id === mainSpaceId)?.status).toBe("working");

      await vi.advanceTimersByTimeAsync(100);
      ({ conversation, spaces } = await service.snapshot());
      expect(conversation?.isWorking).toBe(false);
      expect(conversation?.activity?.reaction).toBe("succeeded");
      expect(conversation?.messages.at(-1)).toMatchObject({ role: "assistant", text: "You said: Hi there" });
      expect(spaces.find((space) => space.id === mainSpaceId)).toMatchObject({ status: "idle", isUnread: true });
      expect(events.filter((event) => event.type === "conversation")).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a turn set to fail ends with the engine's words and why, then the next one replies (W34)", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      service.failNextTurn({ reason: "usageLimit", providerInstanceId: "claude", resetAt: "2026-11-29T15:40:00.000Z", text: "rate_limit_exceeded" });
      const selection = await opened(service, mainSpaceId);
      await service.send({ spaceId: mainSpaceId, selection, text: "Hi there", attachments: [] });
      await vi.advanceTimersByTimeAsync(100);
      let { conversation, spaces } = await service.snapshot();
      expect(conversation?.isWorking).toBe(false);
      expect(conversation?.activity?.reaction).toBe("failed");
      expect(conversation?.messages.at(-1)).toMatchObject({
        role: "failure",
        text: "rate_limit_exceeded",
        failure: { reason: "usageLimit", providerInstanceId: "claude", resetAt: "2026-11-29T15:40:00.000Z" },
      });
      // The preview stays the person's words, not the engine's.
      expect(spaces.find((space) => space.id === mainSpaceId)).toMatchObject({ status: "idle", preview: "Hi there" });

      await service.send({ spaceId: mainSpaceId, selection, text: "Again", attachments: [] });
      await vi.advanceTimersByTimeAsync(100);
      ({ conversation } = await service.snapshot());
      expect(conversation?.messages.at(-1)).toMatchObject({ role: "assistant", text: "You said: Again" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops only the Space it is asked to stop", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      await service.send({ spaceId: "thread-lisbon", selection: await opened(service, "thread-lisbon"), text: "More ideas?", attachments: [] });
      await service.send({ spaceId: "thread-taxes", selection: await opened(service, "thread-taxes"), text: "Any refunds?", attachments: [] });
      await service.stop("thread-taxes", await opened(service, "thread-taxes"));
      await vi.advanceTimersByTimeAsync(100);
      const { spaces } = await service.snapshot();
      expect(spaces.find((space) => space.id === "thread-lisbon")).toMatchObject({ status: "idle", preview: "You said: More ideas?" });
      expect(spaces.find((space) => space.id === "thread-taxes")).toMatchObject({ status: "idle", preview: "Any refunds?" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("queues a message sent while a turn runs, then answers it", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      await service.selectSpace(mainSpaceId);
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "First", attachments: [] });
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Second", attachments: [] });
      let { conversation } = await service.snapshot();
      expect(conversation?.queuedMessages.map((message) => message.text)).toEqual(["Second"]);

      await vi.advanceTimersByTimeAsync(100);
      ({ conversation } = await service.snapshot());
      expect(conversation?.isWorking).toBe(true);
      expect(conversation?.queuedMessages).toEqual([]);
      expect(conversation?.messages.slice(-2).map((message) => message.text)).toEqual(["You said: First", "Second"]);

      await vi.advanceTimersByTimeAsync(100);
      ({ conversation } = await service.snapshot());
      expect(conversation?.isWorking).toBe(false);
      expect(conversation?.messages.at(-1)?.text).toBe("You said: Second");
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses to send to an archived Space", async () => {
    const service = new FakeBottoService({ now });
    const error = await rejection(service.send({ spaceId: "thread-old", selection: await opened(service, "thread-old"), text: "Hello?", attachments: [] }));
    expect(error.code).toBe("invalid");
  });

  it("retains the active turn for a steer, rejects stale queued edits and stops only the named turn", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now });
      const spaceId = mainSpaceId;
      const selection = await opened(service, spaceId);
      const opening = { spaceId, selection };
      await service.send({ ...opening, text: "First", attachments: [] });
      const turnId = (await service.snapshot()).conversation!.activeTurnId!;
      await service.steer({ ...opening, turnId, text: "Follow the original plan" });
      expect((await service.snapshot()).conversation).toMatchObject({ activeTurnId: turnId, queuedMessages: [] });

      await service.send({ ...opening, text: "Later", attachments: [] });
      const message = (await service.snapshot()).conversation!.queuedMessages[0]!;
      await service.replaceQueuedMessage({ ...opening, message, text: "Later, revised" });
      await expect(service.replaceQueuedMessage({ ...opening, message, text: "Stale edit" })).rejects.toMatchObject({ code: "conflict" });
      await service.stopTurn({ ...opening, turnId });
      const next = (await service.snapshot()).conversation!;
      expect(next.messages.at(-1)?.text).toBe("Later, revised");
      expect(next.activeTurnId).not.toBe(turnId);
      await expect(service.stopTurn({ ...opening, turnId })).rejects.toMatchObject({ code: "conflict" });
      expect((await service.snapshot()).conversation?.activeTurnId).toBe(next.activeTurnId);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names an untitled Space from its first message, whole characters only", async () => {
    const service = new FakeBottoService({ now });
    const created = await service.createSpace();
    await service.send({ spaceId: created.id, selection: await opened(service, created.id), text: "Plan a picnic\nfor Saturday", attachments: [] });
    expect((await service.snapshot()).spaces.find((space) => space.id === created.id)?.title).toBe("Plan a picnic");

    const emoji = await service.createSpace();
    await service.send({ spaceId: emoji.id, selection: await opened(service, emoji.id), text: "🌱".repeat(45), attachments: [] });
    expect((await service.snapshot()).spaces.find((space) => space.id === emoji.id)?.title).toBe("🌱".repeat(40));
  });

  it("finishes a turn on the host while disconnected and catches up on reconnect", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      await service.selectSpace(mainSpaceId);
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Hi", attachments: [] });
      await service.disconnect();
      const events = record(service);
      await vi.advanceTimersByTimeAsync(100);
      expect(events).toEqual([]);

      await service.connect();
      // What changed while away comes through, and the Space opens again, as on the engine.
      expect(events.map((event) => event.type)).toEqual(["connection", "spaces", "selection", "conversation", "workflowRoutineActivity"]);
      const last = events.findLast((event) => event.type === "conversation");
      expect(last?.type === "conversation" && last.conversation).toMatchObject({ isWorking: false });
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Again", attachments: [] });
      await vi.advanceTimersByTimeAsync(100);
      const { conversation } = await service.snapshot();
      expect(conversation?.queuedMessages).toEqual([]);
      expect(conversation?.messages.at(-1)?.text).toBe("You said: Again");
    } finally {
      vi.useRealTimers();
    }
  });

  it("catches a window up when a test control restores the connection", async () => {
    vi.useFakeTimers();
    try {
      const service = new FakeBottoService({ now, replyDelayMs: 100 });
      await service.selectSpace(mainSpaceId);
      await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Hi", attachments: [] });
      let window = await service.snapshot();
      service.subscribe((event) => {
        window = applyEvent(window, event);
      });
      service.setConnection({ state: "disconnected" });
      await vi.advanceTimersByTimeAsync(100);
      service.setConnection({ state: "connected" });
      expect(window).toEqual(await service.snapshot());
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets a disconnected fake without leaving a stale selection behind", async () => {
    const service = new FakeBottoService({ now, connected: false });
    await service.connect();
    await service.selectSpace("thread-lisbon");
    let window = await service.snapshot();
    service.subscribe((event) => {
      window = applyEvent(window, event);
    });
    service.reset();
    await service.connect();
    expect(window).toEqual(await service.snapshot());
  });

  it("keeps every window equal to the host through any sequence of changes", async () => {
    vi.useFakeTimers();
    try {
      for (let run = 0; run < 40; run++) {
        const random = seededRandom(run + 1);
        const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
        const service = new FakeBottoService({ now, replyDelayMs: 50 });
        let window = await service.snapshot();
        service.subscribe((event) => {
          window = applyEvent(window, event);
        });
        const steps: string[] = [];
        for (let step = 0; step < 60; step++) {
          const spaceIds = (await service.snapshot()).spaces.map((space) => space.id);
          const spaceId = pick([...spaceIds, "thread-missing"]);
          const actions: Record<string, () => unknown> = {
            select: () => service.selectSpace(pick([spaceId, null])),
            // As a window would, with the opening it shows.
            send: () => service.send({ spaceId, selection: window.conversation?.selection ?? "", text: pick(["Hi", "Again", ""]), attachments: [] }),
            stop: () => service.stop(spaceId, window.conversation?.selection ?? ""),
            archive: () => service.setSpaceArchived(spaceId, pick([true, false])),
            rename: () => service.renameSpace(spaceId, pick(["A", "B"])),
            read: () => service.markSpaceRead(spaceId),
            create: () => service.createSpace(),
            routine: () => service.createRoutine({ name: "R", prompt: "P", schedule: { hour: 1, minute: 0, days: [1] } }),
            reply: () => service.receiveReply(spaceId, "Ping"),
            answer: () =>
              service.respondToRequest({
                spaceId,
                selection: window.conversation?.selection ?? "",
                requestId: "request-trays",
                response: { kind: "choice", choiceId: "accept" },
              }),
            disconnect: () => service.disconnect(),
            connect: () => service.connect(),
            control: () => service.setConnection({ state: pick(["connected", "disconnected", "connecting"] as const) }),
            reset: () => service.reset(),
            wait: () => vi.advanceTimersByTimeAsync(pick([10, 50, 120])),
          };
          const name = pick(Object.keys(actions));
          steps.push(`${name}(${spaceId})`);
          await Promise.resolve(actions[name]!()).catch((error: unknown) => {
            if (!(error instanceof BottoServiceError)) throw error;
          });
          const host = await service.snapshot();
          if (host.connection.state === "connected") {
            expect(window, `run ${run + 1}: ${steps.join(", ")}`).toEqual(host);
          } else {
            expect(window.connection).toEqual(host.connection);
          }
        }
        vi.clearAllTimers();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets windows that loaded while disconnected", async () => {
    const service = new FakeBottoService({ now });
    await service.disconnect();
    service.receiveReply(mainSpaceId, "While away");
    let window = await service.snapshot();
    service.subscribe((event) => {
      window = applyEvent(window, event);
    });
    service.reset();
    expect(window).toEqual(await service.snapshot());
  });

  it("creates a routine's Space without using up a createSpace failure", async () => {
    const service = new FakeBottoService({ now });
    service.failNext("createSpace", { code: "failed", message: "Planned." });
    await service.createRoutine({ name: "Plants", prompt: "Water", schedule: { hour: 8, minute: 0, days: [1] } });
    expect((await rejection(service.createSpace())).message).toBe("Planned.");
  });

  it("marks a reply unread in a Space that isn't open", async () => {
    const service = new FakeBottoService({ now });
    service.receiveReply("thread-taxes", "Your refund arrived.");
    const space = (await service.snapshot()).spaces.find((candidate) => candidate.id === "thread-taxes");
    expect(space).toMatchObject({ isUnread: true, preview: "Your refund arrived." });
    await service.markSpaceRead("thread-taxes");
    expect((await service.snapshot()).spaces.find((candidate) => candidate.id === "thread-taxes")?.isUnread).toBe(false);
  });

  it("keeps newer replies unread and refuses a visit from an earlier opening", async () => {
    const spaceId = "thread-lisbon";
    let time = new Date("2026-11-24T12:00:00Z").getTime();
    const service = new FakeBottoService({ now: () => new Date(time) });
    const open = await service.selectSpace(spaceId);
    const unread = async () => (await service.snapshot()).spaces.find((space) => space.id === spaceId)?.isUnread;
    service.receiveReply(spaceId, "The first reply.");
    const shown = (await service.snapshot()).conversation!.visitMark!;
    const visit = { spaceId, selection: open!.selection, through: shown };
    time += 1000;
    service.receiveReply(spaceId, "The later reply.");
    const latest = (await service.snapshot()).conversation!.visitMark!;

    await service.markSpaceReadThrough(visit);
    expect(await unread()).toBe(true);
    await service.markSpaceReadThrough({ ...visit, through: latest });
    expect(await unread()).toBe(false);

    service.setConnection({ state: "disconnected" });
    service.setConnection({ state: "connected" });
    time += 1000;
    service.receiveReply(spaceId, "The first reply after reconnecting.");
    const reconnected = (await service.snapshot()).conversation!;
    await expect(service.markSpaceReadThrough({ ...visit, through: reconnected.visitMark! })).rejects.toMatchObject({ code: "invalid" });
    expect(await unread()).toBe(true);
    await service.markSpaceReadThrough({ ...visit, selection: reconnected.selection, through: reconnected.visitMark! });
    expect(await unread()).toBe(false);

    await service.selectSpace(null);
    await expect(service.markSpaceReadThrough({ ...visit, selection: reconnected.selection })).rejects.toMatchObject({ code: "invalid" });
  });

  it("creates, renames, pins and archives Spaces", async () => {
    const service = new FakeBottoService({ now });
    const created = await service.createSpace();
    expect(created).toMatchObject({ title: "New thread", hasMessages: false, isMain: false });
    await service.renameSpace(created.id, "Recipes");
    await service.setSpacePinned(created.id, true);
    await service.setSpaceArchived(created.id, true);
    const space = (await service.snapshot()).spaces.find((candidate) => candidate.id === created.id);
    expect(space).toMatchObject({ title: "Recipes", isPinned: true, isArchived: true });
    expect((await rejection(service.setSpaceArchived(mainSpaceId, true))).code).toBe("invalid");
    expect((await rejection(service.renameSpace("missing", "x"))).code).toBe("notFound");
  });

  it("appends a new pin after existing pins and removes its key on unpin", async () => {
    const service = new FakeBottoService({ now });
    const seeded = (await service.snapshot()).spaces.find((space) => space.id === "thread-lisbon");
    const created = await service.createSpace();
    await service.setSpacePinned(created.id, true);
    const pins = (await service.snapshot()).spaces.filter((space) => space.isPinned);
    expect(pins.map((space) => space.id)).toEqual(["thread-lisbon", created.id]);
    const first = seeded?.pinOrder;
    const last = pins.at(-1)?.pinOrder;
    expect(first !== undefined && last !== undefined && first < last).toBe(true);

    await service.setSpacePinned(created.id, false);
    const unpinned = (await service.snapshot()).spaces.find((space) => space.id === created.id);
    expect(unpinned).toMatchObject({ isPinned: false });
    expect(unpinned).not.toHaveProperty("pinOrder");
  });

  it("moves a pin before another and publishes the new pin order", async () => {
    const service = new FakeBottoService({ now });
    await service.setSpacePinned("thread-garden", true);
    const events = record(service);

    await service.movePinnedSpace("thread-garden", { before: "thread-lisbon" });

    const pins = (await service.snapshot()).spaces.filter((space) => space.isPinned);
    expect(pins.map((space) => space.id)).toEqual(["thread-garden", "thread-lisbon"]);
    const event = events.at(-1);
    expect(event?.type === "spaces" && event.spaces.filter((space) => space.isPinned)).toEqual(pins);
  });

  it("moves a pin to the end when before is omitted", async () => {
    const service = new FakeBottoService({ now });
    await service.setSpacePinned("thread-garden", true);

    await service.movePinnedSpace("thread-lisbon", {});

    const pins = (await service.snapshot()).spaces.filter((space) => space.isPinned);
    expect(pins.map((space) => space.id)).toEqual(["thread-garden", "thread-lisbon"]);
  });

  it("rejects moves involving an unpinned Space", async () => {
    const service = new FakeBottoService({ now });
    const events = record(service);

    await expect(service.movePinnedSpace("thread-lisbon", { before: "thread-garden" })).rejects.toThrow(/pinned Space/i);
    await expect(service.movePinnedSpace("thread-garden", {})).rejects.toThrow(/pinned Space/i);
    expect(events).toEqual([]);
  });

  it("refuses to pin an archived Space, as the engine does, even one that kept its pin", async () => {
    const service = new FakeBottoService({ now });
    await service.setSpaceArchived("thread-lisbon", true);
    expect((await service.snapshot()).spaces.find((space) => space.id === "thread-lisbon")?.isPinned).toBe(true);

    await expect(service.setSpacePinned("thread-lisbon", true)).rejects.toMatchObject({ code: "invalid" });
  });

  it("answers a pending request once", async () => {
    const service = new FakeBottoService({ now });
    const input = {
      spaceId: "thread-garden",
      selection: await opened(service, "thread-garden"),
      requestId: "request-trays",
      response: { kind: "choice", choiceId: "accept" },
    } as const;
    await service.respondToRequest(input);
    const { spaces } = await service.snapshot();
    expect(spaces.find((space) => space.id === "thread-garden")?.status).toBe("idle");
    expect((await rejection(service.respondToRequest(input))).code).toBe("notFound");
  });

  it("uploads within limits and downloads what it stored", async () => {
    const service = new FakeBottoService({ now });
    const data = new TextEncoder().encode("hello");
    const attachment = await service.uploadAttachment({ spaceId: mainSpaceId, name: "a.txt", mimeType: "text/plain", data });
    expect(attachment).toMatchObject({ name: "a.txt", byteCount: 5 });
    const downloaded = await service.downloadAttachment(attachment);
    expect(new TextDecoder().decode(downloaded.data)).toBe("hello");
    // A file card names its Space; only the open Space downloads.
    await service.selectSpace(mainSpaceId);
    expect((await rejection(service.downloadAttachment(attachment, { spaceId: "thread-lisbon" }))).code).toBe("invalid");
    expect((await service.downloadAttachment(attachment, { spaceId: mainSpaceId })).data).toEqual(data);
    const large = new Uint8Array(10 * 1024 * 1024 + 1);
    const error = await rejection(service.uploadAttachment({ spaceId: mainSpaceId, name: "big.png", mimeType: "image/png", data: large }));
    expect(error.code).toBe("invalid");
  });

  it("checks the originating opening and cancellation when an upload names them", async () => {
    const service = new FakeBottoService({ now });
    const spaceId = "thread-lisbon";
    const first = await opened(service, spaceId);
    await opened(service, mainSpaceId);
    const selection = await opened(service, spaceId);
    const input = { spaceId, name: "a.txt", mimeType: "text/plain", data: Uint8Array.of(1) };
    await expect(service.uploadAttachment(input, { origin: { selection: first } })).rejects.toMatchObject({ code: "invalid" });
    const controller = new AbortController();
    controller.abort();
    await expect(service.uploadAttachment(input, { origin: { selection }, signal: controller.signal })).rejects.toThrow("Attachment cancelled.");
    const attachment = await service.uploadAttachment(input, { origin: { selection } });
    expect((await service.downloadAttachment(attachment)).data).toEqual(input.data);
  });

  it("never stores a cancelled in-flight demo upload", async () => {
    const upload = Promise.withResolvers<void>();
    const waitForAttachmentUpload = vi.fn().mockReturnValueOnce(upload.promise).mockResolvedValue(undefined);
    const service = new FakeBottoService({ now, waitForAttachmentUpload });
    const spaceId = "thread-lisbon";
    const selection = await opened(service, spaceId);
    const controller = new AbortController();
    const input = { spaceId, name: "a.txt", mimeType: "text/plain", data: Uint8Array.of(1) };
    const staged = service.uploadAttachment(input, { origin: { selection }, signal: controller.signal });
    controller.abort();
    upload.resolve();
    await expect(staged).rejects.toThrow("Attachment cancelled.");
    const result = await service.uploadAttachment(input, { origin: { selection } });
    expect((await service.downloadAttachment(result)).data).toEqual(input.data);
  });

  it("reads a reply file only for the captured opening and exact message", async () => {
    const service: BottoService = new FakeBottoService({ now, seed: "milo" });
    const opened = (await service.selectSpace("canvas"))!;
    const message = opened.messages.at(-1)!;
    const file = { path: "/demo/canvas/inline-visual-test.html", name: "inline-visual-test.html", mimeType: "text/html" };
    const origin = { selection: opened.selection, messageId: message.id, text: message.text };
    const expected = await service.downloadAttachment(file);
    expect(await service.downloadAttachment(file, { origin })).toEqual(expected);
    await expect(service.downloadAttachment(file, { origin: { ...origin, text: message.text + "!" } }))
      .rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace(null);
    await service.selectSpace("canvas");
    await expect(service.downloadAttachment(file, { origin })).rejects.toMatchObject({ code: "invalid" });
  });

  it("can cancel a pending attachment read and still read the same original without a signal", async () => {
    const service: BottoService = new FakeBottoService({ now });
    const data = new TextEncoder().encode("hello");
    const attachment = await service.uploadAttachment({ spaceId: mainSpaceId, name: "a.txt", mimeType: "text/plain", data });
    const controller = new AbortController();
    const read = service.downloadAttachment(attachment, { signal: controller.signal });
    controller.abort();
    await expect(read).rejects.toBeInstanceOf(BottoServiceError);
    expect((await service.downloadAttachment(attachment)).data).toEqual(data);
  });

  it("the rich seed holds every file its replies name", async () => {
    const service = new FakeBottoService({ now, seed: "rich" });
    await service.selectSpace(richSpaceId);
    for (const [path, file] of Object.entries(richSeedFiles)) {
      const downloaded = await service.downloadAttachment({ name: file.name, path, mimeType: file.mimeType }, { spaceId: richSpaceId });
      expect(downloaded.data.byteLength, path).toBeGreaterThan(0);
    }
    const png = await service.downloadAttachment({ name: "kitchen-layout.png", path: Object.keys(richSeedFiles)[0] ?? "", mimeType: "image/png" });
    expect([...png.data.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("saves prose only while the host holds the expected text", async () => {
    const service = new FakeBottoService({ now });
    const { soulMarkdown } = await service.loadBrain();
    await service.saveSoul("# Calm", { expected: soulMarkdown });
    const conflict = await rejection(service.saveSoul("# Loud", { expected: soulMarkdown }));
    expect(conflict.code).toBe("conflict");
    expect(conflict.currentText).toBe("# Calm");
    await service.saveMemory("- New memory");
    expect(await service.loadBrain()).toMatchObject({ soulMarkdown: "# Calm", memoryMarkdown: "- New memory" });
  });

  it("reads skills and outputs", async () => {
    const service = new FakeBottoService({ now });
    const { skills } = await service.loadBrain();
    expect(await service.readSkill(skills[0] ?? "")).toContain("Trip planner");
    const outputs = await service.listOutputs();
    const html = outputs.find((output) => output.mimeType === "text/html");
    expect(new TextDecoder().decode((await service.downloadOutput(html?.relativePath ?? "")).data)).toContain("Rainfall");
  });

  it("schedules a routine in the chosen existing Space and rejects it once archived", async () => {
    const service = new FakeBottoService({ now });
    const spaces = (await service.snapshot()).spaces;
    const input = { name: "Plants", prompt: "Water reminder", schedule: { hour: 8, minute: 0, days: [1] }, spaceId: "thread-lisbon" };

    const routine = await service.createRoutine(input);
    expect(routine.spaceId).toBe("thread-lisbon");
    expect((await service.snapshot()).spaces).toEqual(spaces);

    await service.setSpaceArchived(input.spaceId, true);
    await expect(service.createRoutine(input)).rejects.toMatchObject({ code: "notFound" });
    expect((await service.listRoutines()).filter(({ name }) => name === "Plants")).toEqual([routine]);
  });

  it("manages routines and workflow routines", async () => {
    const service = new FakeBottoService({ now });
    const routine = await service.createRoutine({ name: "Plants", prompt: "Water reminder", schedule: { hour: 8, minute: 0, days: [1] } });
    // A routine without a Space gets its own, named after it.
    expect((await service.snapshot()).spaces.find((space) => space.id === routine.spaceId)?.title).toBe("Plants");
    await service.setRoutineEnabled(routine.id, false);
    expect((await service.listRoutines()).find((candidate) => candidate.id === routine.id)?.enabled).toBe(false);
    await service.deleteRoutine(routine.id);
    expect((await service.listRoutines()).some((candidate) => candidate.id === routine.id)).toBe(false);

    const proposal = await service.proposeWorkflowRoutine({
      name: "Digest",
      prompt: "Summarize news",
      schedule: { hour: 7, minute: 30, days: [1, 2, 3, 4, 5] },
      spaceId: mainSpaceId,
    });
    const turnedOn = await service.turnOnWorkflowRoutine(proposal);
    expect(turnedOn.enabled).toBe(true);
    const paused = await service.setWorkflowRoutineEnabled(turnedOn, false);
    expect(paused.enabled).toBe(false);
    await service.deleteWorkflowRoutine(paused);
    expect(await service.listWorkflowRoutines()).toEqual([]);
    expect(await service.listWorkflowRoutineActivity(mainSpaceId)).toEqual([]);
  });

  it("seeds a workflow routine waiting on a question for the bot's page, answered once", async () => {
    const service = new FakeBottoService({ now, seed: "bot" });
    const [routine] = await service.listWorkflowRoutines();
    expect(routine?.proposal.name).toBe("Water the seedlings");
    const [run] = await service.listWorkflowRoutineActivity(routine?.proposal.spaceId ?? "");
    if (!run?.question) throw new Error("The bot seed asks a question");
    // Only in the Space it was asked in, once that Space is open, as the engine answers.
    await expect(service.answerWorkflowRoutineQuestion(run.question, "Skip today")).rejects.toMatchObject({ code: "invalid" });
    await service.selectSpace(mainSpaceId);
    await expect(service.answerWorkflowRoutineQuestion(run.question, "Skip today")).rejects.toMatchObject({ code: "notFound" });
    await service.selectSpace("thread-garden");
    await service.answerWorkflowRoutineQuestion(run.question, "Skip today");
    expect(await service.listWorkflowRoutineActivity("thread-garden")).toEqual([
      { id: run.id, routineName: run.routineName, result: "Skip today" },
    ]);
    await expect(service.answerWorkflowRoutineQuestion(run.question, "Skip today")).rejects.toMatchObject({ code: "notFound" });
  });

  it("refuses an expected-text save after the brain changed elsewhere, naming the host's text", async () => {
    const service = new FakeBottoService({ now });
    const { soulMarkdown } = await service.loadBrain();
    service.changeBrain({ soulMarkdown: "Changed on the phone." });
    await expect(service.saveSoul("Mine", { expected: soulMarkdown })).rejects.toMatchObject({
      code: "conflict",
      currentText: "Changed on the phone.",
    });
    await service.saveSoul("Mine", { expected: "Changed on the phone." });
    expect((await service.loadBrain()).soulMarkdown).toBe("Mine");
  });

  it("changes the bot's name, look and default model", async () => {
    const service = new FakeBottoService({ now });
    const [model] = await service.listModels();
    if (!model) throw new Error("The seed has models");
    expect((await service.renameBot("Pippa")).name).toBe("Pippa");
    expect((await service.setLook(chooseLook(undefined, { shape: "mug" }))).look?.shape).toBe("mug");
    expect((await service.setDefaultModel(model)).defaultModel).toEqual({ providerInstanceId: model.providerInstanceId, model: model.modelId });
    expect((await service.setDefaultModel(null)).defaultModel).toBeUndefined();
    await service.setSpaceModel(mainSpaceId, model);
    expect((await service.snapshot()).spaces.find((space) => space.id === mainSpaceId)?.model?.model).toBe(model.modelId);
  });

  it("refuses work while disconnected and reconnects", async () => {
    const service = new FakeBottoService({ now });
    const events = record(service);
    await service.disconnect();
    expect((await rejection(service.selectSpace(mainSpaceId))).code).toBe("disconnected");
    await service.connect();
    expect(events.map((event) => event.type)).toEqual(["connection", "connection"]);
    expect(await service.selectSpace(mainSpaceId)).not.toBeNull();
  });

  it("fails the next call on request, as an uncertain send would", async () => {
    const service = new FakeBottoService({ now });
    service.failNext("send", { code: "uncertain", message: "The send may have gone through." });
    const error = await rejection(service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Hi", attachments: [] }));
    expect(error.code).toBe("uncertain");
    const conversation = await service.selectSpace(mainSpaceId);
    expect(conversation?.messages.some((message) => message.text === "Hi")).toBe(false);
    await service.send({ spaceId: mainSpaceId, selection: await opened(service, mainSpaceId), text: "Hi", attachments: [] });
  });

  it("never lets a caller change its state through a returned value", async () => {
    const service = new FakeBottoService({ now });
    const snapshot = await service.snapshot();
    (snapshot.spaces[0] as { title: string }).title = "Changed";
    expect((await service.snapshot()).spaces[0]?.title).not.toBe("Changed");
  });
});

/** A small deterministic generator, so a failing sequence replays exactly. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

describe("FakeBottoService Spaces on Home", () => {
  it("opening a Space marks it read (W7-F2)", async () => {
    const service = new FakeBottoService({ now });
    const unread = (await service.snapshot()).spaces.find((space) => space.id === "thread-garden");
    expect(unread?.isUnread).toBe(true);
    await service.selectSpace("thread-garden");
    expect((await service.snapshot()).spaces.find((space) => space.id === "thread-garden")?.isUnread).toBe(false);
  });

  it("every Space lists what it waits on, and answering clears it (W7-F1)", async () => {
    const service = new FakeBottoService({ now });
    const events = record(service);
    const garden = () => service.snapshot().then((snapshot) => snapshot.spaces.find((space) => space.id === "thread-garden"));
    expect((await garden())?.pendingRequests).toEqual([{ id: "request-trays", kind: "approval", title: "Order seed trays" }]);
    expect((await service.snapshot()).spaces.find((space) => space.id === "thread-lisbon")?.pendingRequests).toEqual([]);

    service.ask("thread-lisbon", { id: "request-day", kind: "question", title: "Which day?", detail: "", choices: [] });
    const lisbon = (await service.snapshot()).spaces.find((space) => space.id === "thread-lisbon");
    expect(lisbon).toMatchObject({ status: "waiting", isUnread: true, pendingRequests: [{ id: "request-day", kind: "question", title: "Which day?" }] });

    const selection = await opened(service, "thread-garden");
    events.length = 0;
    await service.respondToRequest({ spaceId: "thread-garden", selection, requestId: "request-trays", response: { kind: "choice", choiceId: "accept" } });
    expect(await garden()).toMatchObject({ status: "idle", pendingRequests: [] });
    const updates = events.filter((event) => event.type === "spaces").map((event) => event.spaces.find((space) => space.id === "thread-garden"));
    expect(updates).toMatchObject([{ status: "idle", pendingRequests: [] }]);
  });

  it("a request asked again in new words replaces the waiting one under its ID", async () => {
    const service = new FakeBottoService({ now });
    const selection = await opened(service, "thread-garden");
    const changed = { id: "request-trays", kind: "approval", title: "Order seed trays", detail: "Spend $40 at the garden store.", choices: [] } as const;
    service.changeRequest("thread-garden", changed);
    expect((await service.snapshot()).conversation).toMatchObject({ selection, pendingRequests: [changed] });
    expect(() => service.changeRequest("thread-garden", { ...changed, id: "request-gone" })).toThrow("That request isn't waiting.");

    // An answer to the words the person first read is refused, and the request keeps waiting.
    const read = { ...changed, detail: "Spend $18 at the garden store." };
    await expect(
      service.respondToRequest({ spaceId: "thread-garden", selection, requestId: "request-trays", response: { kind: "text", text: "ok" }, revision: read }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect((await service.snapshot()).conversation?.pendingRequests).toEqual([changed]);
  });

  it("a new Space records when it was made", async () => {
    const service = new FakeBottoService({ now });
    expect((await service.createSpace({ title: "Kyoto" })).createdAt).toBe("2026-11-29T12:00:00.000Z");
  });

  it("a bare open with the Main Space's replacement ID reserved fails with the recovery steps (ADR 0014)", async () => {
    const service = new FakeBottoService({ now });
    await expect(service.selectSpace(null)).resolves.toBeNull();
    service.reserveMainSpace();
    const error = await rejection(service.selectSpace(null));
    expect(error.code).toBe("failed");
    expect(error.message).toMatch(/mainThreadID/u);
    expect((await service.snapshot()).spaces.some((space) => space.isMain)).toBe(false);
    service.reset();
    await expect(service.selectSpace(null)).resolves.toBeNull();
  });
});

describe("FakeBottoService engine", () => {
  it("starts with a running engine and its server log", async () => {
    const service = new FakeBottoService({ now });
    const snapshot = await service.snapshot();
    expect(snapshot.engine).toEqual({ state: "running", executableOverride: "", routes: {}, port: 3774, dataFolder: "/Users/fake/.botto/t3-server" });
    expect(await service.engineLog()).toContain("T3 Code server is ready.");
  });

  it("disconnects when the engine stops, and reconnects when it starts", async () => {
    const service = new FakeBottoService({ now });
    const events = record(service);
    await service.stopEngine();
    expect((await service.snapshot()).connection.state).toBe("disconnected");
    expect((await rejection(service.connect())).code).toBe("disconnected");
    await service.startEngine();
    const snapshot = await service.snapshot();
    expect(snapshot.engine.state).toBe("running");
    expect(snapshot.connection.state).toBe("connected");
    expect(events.filter((event) => event.type === "engine").map((event) => event.type === "engine" && event.engine.state)).toEqual([
      "stopped",
      "running",
    ]);
  });

  it("can fail to start with a reason, for first-run and recovery screens", async () => {
    const service = new FakeBottoService({ now });
    service.setEngine("failed", "T3 exited with status 1.");
    expect((await service.snapshot()).engine).toMatchObject({ state: "failed", reason: "T3 exited with status 1." });
    service.failNext("startEngine", { code: "failed", message: "Couldn’t find t3." });
    expect((await rejection(service.startEngine())).message).toBe("Couldn’t find t3.");
    await service.restartEngine();
    expect((await service.snapshot()).engine).toEqual({ state: "running", executableOverride: "", routes: {}, port: 3774, dataFolder: "/Users/fake/.botto/t3-server" });
  });

  it("says which bot first run is for, as the engine does", async () => {
    expect((await new FakeBottoService({ seed: "fresh", now }).snapshot()).bot?.needsSetup).toBe(true);
    expect((await new FakeBottoService({ now }).snapshot()).bot?.needsSetup).toBeUndefined();
    const setUp = new FakeBottoService({ seed: "fresh", now });
    await setUp.setUpBot({ name: "Botto", look: rollLook() });
    expect((await setUp.snapshot()).bot?.needsSetup).toBeUndefined();
  });

  it("fails to start while something holds the port, and stops only a leftover engine (W2-F5)", async () => {
    const service = new FakeBottoService({ now });
    service.holdEnginePort({ kind: "otherApp", app: "Docker" });
    expect((await service.snapshot()).engine).toMatchObject({
      state: "failed",
      reason: "Docker is using port 3774, which Botto’s engine needs.",
      portHolder: { kind: "otherApp", app: "Docker" },
    });
    // Botto never stops another app's process.
    await service.startEngine({ stopLeftover: true });
    expect((await service.snapshot()).engine.state).toBe("failed");

    service.holdEnginePort({ kind: "leftoverEngine" });
    await service.startEngine();
    expect((await service.snapshot()).engine).toMatchObject({ state: "failed", portHolder: { kind: "leftoverEngine" } });
    await service.startEngine({ stopLeftover: true });
    const { engine, connection } = await service.snapshot();
    expect(engine).toEqual({ state: "running", executableOverride: "", routes: {}, port: 3774, dataFolder: "/Users/fake/.botto/t3-server" });
    expect(connection.state).toBe("connected");
    const log = await service.engineLog();
    expect(log[0]).toMatch(/^T3 engine: /u);
    expect(log[1]).toBe("Stopped the engine an earlier Botto run left on port 3774.");
  });

  it("keeps the executable override, routes and log lines, and tells windows while disconnected", async () => {
    const service = new FakeBottoService({ now });
    service.setConnection({ state: "disconnected" });
    const events = record(service);
    await service.setEngineExecutable(" /opt/t3 ");
    expect(await service.refreshEngineRoutes()).toEqual({
      lan: "http://192.168.1.20:3774",
      tailscale: "http://100.101.102.103:3774",
    });
    service.appendEngineLog("INFO listening");
    expect((await service.engineLog()).at(-1)).toBe("INFO listening");
    expect(events.at(-1)).toMatchObject({ type: "engineLog" });
    const window = events.reduce(applyEvent, { ...(await new FakeBottoService({ now }).snapshot()) });
    expect(window.engine).toEqual((await service.snapshot()).engine);
    expect(window.engine.executableOverride).toBe("/opt/t3");
  });

  it("ends running turns when the engine stops", async () => {
    const service = new FakeBottoService({ now, replyDelayMs: 10_000 });
    await service.selectSpace("thread-lisbon");
    await service.send({ spaceId: "thread-lisbon", selection: await opened(service, "thread-lisbon"), text: "One more idea?", attachments: [] });
    expect((await service.snapshot()).conversation?.isWorking).toBe(true);
    await service.stopEngine();
    await service.startEngine();
    const snapshot = await service.snapshot();
    expect(snapshot.conversation).toMatchObject({ isWorking: false, activity: { reaction: "failed" } });
    expect(snapshot.spaces.find((space) => space.id === "thread-lisbon")?.status).toBe("idle");
  });

  it("takes up queued messages when the engine comes back", async () => {
    const service = new FakeBottoService({ now, replyDelayMs: 10_000 });
    await service.selectSpace("thread-lisbon");
    await service.send({ spaceId: "thread-lisbon", selection: await opened(service, "thread-lisbon"), text: "First", attachments: [] });
    await service.send({ spaceId: "thread-lisbon", selection: await opened(service, "thread-lisbon"), text: "Second", attachments: [] });
    await service.restartEngine();
    const conversation = (await service.snapshot()).conversation;
    expect(conversation?.isWorking).toBe(true);
    expect(conversation?.queuedMessages).toEqual([]);
    expect(conversation?.messages.at(-1)?.text).toBe("Second");
  });

  it("refuses an action taken on an earlier opening of the Space (W3-F11)", async () => {
    const service = new FakeBottoService({ now });
    const first = await opened(service, "thread-garden");
    const lisbon = await opened(service, "thread-lisbon");
    // ADR 0003 (W9-F4): a request in a Space that isn't selected can't be answered, even with the current opening.
    expect(
      (await rejection(service.respondToRequest({ spaceId: "thread-garden", selection: lisbon, requestId: "request-trays", response: { kind: "choice", choiceId: "accept" } }))).code,
    ).toBe("invalid");
    const again = await opened(service, "thread-garden");
    expect(again).not.toBe(first);
    const answer = { spaceId: "thread-garden", requestId: "request-trays", response: { kind: "choice", choiceId: "accept" } } as const;
    expect((await rejection(service.respondToRequest({ ...answer, selection: first }))).code).toBe("invalid");
    expect((await rejection(service.send({ spaceId: "thread-garden", selection: first, text: "Hi", attachments: [] }))).code).toBe("invalid");
    expect((await rejection(service.stop("thread-garden", first))).code).toBe("invalid");
    // Reconnecting opens the Space again too.
    await service.disconnect();
    await service.connect();
    const reconnected = (await service.snapshot()).conversation?.selection;
    expect(reconnected).not.toBe(again);
    expect((await rejection(service.respondToRequest({ ...answer, selection: again }))).code).toBe("invalid");
    await service.respondToRequest({ ...answer, selection: reconnected ?? "" });
    expect((await service.snapshot()).conversation?.pendingRequests).toEqual([]);
  });

  it("loses an acknowledgment after the change happened, and logs every mutation", async () => {
    const service = new FakeBottoService({ now, replyDelayMs: 10_000 });
    const selection = await opened(service, mainSpaceId);
    service.loseNextAck("send", { disconnect: true });
    const error = await rejection(service.send({ spaceId: mainSpaceId, selection, text: "Book it", attachments: [] }));
    expect(error.code).toBe("uncertain");
    expect((await service.snapshot()).connection.state).toBe("disconnected");
    await service.connect();
    expect((await service.snapshot()).conversation?.messages.filter((message) => message.text === "Book it")).toHaveLength(1);
    expect(service.mutationLog().filter((call) => call.method === "send")).toEqual([
      { method: "send", args: [{ spaceId: mainSpaceId, selection, text: "Book it", attachments: [] }] },
    ]);
    expect(service.mutationLog().some((call) => call.method === "snapshot")).toBe(false);
    service.reset();
    expect(service.mutationLog()).toEqual([]);
  });

  it("asks in a Space, and refuses to answer a request whose ID shows twice (ADR 0015)", async () => {
    const service = new FakeBottoService({ now });
    const question = { id: "ask", kind: "question", title: "Which day?", detail: "", choices: [{ id: "fri", label: "Friday" }] } as const;
    service.ask("thread-taxes", question);
    expect((await service.snapshot()).spaces.find((space) => space.id === "thread-taxes")).toMatchObject({ status: "waiting", isUnread: true });
    service.ask("thread-taxes", question);
    const selection = await opened(service, "thread-taxes");
    const answer = { spaceId: "thread-taxes", selection, requestId: "ask", response: { kind: "choice", choiceId: "fri" } } as const;
    expect((await rejection(service.respondToRequest(answer))).code).toBe("invalid");
    expect((await service.snapshot()).conversation?.pendingRequests).toHaveLength(2);
  });
});

describe("FakeBottoService phone pairing", () => {
  it("mints a link over its routes, and a phone can use it once before it expires", async () => {
    let clock = Date.parse("2026-11-29T12:00:00.000Z");
    const service = new FakeBottoService({ now: () => new Date(clock) });
    const events = record(service);
    const pairing = await service.pairPhone();
    expect(pairing.routes.map((route) => route.origin ?? route.problem)).toEqual([
      "http://192.168.1.20:3774",
      "http://100.101.102.103:3774",
      "missing",
    ]);
    expect(pairing.link?.url).toMatch(/^http:\/\/192\.168\.1\.20:3774\/pair#token=[2-9A-Z]{12}&route=http%3A%2F%2F100\.101\.102\.103%3A3774$/u);
    expect(pairing.link?.expiresAt).toBe("2026-11-29T12:05:00.000Z");
    expect(service.phoneScans()).toBe(true);
    expect(events.filter((event) => event.type === "phonePaired")).toEqual([{ type: "phonePaired", linkId: pairing.link!.id }]);
    expect(service.phoneScans()).toBe(false);
    await service.pairPhone();
    clock += 5 * 60_000;
    expect(service.phoneScans()).toBe(false);
  });

  it("names a route that is gone, keeps a tunnel, and mints nothing without a route", async () => {
    const service = new FakeBottoService({ now });
    await service.setPairingTunnel("https://Botto.Example.com");
    await expect(rejection(service.setPairingTunnel("botto.example.com"))).resolves.toMatchObject({ code: "invalid" });
    service.setPairingRoutes({ lan: "http://192.168.1.20:3774" });
    const pairing = await service.pairPhone();
    expect(pairing.tunnel).toBe("https://botto.example.com");
    expect(pairing.routes).toEqual([
      { kind: "lan", origin: "http://192.168.1.20:3774" },
      { kind: "tailscale", problem: "missing" },
      { kind: "tunnel", origin: "https://botto.example.com" },
    ]);
    await service.setPairingTunnel("");
    service.setPairingRoutes({});
    expect((await service.pairPhone()).link).toBeUndefined();
    service.setEngine("stopped");
    await expect(rejection(service.pairPhone())).resolves.toMatchObject({ code: "unavailable" });
  });
});

describe("FakeBottoService paired phones (W13-F3)", () => {
  it("no phone until one scans a link, or one paired before", async () => {
    const service = new FakeBottoService({ now });
    await expect(service.hasPairedPhone()).resolves.toBe(false);
    await service.pairPhone();
    expect(service.phoneScans()).toBe(true);
    await expect(service.hasPairedPhone()).resolves.toBe(true);

    const other = new FakeBottoService({ now });
    other.pairedPhone();
    await expect(other.hasPairedPhone()).resolves.toBe(true);
    other.reset();
    await other.connect();
    await expect(other.hasPairedPhone()).resolves.toBe(false);
    await other.disconnect();
    await expect(other.hasPairedPhone()).rejects.toMatchObject({ code: "disconnected" });
  });
});
