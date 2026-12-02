import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { EngineBottoService } from "../../src/core/engineService.ts";
import { T3OneOffModelCalls } from "../../src/core/oneOffModelCall.ts";
import { fetchWithTimeout, openSocket } from "../../src/core/network.ts";
import { asObject, Http, pairingCode, RpcClient } from "@botto/core/t3";
import { supervisedAccess, supervisedEngine } from "../../src/main/engine/service.ts";
import { engineSandbox, MemoryCredentials, startDisposableEngine } from "./disposableEngine.ts";

const execute = promisify(execFile);
const quote = (value: string) => "'" + value.replaceAll("'", "'\\" + "''") + "'";

test("scripted one-off model calls, archive during cleanup, and restore during sweep on the pinned T3 engine", { timeout: 90_000 }, async () => {
  const sandbox = await engineSandbox();
  const engine = await startDisposableEngine(sandbox);
  const drawing = new T3OneOffModelCalls();
  const cleanupReady = Promise.withResolvers<void>();
  const releaseCleanup = Promise.withResolvers<void>();
  const sweepReady = Promise.withResolvers<void>();
  const releaseSweep = Promise.withResolvers<void>();
  let heldChild: string | undefined;
  let sweptChild: string | undefined;
  let archiveDispatches = 0;
  let restoreDispatches = 0;
  const desktop = new EngineBottoService({
    access: supervisedAccess(engine.supervisor), engine: supervisedEngine(engine.supervisor),
    credentials: new MemoryCredentials(), workspaceRoot: engine.workspaceRoot,
    oneOffModelCalls: {
      sweep(context, first, signal) {
        return drawing.sweep({
          ...context,
          rpc: {
            async call(method, payload) {
              const command = asObject(payload);
              if (method === "orchestration.dispatchCommand" && command?.["type"] === "thread.delete"
                  && command["threadId"] === sweptChild) {
                sweepReady.resolve();
                await releaseSweep.promise;
              }
              return context.rpc.call(method, payload);
            },
          },
        }, first, signal);
      },
      run(context, request) {
        if (!request.prompt.includes("FIXTURE_HOLD_ARCHIVE")) return drawing.run(context, request);
        return drawing.run({
          ...context,
          rpc: {
            async call(method, payload) {
              const command = asObject(payload);
              if (method === "orchestration.dispatchCommand" && command?.["type"] === "thread.delete"
                  && command["threadId"] === heldChild) {
                cleanupReady.resolve();
                await releaseCleanup.promise;
              }
              return context.rpc.call(method, payload);
            },
          },
        }, { ...request, timeoutMs: 3_000 });
      },
    },
  });
  const archiver = new EngineBottoService({
    access: supervisedAccess(engine.supervisor), engine: supervisedEngine(engine.supervisor),
    credentials: new MemoryCredentials(), workspaceRoot: engine.workspaceRoot,
    async openSocket(origin, ticket) {
      const socket = await openSocket(origin, ticket);
      const send = socket.send.bind(socket);
      socket.send = (frame) => {
        send(frame);
        const command = asObject(JSON.parse(frame).payload);
        if (command?.["type"] === "thread.archive") {
          archiveDispatches += 1;
          // Let the archive read its cascade while the drawing cleanup is ready to delete.
          void delay(1).then(releaseCleanup.resolve);
        }
        if (command?.["type"] === "thread.unarchive") {
          restoreDispatches += 1;
          void delay(1).then(releaseSweep.resolve);
        }
      };
      return socket;
    },
  });
  let rpc: RpcClient | undefined;
  try {
    const provider = join(sandbox.baseDir, "codex-fixture");
    const log = join(sandbox.baseDir, "fixture-approval.log");
    const script = fileURLToPath(new URL("./fixtures/oneOffModelProvider.mjs", import.meta.url));
    await writeFile(provider, "#!/bin/sh\nexec " + [process.execPath, script, log].map(quote).join(" ") + ' "$@"\n', { mode: 0o700 });

    const http = new Http(fetchWithTimeout);
    const token = await http.exchange(engine.origin, pairingCode(await engine.pair()) ?? "", "Botto one-off fixture");
    const paired = new RpcClient(await openSocket(engine.origin, await http.socketTicket(engine.origin, token)));
    rpc = paired;
    const model = { providerInstanceId: "codex", model: "gpt-5.6-sol" };
    await paired.call("server.updateSettings", {
      patch: {
        providerInstances: { codex: { driver: "codex", enabled: true, config: { binaryPath: provider } } },
        defaultModelSelection: { instanceId: model.providerInstanceId, model: model.model },
      },
    } as never);
    // The settings write can precede the provider probe on a loaded runner.
    const { providers } = await paired.call("server.refreshProviders", {});
    expect(providers.find((row) => row.instanceId === "codex")).toMatchObject({ installed: true, status: "ready" });
    await desktop.connect();
    const snapshot = await desktop.snapshot();
    const projectId = snapshot.bot!.id;
    const parent = snapshot.spaces.find((space) => space.isMain)!;
    const calls = new T3OneOffModelCalls();
    const config = await paired.call("server.getConfig", {});
    const context = { rpc: paired, projectId, parentThreadId: parent.id, config, model };
    const family = () => paired.call("orchestration.getThreadFamily", { threadId: parent.id } as never);
    const hidden = async () => (await family()).threads.filter((shell) => shell.lineage.sideChat === true);
    const fixture = (prompt: string, timeoutMs = 10_000) => ({
      purpose: "fixture-number", prompt, timeoutMs,
      output: {
        schema: { type: "object", properties: { value: { type: "integer" } }, required: ["value"] },
        decode: (value: unknown) => {
          const result = asObject(value)?.["value"];
          return typeof result === "number" ? result : undefined;
        },
      },
    });
    expect(await calls.run(context, fixture("Return a number."))).toBe(42);
    expect(await hidden()).toEqual([]);
    expect(await calls.run(context, fixture("FIXTURE_PROPOSED_PLAN"))).toBe(42);
    expect(await hidden()).toEqual([]);
    await expect(calls.run(context, fixture("FIXTURE_MALFORMED"))).rejects.toMatchObject({ code: "malformed" });
    expect(await hidden()).toEqual([]);

    const approval = calls.run(context, fixture("FIXTURE_APPROVAL"));
    await expect(approval).rejects.toMatchObject({ code: "refused" });
    expect(await hidden()).toEqual([]);
    const answer = JSON.parse((await readFile(log, "utf8")).trim());
    expect(answer.decision).toBe("decline");

    const slow = calls.run(context, fixture("FIXTURE_HOLD", 3_000));
    const timedOut = expect(slow).rejects.toMatchObject({ code: "timeout" });
    await expect.poll(async () => (await hidden()).length).toBe(1);
    const childId = (await hidden())[0]!.id;
    expect((await desktop.snapshot()).spaces.some((space) => space.id === childId)).toBe(false);
    const { stdout } = await execute(engine.wrapper, ["thread", "list", "--base-dir", engine.baseDir, "--project", projectId, "--json"]);
    expect((JSON.parse(stdout) as { threadId: string }[]).some((thread) => thread.threadId === childId)).toBe(false);
    await timedOut;
    await expect.poll(async () => (await hidden()).length).toBe(0);

    const empty = randomUUID();
    const used = randomUUID();
    for (const threadId of [empty, used]) {
      await paired.call("orchestration.dispatchCommand", {
        type: "thread.fork", commandId: randomUUID(), createdBy: "user", creationSource: "mobile",
        sourceThreadId: parent.id, targetThreadId: threadId, sideChat: true,
        sourcePoint: { type: "latest_stable" }, title: "Botto one-off: fixture-number [" + threadId + "@1000000000000]",
      } as never);
    }
    const humanMessage = randomUUID();
    await paired.call("orchestration.dispatchCommand", {
      type: "message.dispatch", commandId: randomUUID(), threadId: used, messageId: humanMessage,
      text: "A person wrote in this side chat.", attachments: [], dispatchMode: { type: "start_immediately" },
      createdBy: "user", creationSource: "web",
    } as never);
    expect((await hidden()).map((row) => row.id)).toEqual(expect.arrayContaining([empty, used]));

    await desktop.disconnect();
    await desktop.connect();
    await expect.poll(async () => (await hidden()).map((row) => row.id), { timeout: 5_000 }).toEqual([used]);
    const kept = await paired.call("orchestration.getThreadProjection", { threadId: used } as never);
    expect(kept.messages).toEqual(expect.arrayContaining([expect.objectContaining({ id: humanMessage, role: "user" })]));

    const newSpace = await desktop.createSpace({ title: "Garden test" });
    await expect.poll(async () => (await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.icon?.origin,
      { timeout: 15_000 }).toBe("auto");
    await desktop.redrawSpaceIcon(newSpace.id, "A seed tray");
    expect((await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.icon?.prompt).toBe("A seed tray");
    await expect(desktop.redrawSpaceIcon(newSpace.id, "FIXTURE_BAD_SVG")).rejects.toMatchObject({ code: "invalid" });
    expect((await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.icon?.prompt).toBe("A seed tray");
    await desktop.setSpaceIcon(newSpace.id, null);
    expect((await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.icon).toBeUndefined();

    await archiver.connect();
    const draw = desktop.redrawSpaceIcon(newSpace.id, "FIXTURE_HOLD_ARCHIVE").catch((error: unknown) => error);
    const spaceSideChats = async () => (await paired.call("orchestration.getThreadFamily", { threadId: newSpace.id } as never))
      .threads.filter((thread) => thread.lineage.sideChat === true);
    await expect.poll(async () => (await spaceSideChats()).length).toBe(1);
    heldChild = (await spaceSideChats())[0]!.id;
    await expect.poll(async () => (await paired.call("orchestration.getThreadProjection", { threadId: heldChild } as never))
      .runs.some((run) => run.status === "running")).toBe(true);
    // Give archive sibling chats to inspect after it reads the drawing child.
    const leftover = randomUUID();
    for (let index = 0; index < 24; index++) {
      await paired.call("orchestration.dispatchCommand", {
        type: "thread.fork", commandId: randomUUID(), createdBy: "user", creationSource: "web",
        sourceThreadId: newSpace.id, targetThreadId: index === 0 ? leftover : randomUUID(), sideChat: true,
        sourcePoint: { type: "latest_stable" }, title: "Archive race fixture " + index,
      } as never);
    }
    await expect.poll(() => Promise.race([cleanupReady.promise.then(() => true), delay(50, false)]),
      { timeout: 5_000 }).toBe(true);
    await archiver.setSpaceArchived(newSpace.id, true);
    expect(await draw).toMatchObject({ message: expect.stringMatching(/too long|timed out/i) });
    await expect.poll(async () => (await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.isArchived).toBe(true);
    await expect.poll(async () => (await spaceSideChats()).map((thread) => thread.id)).not.toContain(heldChild);

    // Mark the oldest surviving sibling as an expired drawing chat. Both the
    // Space and this chat were archived in the same cascade.
    await paired.call("orchestration.dispatchCommand", {
      type: "thread.metadata.update", commandId: randomUUID(), threadId: leftover,
      title: "Botto one-off: space-icon [" + leftover + "@1000000000000]",
    } as never);
    const archived = await paired.call("orchestration.getArchivedShellSnapshot", {});
    expect(archived.threads.find((thread) => thread.id === leftover)?.archivedAt).toBeTruthy();
    sweptChild = leftover;
    await desktop.disconnect();
    await desktop.connect();
    await expect.poll(() => Promise.race([sweepReady.promise.then(() => true), delay(50, false)]),
      { timeout: 5_000 }).toBe(true);
    await archiver.setSpaceArchived(newSpace.id, false);
    await expect.poll(async () => (await desktop.snapshot()).spaces.find((space) => space.id === newSpace.id)?.isArchived).toBe(false);
    await expect.poll(async () => (await spaceSideChats()).map((thread) => thread.id)).not.toContain(leftover);
    console.log("Pinned engine proof on port " + engine.port + ": decoded reply, malformed reply, denial, timeout, sweep and Space icon flow. "
      + "Archived during cleanup in " + archiveDispatches + " dispatches. Restored during sweep in " + restoreDispatches + " dispatches.");
  } finally {
    releaseCleanup.resolve();
    releaseSweep.resolve();
    rpc?.close();
    await archiver.disconnect();
    await desktop.disconnect();
    await engine.stop();
    sandbox.remove();
  }
});
