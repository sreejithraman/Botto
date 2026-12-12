import { openDatabaseAsync } from "expo-sqlite";
import type { SpaceHistory } from "./spaceHistory";
import { workspaceDirectory } from "./workspaceDirectory";

const maxMessages = 400;
const maxPayloadCharacters = 2 * 1024 * 1024;
const historyVersion = 1;
const databaseName = "space-history.db";

interface SpaceCacheDatabase {
  execAsync(sql: string): Promise<void>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  getFirstAsync<T>(sql: string, ...values: string[]): Promise<T | null>;
  runAsync(sql: string, ...values: string[]): Promise<unknown>;
}

export function createSpaceCache(open: () => Promise<SpaceCacheDatabase>) {
  let database: Promise<SpaceCacheDatabase> | undefined;
  let writes = Promise.resolve();

  function ready() {
    return database ??= open().then(async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS space_history (
          scope TEXT NOT NULL,
          space_id TEXT NOT NULL,
          history TEXT NOT NULL,
          PRIMARY KEY (scope, space_id)
        );
      `);
      return db;
    }).catch((error: unknown) => {
      database = undefined;
      throw error;
    });
  }

  function write(operation: (db: SpaceCacheDatabase) => Promise<unknown>) {
    const next = writes.then(async () => { await operation(await ready()); });
    writes = next.catch(() => {});
    return next;
  }

  return {
    async load(scope: string, spaceId: string): Promise<SpaceHistory | undefined> {
      await writes;
      const db = await ready();
      const row = await db.getFirstAsync<{ history: string }>(
        "SELECT history FROM space_history WHERE scope = ? AND space_id = ?", scope, spaceId,
      );
      if (!row) return undefined;
      try {
        const { version, messages, hasEarlierMessages, status }: SpaceHistory & { version: number } = JSON.parse(row.history);
        if (version === historyVersion && Array.isArray(messages) && typeof hasEarlierMessages === "boolean" &&
            (status === "idle" || status === "working" || status === "waiting")) return { messages, hasEarlierMessages, status };
      } catch {
        // A damaged entry can be replaced the next time the Space opens.
      }
      return undefined;
    },

    save(scope: string, spaceId: string, history: SpaceHistory): Promise<void> {
      // A retiring reader can flush its final working turn after Forget.
      if (!workspaceDirectory.isActive(scope)) return Promise.resolve();
      return write((db) => db.runAsync(
        `INSERT INTO space_history (scope, space_id, history) VALUES (?, ?, ?)
         ON CONFLICT (scope, space_id) DO UPDATE SET history = excluded.history`,
        scope, spaceId, encodeHistory(history),
      ));
    },

    forget(scope: string, clearPairing: () => Promise<void>): Promise<void> {
      // All writes share this queue. Roll back the deletion if Keychain removal is unconfirmed.
      return write((db) => db.withTransactionAsync(async () => {
        await db.runAsync("DELETE FROM space_history WHERE scope = ?", scope).catch(() => {
          throw new Error("Couldn’t remove cached messages. Try again.");
        });
        await clearPairing();
      }));
    },
  };
}

function encodeHistory(history: SpaceHistory) {
  const entries: string[] = [];
  let size = 0;
  for (let index = history.messages.length - 1; index >= 0 && entries.length < maxMessages; index--) {
    const entry = JSON.stringify(history.messages[index]);
    size += entry.length + 1;
    if (size > maxPayloadCharacters) break;
    entries.push(entry);
  }
  const hasEarlierMessages = history.hasEarlierMessages || entries.length < history.messages.length;
  return `{"version":${historyVersion},"messages":[${entries.reverse().join(",")}],"hasEarlierMessages":${hasEarlierMessages},"status":"${history.status}"}`;
}

export const spaceCache = createSpaceCache(() => openDatabaseAsync(databaseName));
