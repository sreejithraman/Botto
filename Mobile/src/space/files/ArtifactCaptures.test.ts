import { DatabaseSync } from "node:sqlite";
import { attachmentLimits, type DownloadedFile } from "@botto/core/contract";
import { createArtifactCaptureStore, type CaptureKey } from "./artifactCaptures";

const initial: CaptureKey = { scope: "pairing-1", spaceId: "canvas", messageId: "reply-1", path: "./notes.txt", revision: "rev-1" };
const original: DownloadedFile = {
  name: "notes.txt", mimeType: "text/plain", data: Uint8Array.of(0xef, 0xbb, 0xbf, 13, 10),
};

let sqlite: DatabaseSync;
let blobs: Map<string, Uint8Array>;
let next = 0;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  blobs = new Map();
  next = 0;
});
afterEach(() => sqlite.close());

function store(limits?: { bytes: number; count: number }, options?: {
  closed?: boolean;
  beforeWrite?: () => Promise<void>;
}) {
  const db = {
    async execAsync(sql: string) { sqlite.exec(sql); },
    async runAsync(sql: string, ...values: (string | number)[]) { sqlite.prepare(sql).run(...values); },
    async getAllAsync<T>(sql: string, ...values: (string | number)[]) { return sqlite.prepare(sql).all(...values) as T[]; },
  };
  return createArtifactCaptureStore(async () => {
    if (options?.closed) throw new Error("SQLite is unavailable");
    return {
      ...db,
      async withExclusiveTransactionAsync(task) {
        sqlite.exec("BEGIN");
        try { await task(db); sqlite.exec("COMMIT"); }
        catch (error) { sqlite.exec("ROLLBACK"); throw error; }
      },
    };
  }, {
    list: () => [...blobs.keys()],
    async write(id, bytes) {
      await options?.beforeWrite?.();
      blobs.set(id, bytes.slice());
    },
    read: (id, size) => {
      const value = blobs.get(id);
      return value?.byteLength === size ? value.slice() : undefined;
    },
    remove: (id) => { blobs.delete(id); },
    nextID: () => `capture-${++next}`,
    scopeTag: async (scope) => scope,
    digest: async (bytes) => bytes.join(","),
  }, limits);
}

test("the cold index returns the exact bytes for the producing occurrence and revision", async () => {
  const captures = store();
  const later = { ...initial, messageId: "reply-2" };
  await captures.save(initial, original);
  await captures.save(later, { ...original, data: Uint8Array.of(42) });
  const cold = store();
  expect(await cold.load(initial)).toEqual(original);
  expect((await cold.load(later))?.data).toEqual(Uint8Array.of(42));
  for (const key of [
    { ...initial, scope: "pairing-2" },
    { ...initial, spaceId: "elsewhere" },
    { ...initial, messageId: "no-message" },
    { ...initial, path: "notes.txt" },
    { ...initial, revision: "rev-2" },
  ]) expect(await cold.load(key)).toBeUndefined();
});

test("rejects a damaged original, drops orphaned blobs, and forgets only the requested scope", async () => {
  const captures = store();
  const anotherScope = { ...initial, scope: "pairing-2" };
  await captures.save(initial, original);
  await captures.save(anotherScope, original);
  blobs.set("unused", Uint8Array.of(1));
  blobs.get("pairing-1-capture-1")![0] = 0;
  const cold = store();
  expect(await cold.load(initial)).toBeUndefined();
  expect(blobs.has("unused")).toBe(false);
  await cold.save(initial, original);
  await cold.forget(initial.scope);
  expect(await cold.load(initial)).toBeUndefined();
  expect(await cold.load(anotherScope)).toEqual(original);
  expect([...blobs.keys()]).toEqual(["pairing-2-capture-2"]);
});

test("a retired load cannot replace a saved capture and a valid reload can", async () => {
  const captures = store();
  const amended = { ...original, data: Uint8Array.of(2) };
  await captures.save(initial, original);
  await captures.save(initial, amended, () => false);
  expect(await captures.load(initial)).toEqual(original);
  await captures.save(initial, amended);
  expect(await captures.load(initial)).toEqual(amended);
  expect(blobs.size).toBe(1);
});

test("retains empty originals, evicts older copies and refuses oversized results", async () => {
  const captures = store({ bytes: 5, count: 2 });
  const next = { ...initial, revision: "rev-2" };
  const empty = { ...initial, revision: "rev-3" };
  await captures.save(initial, original);
  await captures.save(next, { ...original, data: Uint8Array.of(9) });
  await captures.save(empty, { ...original, data: new Uint8Array() });
  expect(await captures.load(initial)).toBeUndefined();
  expect((await captures.load(next))?.data).toEqual(Uint8Array.of(9));
  expect((await captures.load(empty))?.data.byteLength).toBe(0);
  await captures.save(initial, { ...original, data: new Uint8Array(attachmentLimits.fileBytes + 1) });
  expect(await captures.load(initial)).toBeUndefined();
});

test("Forget invalidates a scope's admitted writer before a late download can recreate its capture", async () => {
  const captures = store();
  const earlier = captures.retention(initial.scope);
  const unrelated = captures.retention("another-pairing");
  await captures.forget(initial.scope);
  expect(earlier()).toBe(false);
  expect(unrelated()).toBe(true);
  await captures.save(initial, original, earlier);
  expect(await captures.load(initial)).toBeUndefined();
  await captures.save(initial, original, captures.retention(initial.scope));
  expect(await captures.load(initial)).toEqual(original);
});

test("migrates saved captures and evicts the least recently opened original after reopening", async () => {
  const older = initial;
  const newer = { ...initial, revision: "rev-2" };
  const added = { ...initial, revision: "rev-3" };
  sqlite.exec(`CREATE TABLE captures (
    scope TEXT, space_id TEXT, message_id TEXT, path TEXT, revision TEXT,
    blob_id TEXT UNIQUE, name TEXT, mime_type TEXT, size INTEGER, digest TEXT,
    PRIMARY KEY (scope, space_id, message_id, path, revision)
  )`);
  const insert = sqlite.prepare("INSERT INTO captures VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [key, id] of [[older, "legacy-1"], [newer, "legacy-2"]] as const) {
    blobs.set(id, original.data);
    insert.run(...[key.scope, key.spaceId, key.messageId, key.path, key.revision].map((value) => JSON.stringify(value)),
      id, original.name, original.mimeType, original.data.byteLength, original.data.join(","));
  }
  expect(await store().load(older)).toEqual(original);
  const cold = store({ bytes: 100, count: 2 });
  await cold.save(added, original);
  expect(await cold.load(newer)).toBeUndefined();
  expect(await cold.load(older)).toEqual(original);
  expect(await cold.load(added)).toEqual(original);
  expect(blobs.has("legacy-2")).toBe(false);
});

test("a staged blob must finish writing before the index can replace the previous bytes", async () => {
  const captures = store();
  await captures.save(initial, original);
  const bad = store(undefined, { beforeWrite: async () => { throw new Error("disk write failed"); } });
  await expect(bad.save(initial, { ...original, data: Uint8Array.of(1) })).rejects.toThrow("disk write failed");
  expect(await store().load(initial)).toEqual(original);
  expect(blobs.size).toBe(1);
});

test("Forget removes only the paired scope's bytes when the index is unavailable", async () => {
  const captures = store();
  const other = { ...initial, scope: "other" };
  await captures.save(initial, original);
  await captures.save(other, original);
  await expect(store(undefined, { closed: true }).forget(initial.scope)).rejects.toThrow("SQLite is unavailable");
  expect(await store().load(initial)).toBeUndefined();
  expect(await store().load(other)).toEqual(original);
});
