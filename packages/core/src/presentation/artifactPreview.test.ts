import { expect, test } from "vitest";
import { artifactTextPreview } from "./artifactFile.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const limit = 64 * 1024;

test("formats valid JSON while preserving source values and repeated keys", () => {
  const bytes = utf8('{"plants":["basil",{},[]],"amount":9007199254740993,"amount":2,"escaped":"a\\\"}"}\n');
  const original = bytes.slice();

  expect(artifactTextPreview(bytes, "application/json", "json")).toEqual({
    text: '{\n  "plants": [\n    "basil",\n    {},\n    []\n  ],\n  "amount": 9007199254740993,\n  "amount": 2,\n  "escaped": "a\\\"}"\n}',
    truncated: false,
    source: new TextDecoder().decode(original),
  });
  expect(bytes).toEqual(original);
});

test("formats compact JSON even when indentation expands it past the input byte limit", () => {
  const values = Array.from({ length: 9_000 }, (_, index) => index);
  const source = JSON.stringify(values);
  const preview = artifactTextPreview(utf8(source), "application/json", "json");
  expect(preview).toEqual({ text: JSON.stringify(values, null, 2), truncated: false, source });
});

test("shows raw source for invalid JSON or a document whose indentation would exceed the preview budget", () => {
  const invalid = '{"plants": [\n';
  const nested = "[".repeat(600) + "0" + "]".repeat(600);
  expect(artifactTextPreview(utf8(invalid), "application/json", "json")).toEqual({ text: invalid, truncated: false });
  expect(artifactTextPreview(utf8(nested), "application/json", "json")).toEqual({ text: nested, truncated: false });
});

test("keeps a complete Unicode prefix of a large file and leaves the original bytes intact", () => {
  const prefix = "A".repeat(limit - 2);
  const bytes = utf8(prefix + "🙂hidden tail");
  const original = bytes.slice();
  const preview = artifactTextPreview(bytes, "text/plain", "text");
  expect(preview).toEqual({ text: prefix, truncated: true });
  expect(bytes).toEqual(original);
  expect(artifactTextPreview(utf8(prefix + "AB"), "text/plain", "text")).toEqual({ text: prefix + "AB", truncated: false });
});

test("a UTF-16 surrogate pair split by the byte limit is left out of the preview", () => {
  const bytes = new Uint8Array(limit + 4);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0xfeff, true);
  for (let offset = 2; offset < limit - 2; offset += 2) view.setUint16(offset, 65, true);
  view.setUint16(limit - 2, 0xd83d, true);
  view.setUint16(limit, 0xde42, true);
  expect(artifactTextPreview(bytes, "text/plain", "text")).toEqual({
    text: "A".repeat(limit / 2 - 2), truncated: true,
  });
});

test("shows the raw prefix of a large JSON file and rejects invalid text in that prefix", () => {
  const prefix = '{"plants":"' + "a".repeat(limit - '{"plants":"'.length);
  expect(artifactTextPreview(utf8(prefix + '"}'), "application/json", "json")).toEqual({ text: prefix, truncated: true });
  expect(artifactTextPreview(Uint8Array.of(0xf0, 0x28), "text/plain", "text")).toEqual({ error: "invalidText" });
});
