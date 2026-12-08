import { expect, test, vi } from "vitest";
import { previewDocument } from "./preview.ts";

vi.mock("electron", () => ({}));

test("the preview host admits a BOM-encoded text file and prepares only display text", () => {
  const data = Uint8Array.of(0xff, 0xfe, 0x41, 0x00);
  expect(previewDocument({ name: "notes.log", mimeType: "text/plain", data })).toMatchObject({
    kind: "text", textPreview: { text: "A", truncated: false },
  });
});

test("the preview host needs only the valid prefix of a large text file", () => {
  const data = new Uint8Array(64 * 1024 + 1);
  data.fill(65, 0, -1);
  expect(previewDocument({ name: "notes.log", mimeType: "text/plain", data })).toMatchObject({
    kind: "text", textPreview: { text: "A".repeat(64 * 1024), truncated: true },
  });
  expect(data.at(-1)).toBe(0);
});

test("named code with invalid text inside the preview remains unreadable", () => {
  expect(() => previewDocument({
    name: "notes.ts", mimeType: "text/x-typescript", data: Uint8Array.of(0xff, 0),
  })).toThrow("can’t preview");
});
