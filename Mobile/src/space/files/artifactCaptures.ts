import { attachmentLimits, type DownloadedFile } from "@botto/core/contract";
import { CryptoDigestAlgorithm, digest, digestStringAsync, randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { openDatabaseAsync } from "expo-sqlite";

export interface CaptureKey {
  readonly scope: string;
  readonly spaceId: string;
  readonly messageId: string;
  readonly path: string;
  readonly revision: string;
}

type Value = string | number;
interface CaptureQueries {
  runAsync(sql: string, ...values: Value[]): Promise<unknown>;
  getAllAsync<T>(sql: string, ...values: Value[]): Promise<T[]>;
}

interface CaptureDatabase extends CaptureQueries {
  execAsync(sql: string): Promise<void>;
  withExclusiveTransactionAsync(task: (tx: CaptureQueries) => Promise<void>): Promise<void>;
}

interface CaptureBlobs {
  list(): string[];
  write(id: string, bytes: Uint8Array): Promise<void>;
  read(id: string, size: number): Uint8Array | undefined | Promise<Uint8Array | undefined>;
  remove(id: string): void;
  nextID(): string;
  scopeTag(scope: string): Promise<string>;
  digest(bytes: Uint8Array): Promise<string>;
}

interface CaptureRow {
  blob_id: string;
  name: string;
  mime_type: string;
  size: number;
  digest: string;
}

const databaseName = "artifact-captures.db";
const defaultLimits = { bytes: 256 * 1024 * 1024, count: 512 };
const retiredWrite = new Error("The reader closed before the capture was saved.");

function keyValues(key: CaptureKey) {
  // Preserve exact UTF-16 code units, including control characters, in SQLite text.
  return [key.scope, key.spaceId, key.messageId, key.path, key.revision].map((part) => JSON.stringify(part));
}

const exactKey = "scope = ? AND space_id = ? AND message_id = ? AND path = ? AND revision = ?";
const nextAccess = "(SELECT COALESCE(MAX(accessed), 0) + 1 FROM captures)";

export function createArtifactCaptureStore(
  open: () => Promise<CaptureDatabase>, blobs: CaptureBlobs, limits = defaultLimits,
) {
  let database: Promise<CaptureDatabase> | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  const revoked = new Map<string, object>();
  let globalRevocation = {};

  function remove(id: string) {
    // An interrupted or failed unlink is retried as orphan cleanup on the next open.
    try { blobs.remove(id); } catch {}
  }

  function ready() {
    return database ??= open().then(async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS captures (
          scope TEXT NOT NULL,
          space_id TEXT NOT NULL,
          message_id TEXT NOT NULL,
          path TEXT NOT NULL,
          revision TEXT NOT NULL,
          blob_id TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size INTEGER NOT NULL,
          digest TEXT NOT NULL,
          accessed INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (scope, space_id, message_id, path, revision)
        )
      `);
      await db.withExclusiveTransactionAsync(async (tx) => {
        const columns = await tx.getAllAsync<{ name: string }>("PRAGMA table_info(captures)");
        if (columns.some(({ name }) => name === "accessed")) return;
        await tx.runAsync("ALTER TABLE captures ADD COLUMN accessed INTEGER NOT NULL DEFAULT 0");
        await tx.runAsync("UPDATE captures SET accessed = rowid");
      });
      const known = new Set((await db.getAllAsync<{ blob_id: string }>(
        "SELECT blob_id FROM captures",
      )).map((row) => row.blob_id));
      for (const id of blobs.list()) if (!known.has(id)) remove(id);
      return db;
    }).catch((error: unknown) => {
      database = undefined;
      throw error;
    });
  }

  function enqueue<T>(action: () => Promise<T>): Promise<T> {
    const operation = tail.then(action);
    tail = operation.catch(() => {});
    return operation;
  }

  return {
    // A read admitted before Forget cannot recreate its capture after the purge.
    retention(scope: string): () => boolean {
      const global = globalRevocation;
      const scoped = revoked.get(scope);
      return () => global === globalRevocation && scoped === revoked.get(scope);
    },

    load(key: CaptureKey): Promise<DownloadedFile | undefined> {
      return enqueue(async () => {
        const db = await ready();
        const [row] = await db.getAllAsync<CaptureRow>(`SELECT * FROM captures WHERE ${exactKey}`, ...keyValues(key));
        if (!row) return undefined;
        const bytes = row.size >= 0 && row.size <= attachmentLimits.fileBytes
          ? await blobs.read(row.blob_id, row.size)
          : undefined;
        if (bytes?.byteLength === row.size && await blobs.digest(bytes) === row.digest) {
          // A failed recency write does not make verified bytes unreadable.
          await db.runAsync(`UPDATE captures SET accessed = ${nextAccess} WHERE blob_id = ?`, row.blob_id).catch(() => {});
          return { name: row.name, mimeType: row.mime_type, data: bytes };
        }
        await db.runAsync("DELETE FROM captures WHERE blob_id = ?", row.blob_id);
        remove(row.blob_id);
        return undefined;
      });
    },

    save(key: CaptureKey, file: DownloadedFile, current = () => true): Promise<void> {
      return enqueue(async () => {
        const db = await ready();
        const size = file.data.byteLength;
        if (!current() || size > attachmentLimits.fileBytes || size > limits.bytes) return;
        const digest = await blobs.digest(file.data);
        const tag = await blobs.scopeTag(key.scope);
        if (!current()) return;
        const id = `${tag}-${blobs.nextID()}`;
        await blobs.write(id, file.data);
        if (!current()) {
          remove(id);
          return;
        }
        const obsolete: string[] = [];
        const values = keyValues(key);
        try {
          await db.withExclusiveTransactionAsync(async (tx) => {
            const previous = await tx.getAllAsync<{ blob_id: string }>(
              `SELECT blob_id FROM captures WHERE ${exactKey}`, ...values,
            );
            if (!current()) throw retiredWrite;
            await tx.runAsync(`
              INSERT OR REPLACE INTO captures
                (scope, space_id, message_id, path, revision, blob_id, name, mime_type, size, digest, accessed)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nextAccess})`,
              ...values, id, file.name, file.mimeType, size, digest);
            const evicted = await tx.getAllAsync<{ blob_id: string }>(`
              SELECT blob_id FROM (
                SELECT blob_id, SUM(size) OVER (ORDER BY accessed DESC, rowid DESC) AS bytes,
                       ROW_NUMBER() OVER (ORDER BY accessed DESC, rowid DESC) AS recency
                FROM captures
              ) WHERE bytes > ? OR recency > ?
            `, limits.bytes, limits.count);
            for (const row of evicted) await tx.runAsync("DELETE FROM captures WHERE blob_id = ?", row.blob_id);
            if (!current()) throw retiredWrite;
            obsolete.push(...previous.map((row) => row.blob_id), ...evicted.map((row) => row.blob_id));
          });
        } catch (error) {
          // Delete only when SQL confirms the staged blob has no live row.
          const rows = await db.getAllAsync("SELECT 1 FROM captures WHERE blob_id = ?", id).catch(() => undefined);
          if (rows?.length === 0) remove(id);
          if (error !== retiredWrite) throw error;
          return;
        }
        for (const old of obsolete) remove(old);
      });
    },

    forget(scope?: string): Promise<void> {
      if (scope === undefined) {
        globalRevocation = {};
        revoked.clear();
      } else {
        revoked.set(scope, {});
      }
      const predicate = scope === undefined ? "" : " WHERE scope = ?";
      const values = scope === undefined ? [] : [JSON.stringify(scope)];
      return enqueue(async () => {
        const prefix = scope === undefined ? "" : `${await blobs.scopeTag(scope)}-`;
        try {
          const db = await ready();
          await db.runAsync(`DELETE FROM captures${predicate}`, ...values);
        } finally {
          // The namespace tag lets Forget remove the bytes even if the index cannot open.
          for (const id of blobs.list()) if (id.startsWith(prefix)) remove(id);
        }
      });
    },
  };
}

let directory: Directory | undefined;
function captureFolder() {
  return directory ??= new Directory(Paths.cache, "ArtifactCaptures");
}

const blobName = /^[\da-f]{64}-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu;
function storedBlob(id: string) {
  if (!blobName.test(id)) throw new Error("Invalid artifact storage identifier.");
  return new File(captureFolder(), id);
}

export const artifactCaptures = createArtifactCaptureStore(() => openDatabaseAsync(databaseName), {
  list() {
    const folder = captureFolder();
    return folder.exists ? folder.list().map((item) => item.name).filter((name) => blobName.test(name)) : [];
  },
  async write(id, bytes) {
    captureFolder().create({ idempotent: true });
    const file = storedBlob(id);
    file.create();
    try { await file.write(bytes); }
    catch (error) { file.delete(); throw error; }
  },
  async read(id, size) {
    const file = storedBlob(id);
    return file.exists && file.size === size ? file.bytes() : undefined;
  },
  remove(id) {
    const file = storedBlob(id);
    if (file.exists) file.delete();
  },
  nextID: randomUUID,
  scopeTag: (scope) => digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify(scope)),
  async digest(bytes) {
    const hash = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : Uint8Array.from(bytes)));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
});
