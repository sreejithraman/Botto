// The Swift cases from Tests/BottoCoreTests/ArtifactReferenceTests.swift, and its shared fixture.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { referenceParts } from "./references.ts";

const fixtures = join(import.meta.dirname, "../../../../../Tests/BottoCoreTests/Fixtures/ArtifactReferences");

type Segment = string | { readonly name: string; readonly path: string; readonly mimeType?: string };
const file = (name: string, path: string, mimeType?: string): Segment => (mimeType ? { name, path, mimeType } : { name, path });

/** BottoCore's `segments(in:)`: text, or the attachment a reference names. */
function segments(text: string, withTypes = true): Segment[] {
  return referenceParts(text).map((part) =>
    part.kind === "text"
      ? part.text
      : file(part.attachment.name, part.attachment.path, withTypes ? part.attachment.mimeType : undefined),
  );
}

describe("file references in prose", () => {
  test("project mixed text and keep every character", () => {
    const raw = "Ready: MEDIA:/host/reports/result.pdf\nFinished.";
    expect(segments(raw)).toEqual(["Ready: ", file("result.pdf", "/host/reports/result.pdf", "application/pdf"), "\nFinished."]);
    const parts = referenceParts(raw);
    expect(parts.map((part) => (part.kind === "text" ? part.text : raw.slice(part.start, part.end))).join("")).toBe(raw);
    expect(parts[1]).toMatchObject({ provenance: "delivered" });
  });

  test("keep code examples and incomplete streaming syntax", () => {
    const raw = "`MEDIA:/host/example.pdf` and ``MEDIA:/host/other.pdf`` then MEDIA:/host/real.pdf";
    expect(segments(raw)).toEqual([
      "`MEDIA:/host/example.pdf` and ``MEDIA:/host/other.pdf`` then ",
      file("real.pdf", "/host/real.pdf", "application/pdf"),
    ]);
    const examples = [
      "```text\nMEDIA:/host/example.pdf\n```",
      "~~~\nMEDIA:/host/example.pdf\n~~~",
      "````text\n```\nMEDIA:/host/example.pdf\n````",
      "`MEDIA:/host/incomplete.pdf",
      "MEDIA:",
      "MEDIA:/",
      'MEDIA:"/host/incomplete.pdf',
      "MEDIA:<>",
      "    MEDIA:/host/indented.pdf",
    ];
    for (const text of examples) expect(segments(text), text).toEqual([text]);
  });

  test("read delimited MEDIA values and local file URLs in order", () => {
    const raw = `MEDIA:"/host/Q3 report.pdf" + MEDIA:</host/a (1).txt> + MEDIA:'/host/chart.svg' + file:///host/a%20b.csv.`;
    expect(segments(raw)).toEqual([
      file("Q3 report.pdf", "/host/Q3 report.pdf", "application/pdf"),
      " + ",
      file("a (1).txt", "/host/a (1).txt", "text/plain"),
      " + ",
      file("chart.svg", "/host/chart.svg", "image/svg+xml"),
      " + ",
      file("a b.csv", "/host/a b.csv", "text/csv"),
      ".",
    ]);
    expect(referenceParts(raw).filter((part) => part.kind === "file").map((part) => part.kind === "file" && part.provenance)).toEqual([
      "delivered",
      "delivered",
      "delivered",
      "referenced",
    ]);
  });

  test("read explicit Markdown paths with nested and escaped delimiters", () => {
    const raw = String.raw`Before [build [one]](/host/build(1)/report.pdf "Report") ![a\]b](</host/a b.png>) [notes]("./a (2).txt") [home](~/notes.md) [up](../notes.md) [escaped](/host/a\)b.pdf) after`;
    expect(segments(raw)).toEqual([
      "Before ",
      file("report.pdf", "/host/build(1)/report.pdf", "application/pdf"),
      " ",
      file("a b.png", "/host/a b.png", "image/png"),
      " ",
      file("a (2).txt", "./a (2).txt", "text/plain"),
      " ",
      file("notes.md", "~/notes.md", "text/markdown"),
      " ",
      file("notes.md", "../notes.md", "text/markdown"),
      " ",
      file("a)b.pdf", "/host/a)b.pdf", "application/pdf"),
      " after",
    ]);
  });

  test("keep standalone @file placements and full path identities", () => {
    const raw =
      "First\n\n@file:`/host/Q3 report.pdf`\n\n@file:src/notes.txt\n\n@file:~/notes.txt\n\n@file:/a/result.pdf\n\n@file:/b/result.pdf\n\n@file:/a/result.pdf\nLast";
    expect(segments(raw, false)).toEqual([
      "First\n\n",
      file("Q3 report.pdf", "/host/Q3 report.pdf"),
      "\n\n",
      file("notes.txt", "src/notes.txt"),
      "\n\n",
      file("notes.txt", "~/notes.txt"),
      "\n\n",
      file("result.pdf", "/a/result.pdf"),
      "\n\n",
      file("result.pdf", "/b/result.pdf"),
      "\n\n",
      file("result.pdf", "/a/result.pdf"),
      "\nLast",
    ]);
  });

  test("preserve every unsupported and malformed example in the shared fixture", () => {
    const examples = JSON.parse(readFileSync(join(fixtures, "preserved-text.json"), "utf8")) as string[];
    expect(examples.length).toBeGreaterThan(40);
    for (const text of examples) expect(segments(text), `Preserve: ${text}`).toEqual([text]);
    expect(segments("")).toEqual([]);
  });

  test("streaming completion and display names", () => {
    const partial = "Report: [download](</host/Q3 report.pdf>";
    expect(segments(partial)).toEqual([partial]);
    expect(segments(`${partial})`)).toEqual(["Report: ", file("Q3 report.pdf", "/host/Q3 report.pdf", "application/pdf")]);
    const cases: [string, Segment][] = [
      ["MEDIA:`/host/a b.pdf`", file("a b.pdf", "/host/a b.pdf")],
      ['@file:"./a b.txt"', file("a b.txt", "./a b.txt")],
      ["@file:'../a b.txt'", file("a b.txt", "../a b.txt")],
      ["file://localhost/host/%E6%97%A5%E6%9C%AC.pdf", file("日本.pdf", "/host/日本.pdf")],
      ["MEDIA:/host/Dockerfile", file("Dockerfile", "/host/Dockerfile")],
      ["[unknown](/host/file.unknown-botto-artifact)", file("file.unknown-botto-artifact", "/host/file.unknown-botto-artifact")],
      [String.raw`[backslash](/host/a\b.pdf)`, file(String.raw`a\b.pdf`, String.raw`/host/a\b.pdf`)],
      ["[percent](/host/100%20literal.pdf)", file("100%20literal.pdf", "/host/100%20literal.pdf")],
    ];
    for (const [text, expected] of cases) expect(segments(text, false), text).toEqual([expected]);
  });

  test("file URLs read as Foundation's URLComponents reads them", () => {
    expect(segments("file:///host/café.pdf", false)).toEqual([file("café.pdf", "/host/café.pdf")]);
    expect(segments("file:///host/a[1].pdf", false)).toEqual([file("a[1].pdf", "/host/a[1].pdf")]);
    expect(segments("file:///host/100%.pdf", false)).toEqual([file("100%.pdf", "/host/100%.pdf")]);
    for (const text of ["file:///host/a%FF.pdf", "file://user@localhost/a.pdf", "file://localhost:80/a.pdf"]) expect(segments(text), text).toEqual([text]);
  });

  test("quoted @file values keep literal punctuation", () => {
    expect(segments(`@file:"/host/Alice's [final] report.pdf"`, false)).toEqual([
      file("Alice's [final] report.pdf", "/host/Alice's [final] report.pdf"),
    ]);
    expect(segments(String.raw`[download](/host/a\"b.pdf)`, false)).toEqual([file('a"b.pdf', '/host/a"b.pdf')]);
  });
});
