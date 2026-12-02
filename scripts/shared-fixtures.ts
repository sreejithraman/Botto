import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const repositoryRoot = resolve(import.meta.dirname, "..");

export function fixture(path: string): string {
  return readFileSync(resolve(repositoryRoot, "Tests/BottoCoreTests/Fixtures", path), "utf8");
}
