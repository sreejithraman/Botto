import { decodeArtifactText, decodeArtifactTextAsync, safeArtifactFilename } from "@botto/core/presentation";

const text = (data: number[], mimeType = "text/plain") => decodeArtifactText(Uint8Array.from(data), mimeType);

test.each([
  [[0xef, 0xbb, 0xbf, 0xc3, 0xa9], "text/plain; charset=unsupported", "é"],
  [[0xff, 0xfe, 0x3d, 0xd8, 0x0a, 0xde], "text/plain", "😊"],
  [[0xfe, 0xff, 0x00, 0x41], "text/plain", "A"],
  [[0xff, 0xfe, 0, 0, 0x42, 0xf6, 1, 0], "text/plain", "🙂"],
  [[0, 0, 0xfe, 0xff, 0, 1, 0xf6, 0x42], "text/plain", "🙂"],
  [[0, 65], 'text/plain; Charset = "UTF-16BE"', "A"],
  [[0, 0, 0, 65], "text/plain; charset=utf-32be", "A"],
  [[65, 13, 10], "text/plain; charset=ascii", "A\r\n"],
  [[], "text/plain", ""],
])("strictly decodes valid input %p", (bytes, mime, expected) => {
  expect(text(bytes, mime)).toEqual({ text: expected });
});

test.each([
  [[0xc0, 0x80], "text/plain"],
  [[0xe2, 0x82], "text/plain"],
  [[0xed, 0xa0, 0x80], "text/plain"],
  [[0xf4, 0x90, 0x80, 0x80], "text/plain"],
  [[0x80], "text/plain; charset=ascii"],
  [[0xff, 0xfe, 0x41], "text/plain"],
  [[0xff, 0xfe, 0, 0xd8, 0x41, 0], "text/plain"],
  [[0, 0, 0xfe, 0xff, 0, 0x11, 0, 0], "text/plain"],
  [[65, 0], "text/plain"],
  [[0xff, 0xfe, 0, 0, 0, 0, 0, 0], "text/plain"],
])("rejects malformed Unicode or embedded NUL %p", (bytes, mime) => {
  expect(text(bytes, mime)).toEqual({ error: "invalidText" });
});

test("rejects an unsupported charset and never guesses unmarked UTF-16", () => {
  expect(text([65], "text/plain; charset=latin1")).toEqual({ error: "unsupportedEncoding" });
  expect(text([65, 0])).toEqual({ error: "invalidText" });
});

test.each([
  ["..\\..\\notes.txt", "notes.txt"], ["/", "File"], ["..", "File"], ["\0", "File"],
  ["a:b.txt", "ab.txt"], [" /tmp/folder/CON.txt ", "File.txt"], ["a?.pdf", "a?.pdf"],
  ["chapter. ", "chapter"], ["file%2Fname.txt", "file%2Fname.txt"],
  ["re\u200Fpo\u200Drt.\u2060pdf", "report.pdf"], ["C\u00ADON.txt", "File.txt"],
  ["\u200B\uFEFF", "File"], ["photo-😀.png", "photo-😀.png"],
])("bounds %j to one safe filename", (name, expected) => {
  expect(safeArtifactFilename(name)).toBe(expected);
});

test("keeps the extension and bounds Unicode by UTF-8 bytes", () => {
  const name = safeArtifactFilename(`${"👩".repeat(400)}.pdf`);
  expect(name.endsWith(".pdf")).toBe(true);
  expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(200);
  expect(name).not.toContain("�");
});

test("decodes a multi-megabyte file in turns and rejects a malformed tail", async () => {
  const bytes = new Uint8Array(3 * 1024 * 1024).fill(65);
  let nextTurn = false;
  setTimeout(() => { nextTurn = true; }, 0);
  const result = await decodeArtifactTextAsync(bytes, "text/plain", new AbortController().signal);
  expect(nextTurn).toBe(true);
  expect("text" in result && result.text.length).toBe(bytes.length);
  bytes.set([0xc0, 0x80], bytes.length - 2);
  expect(await decodeArtifactTextAsync(bytes, "text/plain", new AbortController().signal)).toEqual({ error: "invalidText" });
});

test("stops a long decode once the selected page retires", async () => {
  const controller = new AbortController();
  const bytes = new Uint8Array(3 * 1024 * 1024).fill(65);
  setTimeout(() => controller.abort(), 0);
  await expect(decodeArtifactTextAsync(bytes, "text/plain", controller.signal)).rejects.toThrow("cancelled");
});
