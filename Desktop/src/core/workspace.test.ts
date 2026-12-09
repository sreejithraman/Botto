import { afterEach, expect, test } from "vitest";

import type { BottoEvent, BottoService } from "@botto/core/contract";
import { chooseLook, decodeRecipe, mirrorV1, rollLook } from "@botto/core/domain";
import { EngineBottoService } from "./engineService.ts";
import { Http, type JsonObject, type Socket } from "@botto/core/t3";

const origin = "http://127.0.0.1:4100";
const environmentId = "workspace-test";
const projectId = "bot-project";
const workspaceRoot = "/tmp/botto-workspace-test";
const main = { id: "main", projectId, title: "Botto", status: "idle", archivedAt: null };
const codex = { id: "codex-gpt-5", providerInstanceId: "codex", providerName: "Codex", modelId: "gpt-5", label: "GPT-5" };
const manifest = { displayName: "Botto", description: "", mainThreadID: "main" };
const services: BottoService[] = [];
const rpcFailure = Symbol("RPC failure");

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.disconnect()));
});

async function connected(options: {
  fresh?: boolean;
  botFile?: JsonObject;
  workflowsEnabled?: () => boolean;
  respond?: (method: string, payload: JsonObject) => unknown;
  providerHomes?: Readonly<Record<string, string>>;
} = {}) {
  let pushShell: (item: JsonObject) => void = () => { throw new Error("No active Shell stream."); };
  const files = new Map<string, string>();
  if (!options.fresh) files.set("bot.json", JSON.stringify(options.botFile ?? manifest));
  const requests: { method: string; payload: JsonObject }[] = [];
  const http = new Http(async (url) => {
    const path = new URL(url).pathname;
    if (path === "/api/assets/test") return new Response("output bytes");
    const replies: Record<string, unknown> = {
      "/.well-known/t3/environment": { environmentId, orchestrationProtocolVersion: 2 },
      "/api/auth/websocket-ticket/rpc": { ticket: "test" },
      "/api/projects": { projects: [{ id: projectId, workspaceRoot, deletedAt: null }] },
    };
    return Response.json(replies[path] ?? {}, { status: path in replies ? 200 : 404 });
  });
  const openSocket = async (): Promise<Socket> => {
    const socket: Socket = {
      onMessage: null,
      onClose: null,
      close() {},
      send(raw) {
        const { _tag, id, tag: method, payload } = JSON.parse(raw);
        if (_tag !== "Request") return;
        requests.push({ method, payload });
        const push = (result: object) => queueMicrotask(() => socket.onMessage?.(JSON.stringify({ requestId: id, ...result })));
        const success = (value: unknown) => push({ _tag: "Exit", exit: { _tag: "Success", value } });
        const stream = (...values: unknown[]) => push({ _tag: "Chunk", values });
        const reply = options.respond?.(method, payload);
        if (reply === rpcFailure) {
          return push({ _tag: "Exit", exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: { _tag: "WriteFailed", message: "Could not write the file." } }] } });
        }
        if (reply !== undefined) {
          if (method.endsWith(".subscribe")) stream(reply);
          else success(reply);
          return;
        }
        const path = String(payload.relativePath);
        switch (method) {
          case "server.getConfig":
            return success({ environment: { environmentId }, settings: { workflowsEnabled: options.workflowsEnabled?.() ?? true, defaultModelSelection: { instanceId: "codex", model: "gpt-5" } }, providers: [] });
          case "orchestration.subscribeShell":
            pushShell = (item) => stream(item);
            return stream(
              { kind: "snapshot", snapshot: { projects: [{ id: projectId, workspaceRoot }], threads: options.fresh ? [] : [main] } },
              { kind: "synchronized" },
            );
          case "orchestration.subscribeThread":
            return stream(
              { kind: "snapshot", snapshotSequence: 1, projection: { thread: { id: payload["threadId"] }, messages: [] } },
              { kind: "synchronized" },
            );
          case "orchestration.getArchivedShellSnapshot":
            return success({ snapshotSequence: 1, threads: [] });
          case "orchestration.getThreadLinkMetadata":
            return success({ main: { projectId } });
          case "orchestration.dispatchCommand":
            return success({ sequence: 2 });
          case "projects.readFile":
            return success(files.has(path) ? { exists: true, contents: files.get(path) } : { exists: false });
          case "projects.writeFile":
            files.set(path, String(payload.contents));
            return success({ relativePath: path });
          case "projects.listEntries":
            return success({ entries: [] });
          default:
            throw new Error(`Unexpected RPC: ${method}`);
        }
      },
    };
    return socket;
  };
  const service: BottoService = new EngineBottoService({
    access: { origin, pair: async () => { throw new Error("Pairing should be saved"); } },
    credentials: {
      load: async () => JSON.stringify({ environmentID: environmentId, accessToken: "token", projectID: projectId, workspaceRoot }),
      async save() {},
      async clear() {},
    },
    http,
    openSocket,
    reconnectDelaysMs: [],
    ...(options.providerHomes ? { providerHomes: options.providerHomes } : {}),
  });
  services.push(service);
  await service.connect();
  return { service, files, requests, pushShell: (item: JsonObject) => pushShell(item) };
}

test("bootstraps a fresh workspace with Botto's personality, memory, and host instructions", async () => {
  const { service, files } = await connected({ fresh: true });
  expect((await service.snapshot()).bot?.name).toBe("Botto");
  expect(files.get("SOUL.md")).toBe("# Soul\n\nBe a thoughtful, clear collaborator.\n");
  expect(files.get("MEMORY.md")).toBe("# Memory\n\nKeep durable decisions and useful context here.\n");
  expect(files.get("AGENTS.md")).toContain("You are Botto, one person's companion.");
  expect(files.get("CLAUDE.md")).toBe(files.get("AGENTS.md"));
});

test("reads the brain and a skill through the bot workspace", async () => {
  const { service, files } = await connected({
    respond(method, payload) {
      if (method === "projects.listEntries") {
        return {
          entries: payload["directoryPath"] === "skills"
            ? [{ path: "skills/zebra.md", kind: "file" }, { path: "skills/garden", kind: "directory" }]
            : [{ path: "skills", kind: "directory" }],
        };
      }
    },
  });
  files.set("SOUL.md", "A curious collaborator");
  files.set("MEMORY.md", "Garden decisions");
  files.set("skills/zebra.md", "Check the notes first");
  expect(await service.loadBrain()).toEqual({
    workspaceRoot,
    soulMarkdown: "A curious collaborator",
    memoryMarkdown: "Garden decisions",
    skills: ["skills/garden", "skills/zebra.md"],
  });
  expect(await service.readSkill("skills/zebra.md")).toBe("Check the notes first");
});

test.each([
  ["personality", "saveSoul", "SOUL.md"],
  ["memory", "saveMemory", "MEMORY.md"],
] as const)("saves %s and reports the host text when it has changed", async (_, save, path) => {
  const { service, files } = await connected();
  files.set(path, "Previous");
  await service[save]("Edited", { expected: "Previous" });
  expect(files.get(path)).toBe("Edited");

  files.set(path, "Changed on the host");
  await expect(service[save]("Another edit", { expected: "Edited" })).rejects.toMatchObject({
    code: "conflict",
    currentText: "Changed on the host",
  });
  expect(files.get(path)).toBe("Changed on the host");
});

test("sets up the bot and Main Space together, and later renames only the bot", async () => {
  const { service, files, requests } = await connected();
  const look = chooseLook(undefined, { shape: "mug", color: "#ff6a1a" });
  expect(await service.setUpBot({ name: " Pip ", look })).toMatchObject({
    name: "Pip", look, lookRevision: 1,
  });
  expect(files.get("AGENTS.md")).toContain("You are Pip, one person's companion.");
  expect(files.get("CLAUDE.md")).toBe(files.get("AGENTS.md"));
  expect(JSON.parse(files.get("bot.json")!)).toMatchObject({
    displayName: "Pip", mainThreadID: "main", look, avatar: mirrorV1(look, look.definition!),
  });

  expect(await service.renameBot("Pippa")).toMatchObject({ name: "Pippa" });
  expect(files.get("AGENTS.md")).toContain("You are Pippa, one person's companion.");
  expect(requests.filter(({ payload }) => payload["type"] === "thread.metadata.update")).toMatchObject([
    { payload: { threadId: "main", title: "Pip" } },
  ]);
});

test("picks up another client's setup when its first Space update contains a message", async () => {
  const { service, files, pushShell } = await connected();
  const avatar = { shape: "circle", color: "hsl(180 68% 58%)", custom: true, imageKind: "shape" };
  files.set("bot.json", JSON.stringify({ ...manifest, displayName: "Pip", avatar }));
  pushShell({
    kind: "thread.updated",
    thread: { ...main, title: "Pip", latestUserMessageAt: "2026-12-01T08:00:00.000Z" },
  });
  await expect.poll(async () => (await service.snapshot()).bot).toMatchObject({ name: "Pip", look: { shape: "egg", color: "#14b3a5", origin: "migrated" } });
});

test("a fresh Botto can be read repeatedly before setup without writing a look", async () => {
  const { service, requests, files } = await connected();
  await service.loadBrain();
  await service.loadBrain();
  expect((await service.snapshot()).bot?.look).toBeUndefined();
  expect(JSON.parse(files.get("bot.json")!)).toEqual(manifest);
  expect(requests.filter(({ method, payload }) => method === "projects.writeFile" && payload.relativePath === "bot.json")).toEqual([]);
});

test("connecting migrates a legacy bot once and writes its v1 mirror", async () => {
  const { service, files, requests } = await connected({ botFile: {
    ...manifest, avatar: { shape: "squircle", color: "hsl(180 68% 58%)", custom: true, expression: "happy" },
  } });
  await service.loadBrain();
  const file = JSON.parse(files.get("bot.json")!);
  expect(file.look).toMatchObject({ shape: "bot", color: "#14b3a5", origin: "migrated", mood: "happy" });
  expect(file.avatar).toEqual({ ...mirrorV1(file.look, file.look.definition), expression: "happy" });
  expect(decodeRecipe(file.avatar.shape)).toEqual(file.look.definition);
  expect(requests.filter(({ method, payload }) => method === "projects.writeFile" && payload.relativePath === "bot.json")).toHaveLength(1);
});

test("the first message puts a default-named bot past setup", async () => {
  const { service, files, pushShell } = await connected();
  pushShell({ kind: "thread.updated", thread: { ...main, latestUserMessageAt: "2026-12-01T08:00:00.000Z" } });
  await expect.poll(() => JSON.parse(files.get("bot.json")!).look?.origin).toBe("random");
  const look = (await service.snapshot()).bot!.look!;
  expect(JSON.parse(files.get("bot.json")!).avatar).toEqual(mirrorV1(look, look.definition!));
});

test("migration rechecks the source inside the manifest edit", async () => {
  const old = { ...manifest, displayName: "Former name", avatar: { shape: "circle", custom: true } };
  let reads = 0;
  const { service, requests } = await connected({
    respond(method, payload) {
      if (method === "projects.readFile" && payload.relativePath === "bot.json") {
        return { exists: true, contents: JSON.stringify(++reads === 1 ? old : manifest) };
      }
    },
  });
  expect((await service.snapshot()).bot).toMatchObject({ name: "Botto", lookRevision: 0 });
  expect((await service.snapshot()).bot?.look).toBeUndefined();
  expect(requests.filter(({ method, payload }) => method === "projects.writeFile" && payload.relativePath === "bot.json")).toEqual([]);
});

test("a read-only bot tries migration once until its source changes", async () => {
  let attempts = 0;
  const { service, files } = await connected({
    botFile: { ...manifest, displayName: "Pip" },
    respond(method, payload) {
      if (method === "projects.writeFile" && payload.relativePath === "bot.json") {
        attempts++;
        return rpcFailure;
      }
    },
  });
  await service.loadBrain();
  await service.loadBrain();
  expect((await service.snapshot()).bot?.look).toBeUndefined();
  expect(attempts).toBe(1);
  files.set("bot.json", JSON.stringify({ ...manifest, displayName: "Pippa" }));
  await service.loadBrain();
  expect(attempts).toBe(2);
});

test.each(["look", "avatar"] as const)("setLook refreshes after a competing %s edit", async (key) => {
  const look = chooseLook(undefined, { shape: "mug", texture: "flat" });
  const original = { ...manifest, look, avatar: mirrorV1(look, look.definition!) };
  const { service, files } = await connected({ botFile: original });
  const other = chooseLook(look, { shape: "cat" });
  const changed = { ...original, [key]: key === "look" ? other : { ...original.avatar, expression: "happy" } };
  files.set("bot.json", JSON.stringify(changed));
  await expect(service.setLook(chooseLook(look, { texture: "neon" }))).rejects.toMatchObject({ code: "conflict" });
  expect((await service.snapshot()).bot?.look).toEqual(changed.look);
  expect(JSON.parse(files.get("bot.json")!)).toEqual(changed);
});

test("another device's saved setup wins", async () => {
  const { service, files } = await connected();
  const other = rollLook();
  const changed = { ...manifest, look: other, avatar: mirrorV1(other, other.definition!) };
  files.set("bot.json", JSON.stringify(changed));
  expect(await service.setUpBot({ name: "Juno", look: rollLook() })).toMatchObject({ name: "Botto", look: other });
  expect(JSON.parse(files.get("bot.json")!)).toEqual(changed);
});

test("refreshes providers and reports a missing installation", async () => {
  const { service, requests } = await connected({
    respond(method) {
      if (method === "server.refreshProviders") {
        return { providers: [{ instanceId: "codex", driver: "codex", enabled: true, installed: false, models: [] }] };
      }
    },
  });
  expect(await service.checkProviders()).toEqual([{ id: "codex", driver: "codex", state: "notInstalled" }]);
  expect(requests.some(({ method }) => method === "server.refreshProviders")).toBe(true);
});

test("names each provider's sign-in home: the host's, unless T3's settings set one (W139)", async () => {
  const { service } = await connected({
    providerHomes: { claudeAgent: "/data/providers/claude", codex: "/data/providers/codex" },
    respond(method) {
      if (method === "server.refreshProviders") {
        return { providers: [
          { instanceId: "claudeAgent", driver: "claudeAgent", enabled: true, installed: true, auth: { status: "unauthenticated" }, models: [] },
          { instanceId: "codex", driver: "codex", enabled: true, installed: true, auth: { status: "unauthenticated" }, models: [] },
        ] };
      }
      if (method === "server.getConfig") {
        return { environment: { environmentId }, providers: [], settings: {
          providerInstances: { codex: { driver: "codex", config: { shadowHomePath: "/Users/a/.codex-botto" } } },
        } };
      }
    },
  });
  expect((await service.checkProviders()).map((provider) => provider.home)).toEqual(["/data/providers/claude", "/Users/a/.codex-botto"]);
});

test("a check names the home T3's settings give now, not the ones read when Botto connected (W139)", async () => {
  let homePath = "/Users/a/.claude-old";
  const { service } = await connected({
    providerHomes: { claudeAgent: "/data/providers/claude" },
    respond(method) {
      if (method === "server.refreshProviders") {
        return { providers: [{ instanceId: "claudeAgent", driver: "claudeAgent", enabled: true, installed: true, auth: { status: "unauthenticated" }, models: [] }] };
      }
      if (method === "server.getConfig") {
        return { environment: { environmentId }, providers: [], settings: {
          providerInstances: { claudeAgent: { driver: "claudeAgent", config: { homePath } } },
        } };
      }
    },
  });
  expect((await service.checkProviders())[0]?.home).toBe("/Users/a/.claude-old");
  homePath = "/Users/a/.claude-new";
  expect((await service.checkProviders())[0]?.home).toBe("/Users/a/.claude-new");
});

test("persists the bot's default model in bot.json and restores automatic", async () => {
  const { service, files } = await connected();
  const ref = { providerInstanceId: "codex", model: "gpt-5" };
  expect((await service.setDefaultModel(codex)).defaultModel).toEqual(ref);
  expect((await service.snapshot()).bot?.defaultModel).toEqual(ref);
  expect(JSON.parse(files.get("bot.json")!)).toEqual({ ...manifest, providerInstanceID: "codex", model: "gpt-5" });
  expect((await service.setDefaultModel(null)).defaultModel).toBeUndefined();
  expect(JSON.parse(files.get("bot.json")!)).toEqual(manifest);
});

test("repairs both provider instructions after a rename only wrote one", async () => {
  let failClaudeWrite = false;
  const { service, files } = await connected({
    respond(method, payload) {
      if (failClaudeWrite && method === "projects.writeFile" && payload["relativePath"] === "CLAUDE.md") {
        failClaudeWrite = false;
        return rpcFailure;
      }
    },
  });
  const original = files.get("AGENTS.md");
  failClaudeWrite = true;
  await expect(service.renameBot("Pip")).rejects.toMatchObject({ code: "failed" });
  expect(files.get("AGENTS.md")).toContain("You are Pip");
  expect(files.get("CLAUDE.md")).toBe(original);
  expect(JSON.parse(files.get("bot.json")!)).toEqual(manifest);

  await service.setDefaultModel(codex);
  expect(files.get("AGENTS.md")).toBe(original);
  expect(files.get("CLAUDE.md")).toBe(original);
});

test("lists nested outputs and downloads the selected file as a workspace asset", async () => {
  const output = { name: "notes.md", relativePath: "outputs/trip/notes.md", mimeType: "text/markdown" };
  const { service, requests } = await connected({
    respond(method, payload) {
      if (method === "assets.createUrl") return { relativeUrl: "/api/assets/test" };
      if (method !== "projects.listEntries") return;
      switch (payload["directoryPath"]) {
        case "outputs/trip": return { entries: [{ path: output.relativePath, kind: "file" }] };
        case "outputs": return { entries: [{ path: "outputs/trip", kind: "directory" }] };
        default: return { entries: [{ path: "outputs", kind: "directory" }] };
      }
    },
  });
  expect(await service.listOutputs()).toEqual([output]);
  expect(await service.downloadOutput(output.relativePath)).toEqual({
    name: output.name,
    mimeType: output.mimeType,
    data: new TextEncoder().encode("output bytes"),
  });
  expect(requests.find(({ method }) => method === "assets.createUrl")?.payload["resource"]).toEqual({
    _tag: "draft-workspace-file", cwd: workspaceRoot, path: output.relativePath, disposition: "attachment",
  });
});

test("creates a scheduled routine in its own Space, disables it, enables it, and deletes it", async () => {
  let task: JsonObject | undefined;
  const { service } = await connected({
    respond(method, payload) {
      switch (method) {
        case "scheduledTasks.subscribe":
          return {
            tasks: [
              { id: "other", projectId: "other-project" },
              ...(task ? [{ ...task, schedule: { type: "fixed_time", timeOfDay: "8:00", weekdays: [1, 4] } }] : []),
            ],
          };
        case "scheduledTasks.upsert":
          task = { ...payload, id: "garden", nextRunAt: "2026-12-01T08:00:00.000Z", lastRunAt: null };
          return { task };
        case "scheduledTasks.setEnabled":
          task = { ...task, enabled: payload["enabled"] };
          return { task };
        case "scheduledTasks.delete":
          task = undefined;
          return { id: payload["id"] };
      }
    },
  });
  const schedule = { hour: 8, minute: 0, days: [1, 4] };
  const routine = await service.createRoutine({ name: "Garden", prompt: "Check the plants", schedule });
  expect(routine).toMatchObject({
    id: "garden", name: "Garden", prompt: "Check the plants", schedule, enabled: true, nextRunAt: "2026-12-01T08:00:00.000Z",
  });
  expect((await service.snapshot()).spaces.find((space) => space.id === routine.spaceId)?.title).toBe("Garden");
  expect(await service.listRoutines()).toEqual([routine]);
  await service.setRoutineEnabled(routine.id, false);
  expect(await service.listRoutines()).toEqual([{ ...routine, enabled: false }]);
  await service.setRoutineEnabled(routine.id, true);
  expect(await service.listRoutines()).toEqual([routine]);
  await service.deleteRoutine(routine.id);
  expect(await service.listRoutines()).toEqual([]);
});

test("schedules a routine to continue an existing Space without creating a Space", async () => {
  const { service, requests, pushShell } = await connected({
    respond(method, payload) {
      if (method === "scheduledTasks.upsert") return { task: { ...payload, id: "garden-brief" } };
    },
  });
  pushShell({ kind: "thread.updated", thread: { ...main, id: "garden", title: "Garden" } });
  await expect.poll(async () => (await service.snapshot()).spaces.map((space) => space.id)).toContain("garden");
  const spaces = (await service.snapshot()).spaces;

  const routine = await service.createRoutine({
    name: "Garden brief", prompt: "Check the plants", schedule: { hour: 8, minute: 0, days: [1] }, spaceId: "garden",
  });

  expect(routine.spaceId).toBe("garden");
  expect(requests).toContainEqual({
    method: "scheduledTasks.upsert",
    payload: expect.objectContaining({ projectId, threadId: "garden", threadMode: "continue" }),
  });
  expect((await service.snapshot()).spaces).toEqual(spaces);
});

test("rejects an unavailable routine Space before making any mutations", async () => {
  const { service, requests, pushShell } = await connected({
    respond(method, payload) {
      if (method === "scheduledTasks.upsert") return { task: { ...payload, id: "garden-brief" } };
    },
  });
  const garden = { ...main, id: "garden", title: "Garden" };
  const readGarden = async () => (await service.snapshot()).spaces.find((space) => space.id === garden.id);
  pushShell({ kind: "thread.updated", thread: garden });
  await expect.poll(readGarden).toMatchObject({ isArchived: false });
  pushShell({ kind: "thread.updated", thread: { ...garden, archivedAt: "2026-12-01T08:00:00.000Z" } });
  await expect.poll(readGarden).toMatchObject({ isArchived: true });
  await expect(service.createRoutine({
    name: "Garden brief", prompt: "Check the plants", schedule: { hour: 8, minute: 0, days: [1] }, spaceId: "garden",
  })).rejects.toMatchObject({ code: "notFound" });
  expect(requests.some(({ method }) => method === "scheduledTasks.upsert" || method === "orchestration.dispatchCommand")).toBe(false);
});

const workflowInput = {
  name: "Read the plan",
  prompt: "Read the garden notes.",
  schedule: { hour: 9, minute: 15, days: [3] },
  spaceId: "main",
};

async function workflowHost(workflowsEnabled?: () => boolean) {
  const definitions = new Map<string, JsonObject>();
  const runs: JsonObject[] = [];
  const questions: JsonObject[] = [];
  const connection = await connected({
    ...(workflowsEnabled ? { workflowsEnabled } : {}),
    respond(method, payload) {
      switch (method) {
        case "workflows.getDefinition":
          return { single: false, files: [...definitions.values()] };
        case "workflows.saveDefinition": {
          const name = String(payload["name"]);
          const source = String(payload["source"]);
          const version = Number(/version <= (\d+)/.exec(source)?.[1]);
          const workflows = Array.from({ length: version }, (_, index) => `${name.replace(/\.ts$/, "")}@${index + 1}`);
          definitions.set(name, { name, source, workflows, problems: [] });
          return { changed: true };
        }
        case "workflows.deleteDefinition":
          return { changed: definitions.delete(String(payload["name"])) };
        case "workflows.subscribe":
          return { runs, questions };
        case "workflows.answer":
          questions.splice(0, 1);
          return null;
      }
    },
  });
  return { ...connection, definitions, runs, questions };
}

test("proposes, turns on and deletes a workflow routine", async () => {
  const { service, definitions } = await workflowHost();
  const proposal = await service.proposeWorkflowRoutine(workflowInput);
  expect(proposal).toMatchObject(workflowInput);
  expect(await service.listWorkflowRoutines()).toEqual([]);
  await service.disconnect();
  await service.connect();
  const active = await service.turnOnWorkflowRoutine(proposal);
  expect(active).toEqual({ id: proposal.id, proposal, enabled: true, version: 1 });
  expect(await service.listWorkflowRoutines()).toEqual([active]);
  expect([...definitions.values()][0]?.["source"]).toContain('if (Option.isNone(answer) || answer.value.choice !== "Run") return "Skipped"');
  await service.deleteWorkflowRoutine(active);
  expect(await service.listWorkflowRoutines()).toEqual([]);
});

test("rejects deletion from the active snapshot once the workflow routine is paused", async () => {
  const { service } = await workflowHost();
  const active = await service.turnOnWorkflowRoutine(await service.proposeWorkflowRoutine(workflowInput));
  const paused = await service.setWorkflowRoutineEnabled(active, false);
  expect(paused).toEqual({ ...active, enabled: false, version: 2 });
  expect(await service.setWorkflowRoutineEnabled(active, false)).toEqual(paused);
  await expect(service.deleteWorkflowRoutine(active)).rejects.toMatchObject({ code: "failed" });
  expect(await service.listWorkflowRoutines()).toEqual([paused]);
  await service.deleteWorkflowRoutine(paused);
  await service.deleteWorkflowRoutine(paused);
  expect(await service.listWorkflowRoutines()).toEqual([]);
});

test("shows a workflow run asking in the selected Space and answers its current question", async () => {
  let workflowsEnabled = true;
  const { service, requests, runs, questions, pushShell } = await workflowHost(() => workflowsEnabled);
  const { id } = await service.turnOnWorkflowRoutine(await service.proposeWorkflowRoutine(workflowInput));
  runs.push({ runId: "run-1", workflow: `botto-routine-${id.toLowerCase()}`, version: 1 });
  const title = "Run “Read the plan” in this Space?";
  questions.push({ runId: "run-1", name: "run-routine", request: { title, choices: ["Run", "Skip"], data: { threadId: "main" } } });

  const question = { routineId: id, runId: "run-1", title, choices: ["Run", "Skip"] };
  const activity = [{ id: "run-1", routineName: workflowInput.name, question }];
  const events: BottoEvent[] = [];
  const unsubscribe = service.subscribe((event) => events.push(event));
  try {
    workflowsEnabled = false;
    await service.listModels();
    await service.selectSpace("main");
    expect(requests.some(({ method }) => method === "workflows.subscribe")).toBe(false);
    workflowsEnabled = true;
    await service.listModels();
    await expect.poll(() => events.find((event) => event.type === "workflowRoutineActivity")).toEqual({
      type: "workflowRoutineActivity", spaceId: "main", activity,
    });
    expect(await service.listWorkflowRoutineActivity("main")).toEqual(activity);

    pushShell({ kind: "thread.updated", thread: { ...main, archivedAt: "2026-12-01T08:00:00.000Z" } });
    await expect.poll(() => events.at(-1)).toEqual({ type: "workflowRoutineActivity", spaceId: "main", activity: [] });
    pushShell({ kind: "thread.updated", thread: main });
    await expect.poll(() => events.at(-1)).toEqual({ type: "workflowRoutineActivity", spaceId: "main", activity });

    await service.answerWorkflowRoutineQuestion(question, "Skip");
    expect(requests.find(({ method }) => method === "workflows.answer")?.payload).toEqual({
      runId: "run-1", name: "run-routine", choice: "Skip",
    });
    expect(await service.listWorkflowRoutineActivity("main")).toEqual([]);
    workflowsEnabled = false;
    await service.listModels();
    expect(events.at(-1)).toEqual({ type: "workflowRoutineActivity", spaceId: "main", activity: [] });
  } finally {
    unsubscribe();
  }
});
