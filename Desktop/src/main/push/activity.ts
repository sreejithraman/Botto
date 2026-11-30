import type { SpaceActivitySession } from "../../core/engineService.ts";
import { date } from "../../core/projection.ts";
import { asObject, type JsonObject, objects, text } from "../../core/wire.ts";
import { type PushActivity, type PushScope, sameScope } from "./protocol.ts";

const approvalKinds = new Set(["command", "file-read", "file-change", "permission", "mcp-elicitation"]);
const closedRequests = new Set(["resolved", "expired", "cancelled"]);

function isListed(shell: JsonObject): boolean {
  const lineage = asObject(shell["lineage"]);
  return lineage?.["relationshipToParent"] !== "subagent" && lineage?.["sideChat"] !== true && lineage?.["workflowStep"] !== true;
}

/** Completes work from the Space shells and follows pending requests even in unopened Spaces. */
export class SpaceActivityObserver {
  private session: SpaceActivitySession | undefined;
  private scope: PushScope | undefined;
  private since = 0;
  private readonly seen = new Map<string, number>();
  private readonly watching = new Map<string, () => void>();

  constructor(private readonly publish: (activity: PushActivity) => void, private readonly now = Date.now) {}

  update(session: SpaceActivitySession | undefined): void {
    if (this.session !== session) {
      this.session = session;
      const previous = [...this.watching.values()];
      this.watching.clear();
      for (const stop of previous) stop();
    }
    if (!session || this.session !== session) return;

    // Reconnects to the same project keep deduplication and the original observation start.
    if (!sameScope(this.scope, session.scope)) {
      this.scope = session.scope;
      this.since = this.now();
      this.seen.clear();
    }
    for (const [id, stop] of this.watching) {
      if (session.shells.has(id)) continue;
      this.watching.delete(id);
      stop();
      if (this.session !== session) return;
    }
    for (const [id, shell] of session.shells) {
      this.observeShell(session.scope, shell);
      if (!this.watching.has(id)) this.watching.set(id, this.watchThread(session, id));
    }
  }

  private watchThread(session: SpaceActivitySession, id: string): () => void {
    let stream: ReturnType<SpaceActivitySession["subscribeThread"]>;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const watch = async () => {
      if (stopped) return;
      try {
        stream = session.subscribeThread(id);
        if (!stream) return;
        for await (const item of stream) {
          const shell = session.shells.get(id);
          if (stopped || !shell) return;
          this.observeRequests(session.scope, shell, asObject(item) ?? {});
        }
      } catch {
        // An unavailable details stream does not retire the engine connection.
      }
      if (!stopped) retry = setTimeout(() => void watch(), 5_000);
    };
    // The watcher is owned before subscribing, since a failed send can disconnect synchronously.
    queueMicrotask(() => void watch());
    return () => {
      stopped = true;
      clearTimeout(retry);
      stream?.close();
    };
  }

  private observeShell(scope: PushScope, shell: JsonObject): void {
    if (!isListed(shell)) {
      const request = asObject(shell["pendingRuntimeRequest"]);
      const lineage = asObject(shell["lineage"]);
      if (lineage?.["relationshipToParent"] === "subagent" && shell["creationSource"] !== "provider"
          && shell["activityRunStatus"] != null && approvalKinds.has(text(request?.["kind"]) ?? "")) {
        this.emit(scope, shell, request?.["id"], "approval", request?.["createdAt"], false);
      }
      return;
    }
    if (shell["settledOverride"] === "settled" || (shell["activityRunStatus"] ?? shell["status"]) !== "completed"
        || shell["latestRunStopRequested"] === true || shell["pendingRuntimeRequest"] != null) return;
    const holdsCompletion = objects(shell["pendingBackgroundTasks"]).some((work) =>
      work["awaited"] === true || work["kind"] === "subagent" || work["kind"] === "background_task"
      || (work["kind"] === "monitor" && shell["latestRunBackgroundWake"] === true
        && !text(work["taskId"])?.startsWith("pull-request-watch:")));
    if (!holdsCompletion) this.emit(scope, shell, shell["latestRunId"], "reply", shell["latestRunCompletedAt"], false);
  }

  private observeRequests(scope: PushScope, shell: JsonObject, item: JsonObject): void {
    let requests: JsonObject[];
    if (item["kind"] === "snapshot") {
      const projection = asObject(item["projection"]);
      if (asObject(projection?.["thread"])?.["id"] !== shell["id"]) return;
      requests = objects(projection?.["runtimeRequests"]);
    } else if (item["kind"] === "event") {
      const event = asObject(item["event"]);
      const request = asObject(event?.["payload"]);
      if (event?.["type"] !== "runtime-request.updated" || event["threadId"] !== shell["id"] || !request) return;
      requests = [request];
    } else {
      return;
    }

    for (const request of requests) {
      const requestKind = text(request["kind"]);
      const kind = requestKind === "user_input" ? "question" : approvalKinds.has(requestKind ?? "") ? "approval" : undefined;
      if (!kind) continue;
      const cancelled = closedRequests.has(text(request["status"]) ?? "");
      if (!cancelled && (request["status"] !== "pending" || !isListed(shell)
          || asObject(request["responseCapability"])?.["type"] === "not_resumable")) continue;
      this.emit(scope, shell, request["id"], kind, request["createdAt"], cancelled);
    }
  }

  private emit(
    scope: PushScope, shell: JsonObject, identity: unknown, kind: PushActivity["kind"], time: unknown, cancelled: boolean,
  ): void {
    const id = text(identity);
    const spaceID = text(shell["id"]);
    const occurred = date(time);
    const now = this.now();
    if (!id || !spaceID || occurred === undefined || (!cancelled && occurred < this.since) || occurred > now + 30_000) return;
    const nowSeconds = Math.floor(now / 1_000);
    const createdAt = Math.min(nowSeconds, Math.floor(occurred / 1_000));
    const expiresAt = createdAt + (kind === "reply" ? 3_600 : 300);
    if (expiresAt <= nowSeconds) return;
    if (this.seen.size > 256) {
      for (const [key, expiry] of this.seen) if (expiry <= nowSeconds) this.seen.delete(key);
    }
    const key = JSON.stringify([spaceID, id, kind, cancelled]);
    const cancellation = JSON.stringify([spaceID, id, kind, true]);
    if (this.seen.has(key) || (!cancelled && this.seen.has(cancellation))) return;
    this.seen.set(key, expiresAt);
    this.publish({ scope, spaceID, title: text(shell["title"]) || "Botto", id, kind, createdAt, expiresAt, cancelled });
  }
}
