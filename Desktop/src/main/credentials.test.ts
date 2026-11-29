import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { type Cipher, encryptedFileCredentials } from "./credentials.ts";

/** Reversible "encryption" that marks what it sealed. */
function cipher(options: { available?: boolean; reEncrypt?: boolean } = {}): Cipher & { encrypted: string[] } {
  const encrypted: string[] = [];
  return {
    encrypted,
    available: async () => options.available ?? true,
    encrypt: async (value) => {
      encrypted.push(value);
      return new TextEncoder().encode(`sealed:${value}`);
    },
    decrypt: async (sealed) => {
      const text = new TextDecoder().decode(sealed);
      if (!text.startsWith("sealed:")) throw new Error("not ours");
      return { result: text.slice("sealed:".length), shouldReEncrypt: options.reEncrypt ?? false };
    },
  };
}

describe("the saved pairing file", () => {
  let folder = "";
  afterEach(() => rmSync(folder, { recursive: true, force: true }));
  const fresh = () => {
    folder = mkdtempSync(join(tmpdir(), "botto-credentials-"));
    return join(folder, "nested", "local-pairing.bin");
  };

  test("round-trips encrypted, readable only by its owner, even over a looser old file", async () => {
    const path = fresh();
    const store = encryptedFileCredentials(path, cipher(), true);
    await store.save("first");
    chmodSync(path, 0o644);
    expect(statSync(path).mode & 0o777).toBe(0o644);
    await store.save("second");
    expect(readFileSync(path, "utf8")).toBe("sealed:second");
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(await encryptedFileCredentials(path, cipher(), true).load()).toBe("second");
  });

  test("re-encrypts when the key changed, and reads a file it can't decrypt as nothing saved", async () => {
    const path = fresh();
    await encryptedFileCredentials(path, cipher(), true).save("token");
    const rotating = cipher({ reEncrypt: true });
    expect(await encryptedFileCredentials(path, rotating, true).load()).toBe("token");
    expect(rotating.encrypted).toEqual(["token"]);
    writeFileSync(path, "garbage");
    expect(await encryptedFileCredentials(path, cipher(), true).load()).toBeUndefined();
  });

  test("without a secret store or encryption, keeps the pairing in memory and writes nothing", async () => {
    for (const [key, hasSecretStore] of [
      [cipher(), false],
      [cipher({ available: false }), true],
    ] as const) {
      const store = encryptedFileCredentials(fresh(), key, hasSecretStore);
      await store.save("token");
      expect(await store.load()).toBe("token");
      expect(() => statSync(join(folder, "nested"))).toThrow();
      await store.clear();
      expect(await store.load()).toBeUndefined();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test("clear removes the file", async () => {
    const path = fresh();
    const store = encryptedFileCredentials(path, cipher(), true);
    await store.save("token");
    await store.clear();
    expect(await store.load()).toBeUndefined();
    expect(() => statSync(path)).toThrow();
  });
});
