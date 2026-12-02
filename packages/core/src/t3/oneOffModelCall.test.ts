import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { T3OneOffModelCalls } from "./oneOffModelCall.ts";
import { asObject, type Reply, type RpcClient } from "./wire.ts";

const numberRequest = {
  purpose: "fixture-number",
  prompt: "Return the fixture number.",
  output: {
    schema: { type: "object", properties: { value: { type: "integer" } }, required: ["value"] },
    decode: (value: unknown) => {
      const result = asObject(value)?.["value"];
      return typeof result === "number" && Number.isInteger(result) ? result : undefined;
    },
  },
};
const config = { environment: { capabilities: { sideChats: true } } };

function scriptedProvider(outcome: "reply" | "malformed" | "approval" | "missing" | "hold", humanMessage = false) {
  const children = new Map<string, string | undefined>();
  const titles = new Map<string, string>();
  let peak = 0;
  let response = outcome;
  const call = vi.fn(async (method: string, input: Record<string, unknown>) => {
    const id = String(input.threadId);
    if (method === "orchestration.dispatchCommand") {
      switch (input.type) {
        case "thread.fork":
          children.set(String(input.targetThreadId), undefined);
          titles.set(String(input.targetThreadId), String(input.title));
          peak = Math.max(peak, children.size);
          break;
        case "message.dispatch": children.set(id, String(input.messageId)); break;
        case "thread.delete": children.delete(id); break;
      }
      return { sequence: 1 };
    }
    if (method === "orchestration.getThreadProjection") {
      const messageId = children.get(id);
      return {
        thread: { id, title: titles.get(id), projectId: "project", archivedAt: null,
          lineage: { sideChat: true, parentThreadId: "parent-space" } },
        runtimeRequests: messageId && response === "approval" ? [{ id: "ask", status: "pending", kind: "file-read" }] : [],
        runs: messageId ? [{
          id: "result", userMessageId: messageId, status: response === "missing" ? "failed"
            : response === "hold" || response === "approval" ? "running" : "completed",
        }] : [],
        providerTurns: [],
        messages: messageId ? [
          { id: messageId, role: "user" },
          { role: "assistant", runId: "result", text: response === "malformed" ? "No JSON" : '{"value":42}' },
          ...(humanMessage ? [{ id: "human", role: "user" }] : []),
        ] : [],
      };
    }
    throw new Error(`Unexpected RPC ${method}`);
  });
  return {
    context: {
      rpc: { call } as unknown as Pick<RpcClient, "call">,
      projectId: "project", parentThreadId: "parent-space", config,
      model: { providerInstanceId: "claudeAgent", model: "claude-sonnet-5-5" },
    },
    commands: () => call.mock.calls.filter(([method]) => method === "orchestration.dispatchCommand").map(([, input]) => input),
    children,
    peak: () => peak,
    finish: () => { response = "reply"; },
  };
}

describe("one-off model calls", () => {
  it("decodes a reply from a fresh, restricted side chat and deletes it", async () => {
    const provider = scriptedProvider("reply");
    const calls = new T3OneOffModelCalls({ randomUUID: () => randomUUID().toUpperCase() });
    const result = await calls.run(provider.context, numberRequest);
    expect(result).toBe(42);
    const commands = provider.commands();
    const childId = commands[0]?.targetThreadId;
    expect(commands).toEqual([
      expect.objectContaining({ type: "thread.fork", sideChat: true, sourceThreadId: "parent-space", targetThreadId: childId }),
      expect.objectContaining({ type: "thread.runtime-mode.set", threadId: childId, runtimeMode: "approval-required" }),
      expect.objectContaining({ type: "thread.interaction-mode.set", threadId: childId, interactionMode: "plan" }),
      expect.objectContaining({ type: "message.dispatch", threadId: childId, freshContext: true,
        messageId: childId, modelSelection: { instanceId: "claudeAgent", model: "claude-sonnet-5-5" } }),
      expect.objectContaining({ type: "thread.delete", threadId: childId }),
    ]);
    expect(provider.children.size).toBe(0);
  });

  it("preserves the chat if a person submitted a message", async () => {
    const provider = scriptedProvider("reply", true);
    expect(await new T3OneOffModelCalls({ randomUUID }).run(provider.context, numberRequest)).toBe(42);
    expect(provider.children.size).toBe(1);
    expect(provider.commands().at(-1)?.type).toBe("message.dispatch");
  });

  it.each([
    ["malformed", "malformed"],
    ["missing", "providerUnavailable"],
    ["approval", "refused"],
    ["hold", "timeout"],
  ] as const)("cleans up after %s with a typed %s result", async (outcome, code) => {
    const provider = scriptedProvider(outcome);
    const request = outcome === "hold" ? { ...numberRequest, timeoutMs: 50 } : numberRequest;
    await expect(new T3OneOffModelCalls({ randomUUID }).run(provider.context, request)).rejects.toMatchObject({ code });
    await expect.poll(() => provider.children.size).toBe(0);
    const responses = provider.commands().filter(({ type }) => type === "runtime-request.respond");
    if (outcome === "approval") expect(responses).toEqual([expect.objectContaining({ requestId: "ask", decision: "decline" })]);
    else expect(responses).toEqual([]);
  });

  it("admits two live side chats and starts the rest when there is capacity", async () => {
    const provider = scriptedProvider("hold");
    const calls = new T3OneOffModelCalls({ randomUUID });
    const burst = Promise.all(Array.from({ length: 10 }, () => calls.run(provider.context, numberRequest)));
    await expect.poll(() => provider.children.size).toBe(2);
    provider.finish();
    expect(await burst).toEqual(Array(10).fill(42));
    expect(provider.peak()).toBe(2);
    expect(provider.children.size).toBe(0);
  });

  it("times out a queued call without opening a side chat for it", async () => {
    vi.useFakeTimers();
    try {
      const provider = scriptedProvider("hold");
      const calls = new T3OneOffModelCalls({ randomUUID });
      const active = Promise.all([
        calls.run(provider.context, numberRequest),
        calls.run(provider.context, numberRequest),
      ]);
      await vi.advanceTimersByTimeAsync(0);
      expect(provider.children.size).toBe(2);

      const queued = calls.run(provider.context, { ...numberRequest, timeoutMs: 50 });
      const timedOut = expect(queued).rejects.toMatchObject({ code: "timeout" });
      await vi.advanceTimersByTimeAsync(50);
      await timedOut;
      provider.finish();
      await vi.advanceTimersByTimeAsync(150);
      expect(await active).toEqual([42, 42]);
      expect(provider.commands().filter(({ type }) => type === "thread.fork")).toHaveLength(2);
      expect(provider.children.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes only expired, marked side chats in the current project on startup", async () => {
    const expired = "34123dd5-8e76-49b4-a1a9-c63395b21010";
    const original = "4d51ce48-9af0-4563-b840-f2d70a24d194";
    const otherProject = "896afce5-23bc-456e-873b-dd78c8b7d98e";
    const used = "ded37bde-c8fa-4edb-9ed8-9fe9cd641929";
    const shell = (id: string, projectId: string, title: string) => ({
      id, projectId, title, lineage: { sideChat: true },
    });
    const snapshot = {
      kind: "snapshot",
      snapshot: {
        threads: [
          shell(expired, "project", "Botto one-off: fixture-number [" + expired + "@1000000000000]"),
          shell(original, "project", "A person's side chat"),
          shell(otherProject, "other", "Botto one-off: fixture-number [" + otherProject + "@1000000000000]"),
          shell(used, "project", "Botto one-off: fixture-number [" + used + "@1000000000000]"),
        ],
      },
    };
    const call = vi.fn(async (method: string, input: Record<string, unknown>) => {
      if (method === "orchestration.getArchivedShellSnapshot") return { threads: [] };
      if (method === "orchestration.getThreadProjection") return {
        thread: snapshot.snapshot.threads.find(({ id }) => id === input.threadId),
        messages: input.threadId === used ? [{ id: "human", role: "user" }] : [],
        runs: [],
      };
      return { sequence: 1 };
    });
    await new T3OneOffModelCalls({ randomUUID }).sweep({
      rpc: { call } as unknown as Pick<RpcClient, "call">,
      projectId: "project",
      config,
    }, async () => snapshot as unknown as Reply<"orchestration.subscribeShell">, new AbortController().signal);
    expect(call.mock.calls.filter(([method]) => method === "orchestration.dispatchCommand")).toEqual([
      ["orchestration.dispatchCommand", expect.objectContaining({ type: "thread.delete", threadId: expired, onlyIfUnused: true })],
    ]);
  });

  it("stops waiting for a side chat lease when the service disconnects", async () => {
    vi.useFakeTimers();
    try {
      const leaseMs = 30_000;
      const id = "34123dd5-8e76-49b4-a1a9-c63395b21010";
      const title = "Botto one-off: fixture-number [" + id + "@" + (Date.now() + leaseMs) + "]";
      const snapshot = {
        kind: "snapshot",
        snapshot: { threads: [{ id, projectId: "project", title, lineage: { sideChat: true } }] },
      };
      const call = vi.fn(async () => ({ threads: [] }));
      const connection = new AbortController();
      const stopped = vi.fn();
      const sweep = new T3OneOffModelCalls({ randomUUID }).sweep({
        rpc: { call } as unknown as Pick<RpcClient, "call">,
        projectId: "project",
        config,
      }, async () => snapshot as unknown as Reply<"orchestration.subscribeShell">, connection.signal).then(stopped);
      await vi.advanceTimersByTimeAsync(0);
      expect(call).toHaveBeenCalledExactlyOnceWith("orchestration.getArchivedShellSnapshot", {});
      expect(stopped).not.toHaveBeenCalled();

      connection.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(stopped).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(leaseMs);
      await sweep;
      expect(call).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
