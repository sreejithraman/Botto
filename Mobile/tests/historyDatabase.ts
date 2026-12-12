import { DatabaseSync } from "node:sqlite";

export function historyDatabase() {
  const db = new DatabaseSync(":memory:");
  const open = async () => ({
    async withTransactionAsync(task: () => Promise<void>) {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async execAsync(sql: string) { db.exec(sql); },
    async runAsync(sql: string, ...values: string[]) { db.prepare(sql).run(...values); },
    async getFirstAsync<T>(sql: string, ...values: string[]) {
      return (db.prepare(sql).get(...values) as T | undefined) ?? null;
    },
  });
  return { db, open };
}
