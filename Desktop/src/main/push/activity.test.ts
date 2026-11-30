// BottoCore's T3PushObserverTests (Tests/BottoCoreTests/T3/T3PushObserverTests.swift),
// one case each, on Botto Desktop's observer: the same shells and request frames
// should notify, or stay quiet, the same way.
import { afterEach, describe, expect, test } from "vitest";

import type { SpaceActivitySession } from "../../core/engineService.ts";
import type { JsonObject } from "../../core/wire.ts";
import { SpaceActivityObserver } from "./activity.ts";
import type { PushActivity } from "./protocol.ts";

const now = 1_800_000_000_000;
const timestamp = "2027-01-15T08:00:00Z"; // `now`
const scope = { environmentID: "local-environment", projectID: "botto-project" };

/** A details stream the test feeds by hand. */
function feed() {
  const queue: unknown[] = [];
  let wake: (() => void) | undefined;
  let closed = false;
  return {
    push(item: unknown) {
      queue.push(item);
      wake?.();
    },
    stream: {
      close() {
        closed = true;
        wake?.();
      },
      async *[Symbol.asyncIterator]() {
        while (!closed) {
          if (queue.length > 0) {
            yield queue.shift();
            continue;
          }
          await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
        }
      },
    },
  };
}

/** The observer on one session, started `sinceSeconds` before `now`, as Swift's `since:`. */
function observe(sinceSeconds: number) {
  let clock = now - sinceSeconds * 1_000;
  let published: PushActivity[] = [];
  const observer = new SpaceActivityObserver((activity) => published.push(activity), () => clock);
  const shells = new Map<string, JsonObject>();
  const feeds = new Map<string, ReturnType<typeof feed>>();
  const session = {
    scope,
    shells,
    subscribeThread(id: string) {
      const details = feed();
      feeds.set(id, details);
      return details.stream;
    },
  } as unknown as SpaceActivitySession;
  // The first update fixes the observation start; everything after happens at `now`.
  observer.update(session);
  clock = now;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const take = () => {
    const taken = published;
    published = [];
    return taken;
  };
  stops.push(() => observer.update(undefined));
  return {
    /** What a shell alone publishes (Swift's `shellActivity(in:)`). */
    async shell(shell: JsonObject): Promise<PushActivity[]> {
      shells.set(String(shell["id"]), shell);
      observer.update(session);
      await settle();
      return take();
    },
    /** What a details frame publishes for `shell` (Swift's `requests(_:in:)`). */
    async requests(item: unknown, shell: JsonObject): Promise<PushActivity[]> {
      if (!shells.has(String(shell["id"]))) {
        shells.set(String(shell["id"]), shell);
        observer.update(session);
        await settle();
        take();
      }
      feeds.get(String(shell["id"]))!.push(item);
      await settle();
      return take();
    },
  };
}

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function frame(fields: Record<string, string>, space = "space-42") {
  return { kind: "event", event: { type: "runtime-request.updated", threadId: space, payload: fields } };
}

describe("T3PushObserverTests on Botto Desktop", () => {
  test("emitsSettledSpaceWorkOnce", async () => {
    const observer = observe(10);
    const shell = { id: "space-42", title: "Trips", status: "completed", latestRunId: "routine-run", latestRunCompletedAt: timestamp };
    expect(await observer.shell({ ...shell, pendingBackgroundTasks: [{ kind: "subagent" }] })).toEqual([]);
    expect(await observer.shell({ ...shell, pendingBackgroundTasks: [{ kind: "monitor" }], latestRunBackgroundWake: true })).toEqual([]);
    expect(await observer.shell({ ...shell, latestRunStopRequested: true })).toEqual([]);

    const emitted = await observer.shell(shell);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ kind: "reply", spaceID: "space-42", id: "routine-run" });
    expect(await observer.shell(shell)).toEqual([]);
  });

  test("emitsActionableRequestsOnceAndCancelsThem", async () => {
    const observer = observe(10);
    const shell = { id: "space-42", title: "Trips" };
    const approval = { id: "approve", status: "pending", kind: "command", createdAt: timestamp };
    const question = { id: "ask", status: "pending", kind: "user_input", createdAt: timestamp };
    expect(await observer.requests(frame(approval, "other"), shell)).toEqual([]);
    expect((await observer.requests(frame(approval), shell))[0]?.kind).toBe("approval");
    expect(await observer.requests(frame(approval), shell)).toEqual([]);
    expect((await observer.requests(frame(question), shell))[0]?.kind).toBe("question");
    expect((await observer.requests(frame({ ...question, status: "resolved" }), shell))[0]?.cancelled).toBe(true);
  });

  test("ignoresHistoryAndInternalRequests", async () => {
    const observer = observe(600);
    const shell = { id: "space-42" };
    const records = [
      { id: "internal", kind: "auth_refresh", status: "pending", createdAt: timestamp },
      { id: "expired", kind: "command", status: "pending", createdAt: "2027-01-15T07:54:00Z" },
    ];
    for (const payload of records) expect(await observer.requests(frame(payload), shell)).toEqual([]);
    const old = { ...shell, status: "completed", latestRunId: "old", latestRunCompletedAt: "2027-01-15T07:40:00Z" };
    expect(await observer.shell(old)).toEqual([]);
  });

  test("reconcilesFreshSnapshotAndRejectsOutOfOrderPendingReplay", async () => {
    const observer = observe(60);
    const shell = { id: "space-42" };
    const request = { id: "question", status: "resolved", kind: "user_input", createdAt: timestamp };
    const snapshot = { kind: "snapshot", projection: { thread: { id: "space-42" }, runtimeRequests: [request] } };
    const cancellation = await observer.requests(snapshot, shell);
    expect(cancellation).toHaveLength(1);
    expect(cancellation[0]?.cancelled).toBe(true);
    expect(await observer.requests(frame({ ...request, status: "pending" }), shell)).toEqual([]);
  });

  test("childThreadsOnlyNotifyForSupportedApprovals", async () => {
    const observer = observe(10);
    const child: JsonObject = {
      id: "space-42",
      status: "completed",
      latestRunId: "child-run",
      latestRunCompletedAt: timestamp,
      lineage: { relationshipToParent: "subagent" },
    };
    expect(await observer.shell(child)).toEqual([]);
    const input = { id: "input", kind: "user_input", createdAt: timestamp };
    expect(await observer.shell({ ...child, activityRunStatus: "waiting", pendingRuntimeRequest: input })).toEqual([]);
    expect(await observer.shell({ ...child, activityRunStatus: "waiting", pendingRuntimeRequest: { ...input, userOnly: true } })).toEqual([]);
    const approval = await observer.shell({
      ...child,
      activityRunStatus: "waiting",
      pendingRuntimeRequest: { ...input, userOnly: true, kind: "command" },
    });
    expect(approval[0]?.kind).toBe("approval");
  });
});
