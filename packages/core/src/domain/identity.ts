import { runtime } from "../runtime.ts";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * A UUID-shaped ID derived from a name: the first 16 bytes of its SHA-256, in
 * BottoCore's uppercase spelling. Every Botto client derives the same ID from
 * the same name, so two clients repairing one bot's project or Main Space
 * target the same T3 record (`Tests/BottoCoreTests/Fixtures/T3/stable-ids.json`).
 */
export function stableID(name: string): string {
  const hex = bytesToHex(sha256(utf8ToBytes(name))).slice(0, 32).toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A fresh command or operation ID, spelled as BottoCore spells its own. */
export function operationID(source: { randomUUID(): string } = runtime.crypto): string {
  return source.randomUUID().toUpperCase();
}
