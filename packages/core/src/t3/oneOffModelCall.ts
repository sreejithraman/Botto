import type { ModelRef } from "../contract/model.ts";
import { OneOffModelCallError, type OneOffModelCalling, type OneOffModelRequest } from "../contract/oneOffModelCall.ts";
import { approvalKinds } from "../domain/projection.ts";
import type { Platform } from "../platform.ts";
import { runtime, type AbortSignal } from "../runtime.ts";
import { asObject, type Command, type JsonObject, type ModelSelection, type Payload, type Reply, type RpcClient } from "./wire.ts";

interface HostContext {
  readonly rpc: Pick<RpcClient, "call">;
  readonly projectId: string;
  readonly config: JsonObject;
}

interface CallContext extends HostContext {
  readonly parentThreadId: string;
  readonly model?: ModelRef;
}

export interface ModelCalls extends OneOffModelCalling<CallContext> {
  sweep(context: HostContext, first: () => Promise<Reply<"orchestration.subscribeShell">>, signal: AbortSignal): Promise<void>;
}

type OneOffCommand = Command extends infer C ? C extends Command ? Omit<C, "commandId"> : never : never;
type ThreadId = Extract<Command, { type: "thread.delete" }>["threadId"];
type ThreadProjection = Reply<"orchestration.getThreadProjection">;
type Shell = ThreadProjection["thread"];

const purposePattern = /^[a-z][a-z0-9-]{0,31}$/;
const markerPattern = /^Botto one-off: [a-z][a-z0-9-]{0,31} \[([0-9a-f-]{36})@(\d{13})\]$/;
// An interrupted command can still be settling at the host while the caller is already timed out.
const cleanupGraceMs = 60_000;
const maxTimeoutMs = 120_000;
const maxConcurrentCalls = 2;
const terminalFailures = new Set(["failed", "interrupted", "cancelled", "rolled_back"]);

/** The temporary T3 adapter for one-off model calls. Owns the helper's lifecycle. */
export class T3OneOffModelCalls implements ModelCalls {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly live = new Set<string>();
  private readonly touched = new Set<string>();

  constructor(private readonly platform: Pick<Platform, "randomUUID">) {}

  async run<T>(context: CallContext, request: OneOffModelRequest<T>): Promise<T> {
    const model = request.model ?? context.model;
    if (!supportsRoute(context.config) || !model) throw new OneOffModelCallError("providerUnavailable");
    if (!purposePattern.test(request.purpose)) throw new OneOffModelCallError("malformed");
    const timeoutMs = request.timeoutMs ?? 20_000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > maxTimeoutMs) {
      throw new OneOffModelCallError("malformed");
    }
    const deadline = new runtime.AbortController();
    let timer: ReturnType<typeof runtime.setTimeout> | undefined;
    const timeoutError = new OneOffModelCallError("timeout");
    const timeout = new Promise<never>((_, reject) => {
      timer = runtime.setTimeout(() => {
        deadline.abort();
        reject(timeoutError);
      }, timeoutMs);
    });
    try {
      const expires = Date.now() + Math.ceil(timeoutMs) + cleanupGraceMs;
      const call = this.admit(deadline.signal, () => this.reply(context, request, model, expires, deadline.signal));
      return await Promise.race([call, timeout]);
    } catch (error) {
      if (deadline.signal.aborted) throw timeoutError;
      if (error instanceof OneOffModelCallError) throw error;
      throw new OneOffModelCallError("providerUnavailable");
    } finally {
      runtime.clearTimeout(timer);
    }
  }

  async sweep(context: HostContext, first: () => Promise<Reply<"orchestration.subscribeShell">>, signal: AbortSignal): Promise<void> {
    if (!supportsRoute(context.config) || signal.aborted) return;
    const { rpc } = context;
    const snapshot = await first();
    if (signal.aborted) return;
    const active = snapshot.kind === "snapshot" ? snapshot.snapshot.threads : [];
    const archive = await rpc.call("orchestration.getArchivedShellSnapshot", {}).catch(() => undefined);
    const cleanup = [...active, ...(archive?.threads ?? [])].flatMap((shell) => {
      const marker = cleanupMarker(shell, context.projectId);
      if (!marker) return [];
      return [{ id: shell.id, expires: Number(marker[2]) }];
    });
    for (const { id, expires } of cleanup.sort((left, right) => left.expires - right.expires)) {
      const remaining = expires - Date.now();
      // For a recent leftover, check after its lease. Never wait for a date the adapter could not write.
      if (remaining > maxTimeoutMs + cleanupGraceMs) continue;
      if (remaining > 0) await delay(remaining, signal);
      if (signal.aborted) return;
      if (!this.live.has(id)) await this.cleanUp(context, id).catch(() => {});
    }
  }

  private admit<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const abandon = () => {
        const index = this.waiting.indexOf(start);
        if (index !== -1) this.waiting.splice(index, 1);
        reject(new OneOffModelCallError("timeout"));
      };
      const start = () => {
        signal.removeEventListener("abort", abandon);
        this.active += 1;
        void work().then(resolve, reject).finally(() => {
          this.active -= 1;
          if (this.waiting.length) this.waiting.shift()?.();
        });
      };
      if (this.active < maxConcurrentCalls) start();
      else {
        this.waiting.push(start);
        signal.addEventListener("abort", abandon, { once: true });
      }
    });
  }

  private async reply<T>(
    context: CallContext, request: OneOffModelRequest<T>, model: ModelRef, expires: number, signal: AbortSignal,
  ): Promise<T> {
    const { rpc, parentThreadId } = context;
    const threadId = this.platform.randomUUID().toLowerCase() as ThreadId;
    // The marker's thread ID also identifies the adapter's only user message after reconnect.
    const messageId = String(threadId) as Extract<Command, { type: "message.dispatch" }>["messageId"];
    const modelSelection = { instanceId: model.providerInstanceId, model: model.model } as ModelSelection;
    const command = (input: OneOffCommand) => this.dispatch(rpc, input);
    const projection = () => rpc.call("orchestration.getThreadProjection", { threadId } as Payload<"orchestration.getThreadProjection">);
    const actor = { createdBy: "user", creationSource: "mobile" } as const;
    this.live.add(threadId);
    try {
      await command({
        ...actor, type: "thread.fork", sourceThreadId: parentThreadId as typeof threadId, targetThreadId: threadId,
        sourcePoint: { type: "latest_stable" }, sideChat: true,
        title: "Botto one-off: " + request.purpose + " [" + threadId + "@" + expires + "]",
      });
      checkDeadline(signal);
      const fork = await projection();
      if (fork.thread.projectId !== context.projectId || fork.thread.lineage.sideChat !== true
          || fork.thread.lineage.parentThreadId !== parentThreadId) {
        throw new OneOffModelCallError("providerUnavailable");
      }
      checkDeadline(signal);
      await command({ type: "thread.runtime-mode.set", threadId, runtimeMode: "approval-required" });
      checkDeadline(signal);
      await command({ type: "thread.interaction-mode.set", threadId, interactionMode: "plan" });
      checkDeadline(signal);
      await command({
        ...actor, type: "message.dispatch", threadId, messageId, modelSelection, freshContext: true,
        dispatchMode: { type: "start_immediately" }, attachments: [],
        text: request.prompt + "\n\nReturn only JSON matching this schema, without Markdown or tool use:\n"
          + JSON.stringify(request.output.schema),
      });
      for (;;) {
        checkDeadline(signal);
        const state = await projection();
        checkDeadline(signal);
        const pending = state.runtimeRequests.filter((entry) => entry.status === "pending");
        if (pending.length) {
          await Promise.allSettled(pending.filter((entry) => approvalKinds.has(entry.kind)).map((entry) => command({
            type: "runtime-request.respond", threadId, requestId: entry.id, decision: "decline",
          })));
          throw new OneOffModelCallError("refused");
        }
        const run = state.runs.find((entry) => entry.userMessageId === messageId);
        if (run && terminalFailures.has(run.status)) {
          throw new OneOffModelCallError(run.status === "failed" && state.providerTurns.length === 0
            ? "providerUnavailable" : "refused");
        }
        if (run?.status === "completed") {
          const reply = state.messages.findLast((entry) => entry.role === "assistant" && entry.runId === run.id)?.text;
          // In plan mode the pinned adapters can return the model's answer as a proposed plan.
          const plan = state.turnItems?.findLast((item) => item.type === "proposed_plan"
            && item.runId === run.id && item.status === "completed" && !item.streaming);
          for (const candidate of [reply, plan?.type === "proposed_plan" ? plan.markdown : undefined]) {
            const decoded = decodeReply(candidate, request.output.decode);
            if (decoded !== undefined) return decoded;
          }
          throw new OneOffModelCallError("malformed");
        }
        await delay(200, signal);
      }
    } finally {
      // Even a failed acknowledgement can mean the fork reached the host.
      await this.cleanUp(context, threadId).catch(() => {});
      this.live.delete(threadId);
    }
  }

  private async cleanUp({ rpc, projectId }: HostContext, threadId: ThreadId): Promise<void> {
    if (this.touched.has(threadId)) return;
    const state = await rpc.call("orchestration.getThreadProjection", { threadId } as Payload<"orchestration.getThreadProjection">);
    if (state.thread.id !== threadId || !cleanupMarker(state.thread, projectId)) return;
    if (!state.messages.length) {
      await this.dispatch(rpc, { type: "thread.delete", threadId, onlyIfUnused: true });
      return;
    }
    const promptRuns = new Set(state.runs.filter((run) => String(run.userMessageId) === threadId).map((run) => run.id));
    const owned = state.messages.every((message) => message.role === "user"
      ? String(message.id) === threadId
      : message.role === "assistant" && message.runId !== null && promptRuns.has(message.runId));
    if (!owned) {
      if (!this.touched.has(threadId)) runtime.console.info("Keeping a one-off model chat that contains another message.");
      this.touched.add(threadId);
      return;
    }
    // T3 only offers conditional deletion for empty threads. A human send between the read above
    // and this command can be lost until T3 supports a conditional delete or a prompt call.
    await this.dispatch(rpc, { type: "thread.delete", threadId });
  }

  private dispatch(rpc: HostContext["rpc"], command: OneOffCommand) {
    return rpc.call("orchestration.dispatchCommand", { ...command, commandId: this.platform.randomUUID() } as Command);
  }
}

function checkDeadline(signal: AbortSignal): void {
  if (signal.aborted) throw new OneOffModelCallError("timeout");
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      runtime.clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = runtime.setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function decodeReply<T>(candidate: string | undefined, decode: (value: unknown) => T | undefined): T | undefined {
  if (candidate === undefined) return;
  const text = candidate.trim();
  const plan = /^<proposed_plan>([\s\S]*)<\/proposed_plan>$/.exec(text)?.[1]?.trim() ?? text;
  const json = /^```(?:json)?\r?\n([\s\S]*)\r?\n```$/i.exec(plan)?.[1] ?? plan;
  try {
    return decode(JSON.parse(json));
  } catch {
    // A reply that fails parsing or decoding is unusable.
    return undefined;
  }
}

function cleanupMarker(shell: Pick<Shell, "title" | "projectId" | "lineage" | "id">, projectId: string): RegExpExecArray | undefined {
  const marker = markerPattern.exec(shell.title);
  if (shell.projectId === projectId && shell.lineage.sideChat === true && marker?.[1] === shell.id) return marker;
  return undefined;
}

function supportsRoute(config: JsonObject): boolean {
  return asObject(asObject(config["environment"])?.["capabilities"])?.["sideChats"] === true;
}
