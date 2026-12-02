import { readWorkDetails, splitWorkDetails } from "./workDetailsPayload";

test("unwraps nested tool output and keeps the failure and metadata", () => {
  const output = { output: "## Partial output\n\nRead **three** files.", error: "permission denied", exit_code: 2 };
  const details = readWorkDetails(JSON.stringify({ result: JSON.stringify(output), completed: false }));
  expect(details.preview).toBe("Error: permission denied · Exit code: 2 · Partial output Read three files.");
  expect(details.sections).toEqual([
    { title: "Result · Output", text: output.output, format: "markdown" },
    { title: "Details", text: '{\n  "error": "permission denied",\n  "exit_code": 2\n}', format: "json" },
    { title: "Details", text: '{\n  "completed": false\n}', format: "json" },
  ]);
});

test("retains exact number tokens, duplicate keys, and unrecognized content blocks", () => {
  const details = readWorkDetails(String.raw`{"content":[{"type":"text","text":"Read this"},{"id":123456789012345678901234567890,"id":-0.00e+12,"literal":"escaped \"quoted\""}]}`);
  expect(details.sections).toContainEqual({ title: "Content · 1 · Text", text: "Read this", format: "markdown" });
  expect(details.sections[2].text).toContain('"id": 123456789012345678901234567890');
  expect(details.sections[2].text).toContain('"id": -0.00e+12');
  expect(details.sections[2].text).toContain('escaped');
});

test.each([
  "  plain\ntext ",
  "[1,]",
  "{broken",
  '"quoted string"',
  `{"output":"${"é".repeat(132_000)}"}`,
  `${"[".repeat(33)}0${"]".repeat(33)}`,
])("keeps non-JSON output and over-limit JSON verbatim", (text) => {
  expect(readWorkDetails(text).sections).toEqual([{ format: "plain", text }]);
});

test("short runs preserve every byte and avoid splitting a surrogate pair", () => {
  const text = `${"a".repeat(511)}😀\n${"Second line\n".repeat(500)}`;
  const runs = splitWorkDetails(text);
  expect(runs.join("")).toBe(text);
  expect(runs[0]).toBe("a".repeat(511));
  expect(runs[1]).toMatch(/^😀\n/);
  expect(runs.every((run) => run.length <= 512)).toBe(true);
});
