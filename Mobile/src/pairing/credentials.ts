import type { CredentialStore } from "@botto/core/t3";

export function createMemoryCredentialStore(initial?: string): CredentialStore {
  let value = initial;
  return {
    async load() { return value; },
    async save(next) { value = next; },
    async clear() { value = undefined; },
  };
}
