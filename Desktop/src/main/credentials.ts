import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { CredentialStore } from "../core/engineService.ts";

/** Encryption for the saved pairing: Electron `safeStorage`'s asynchronous API in the app. */
export interface Cipher {
  available(): Promise<boolean>;
  encrypt(value: string): Promise<Uint8Array>;
  decrypt(sealed: Uint8Array): Promise<{ readonly result: string; readonly shouldReEncrypt: boolean }>;
}

/**
 * The local pairing, encrypted into one file readable only by its owner. It is
 * written to a temporary file and renamed into place, so a crash never leaves a
 * torn file and an older, looser file mode never survives a save. Without a
 * secret store or encryption it stays in memory, and the app pairs again on its
 * next launch.
 */
export function encryptedFileCredentials(path: string, cipher: Cipher, hasSecretStore: boolean): CredentialStore {
  let memory: string | undefined;
  const encrypted = async () => hasSecretStore && (await cipher.available().catch(() => false));
  const write = async (value: string) => {
    await mkdir(dirname(path), { recursive: true });
    const next = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(next, await cipher.encrypt(value), { mode: 0o600, flag: "wx" });
      await rename(next, path);
    } catch (error) {
      await rm(next, { force: true }).catch(() => {});
      throw error;
    }
  };
  return {
    load: async () => {
      if (!(await encrypted())) return memory;
      const sealed = await readFile(path).catch(() => undefined);
      if (!sealed) return undefined;
      try {
        const { result, shouldReEncrypt } = await cipher.decrypt(sealed);
        if (shouldReEncrypt) await write(result).catch(() => {});
        return result;
      } catch {
        return undefined;
      }
    },
    save: async (value) => {
      if (!(await encrypted())) {
        memory = value;
        return;
      }
      await write(value);
    },
    clear: async () => {
      memory = undefined;
      await rm(path, { force: true });
    },
  };
}
