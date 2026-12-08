import { strict as assert } from "node:assert";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { load } from "js-yaml";

const [archive, metadata, version, publicKey, signature] = process.argv.slice(2);
const bytes = readFileSync(archive);
const key = createPublicKey({
  key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(publicKey, "base64").toString("base64url") },
  format: "jwk",
});
assert(verify(null, bytes, key, Buffer.from(signature, "base64")), "Sparkle signature does not match the bundle public key");

const { files, version: updateVersion } = load(readFileSync(metadata, "utf8"));
const file = files.find(({ url }) => url === basename(archive));
assert.equal(updateVersion, version, "Electron update version does not match the release tag");
assert(file, "Electron update metadata does not name the release ZIP");
assert.equal(file.size, bytes.length, "Electron update size does not match the release ZIP");
assert.equal(file.sha512, createHash("sha512").update(bytes).digest("base64"), "Electron update checksum does not match the release ZIP");
