import { DatabaseSync } from "node:sqlite";
import { performanceHistory } from "./performanceFixture";
import { createSpaceCache } from "./spaceCache";
import type { SpaceHistory } from "./spaceHistory";

function fixture() {
  const db = new DatabaseSync(":memory:");
  const open = async () => ({
    async execAsync(sql: string) { db.exec(sql); },
    async runAsync(sql: string, ...values: string[]) {
      const result = db.prepare(sql).run(...values);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getFirstAsync<T>(sql: string, ...values: string[]) {
      return (db.prepare(sql).get(...values) as T | undefined) ?? null;
    },
  });
  return { db, open };
}

test("reads a durable, bounded window per pairing and Space, with previously observed activity", async () => {
  const { db, open } = fixture();
  try {
    const first = createSpaceCache(open);
    const messages = performanceHistory();
    const newest = { ...messages[399], id: "incoming", text: "Latest saved reply." };
    const history: SpaceHistory = { messages: [...messages, newest], hasEarlierMessages: false, status: "waiting" };

    await first.save("paired-workspace-a", "same-thread-id", history);
    await first.save("paired-workspace-b", "same-thread-id", { ...history, messages: [messages[0]], status: "idle" });

    const reopened = createSpaceCache(open);
    expect(await reopened.load("paired-workspace-a", "same-thread-id")).toEqual({
      status: "waiting",
      hasEarlierMessages: true,
      messages: [...messages.slice(1), newest],
    });
    expect((await reopened.load("paired-workspace-b", "same-thread-id"))?.messages).toEqual([messages[0]]);
    expect(await reopened.load("paired-workspace-a", "another-thread-id")).toBeUndefined();
    await reopened.forget("paired-workspace-a");
    expect(await reopened.load("paired-workspace-a", "same-thread-id")).toBeUndefined();
    expect(await reopened.load("paired-workspace-b", "same-thread-id")).toBeDefined();
  } finally {
    db.close();
  }
});

test("ordered writes and reads keep the last accepted revision", async () => {
  const { db, open } = fixture();
  try {
    const cache = createSpaceCache(open);
    const base: SpaceHistory = { messages: [], hasEarlierMessages: true, status: "working" };
    const old = cache.save("scope", "room", base);
    const current = cache.save("scope", "room", { ...base, status: "idle" });
    expect((await cache.load("scope", "room"))?.status).toBe("idle");
    await Promise.all([old, current]);
  } finally {
    db.close();
  }
});

test("ignores an unsupported cache format before handing messages to the transcript", async () => {
  const { db, open } = fixture();
  try {
    const cache = createSpaceCache(open);
    const history: SpaceHistory = { messages: [], hasEarlierMessages: false, status: "idle" };
    await cache.save("scope", "legacy", history);
    db.prepare("UPDATE space_history SET history = ? WHERE space_id = ?").run(
      JSON.stringify({ ...history, version: 0, messages: [{ id: "legacy", role: "assistant", text: "Old format" }] }),
      "legacy",
    );
    expect(await cache.load("scope", "legacy")).toBeUndefined();
  } finally {
    db.close();
  }
});
