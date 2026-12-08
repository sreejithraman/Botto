import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { artifactTextPreview, type TextPreviewKind } from "@botto/core/presentation";
import { TextPreview } from "./TextPreview.tsx";

function render(name: string, kind: Exclude<TextPreviewKind, "markdown">, source: string, mimeType = "") {
  const bytes = new TextEncoder().encode(source);
  const preview = artifactTextPreview(bytes, mimeType, kind);
  if ("error" in preview) throw new Error("Expected a text fixture.");
  return renderToStaticMarkup(createElement(TextPreview, { name, mimeType, byteCount: bytes.length, kind, preview }));
}

test("a code preview uses a monospace source block and excludes the truncated tail", () => {
  const markup = render("notes.txt", "text", "a".repeat(64 * 1024) + "TAIL");
  expect(markup).toContain('<pre class="viewer__code">');
  expect(markup).toContain("To keep the full file, choose Save… from its file card.");
  expect(markup).not.toContain("TAIL");
});

test("caps line numbers for a full-file text preview", () => {
  const text = "line\n".repeat(20_001);
  const markup = renderToStaticMarkup(createElement(TextPreview, {
    name: "LICENSE", mimeType: "application/octet-stream", byteCount: text.length,
    kind: "text", preview: { text, truncated: false },
  }));
  expect(markup).toContain("20000\n</pre>");
  expect(markup).toContain(text);
});

test("a small CSV preview uses a table, while a truncated CSV uses readable source", () => {
  const table = render("garden.csv", "table", 'Plant,Quantity\n"Basil, Genovese",2\n');
  expect(table).toContain(">Basil, Genovese</td>");
  expect(table).toContain('<td data-numeric="true">2</td>');
  const large = render("garden.csv", "table", "Plant,Quantity\n" + "Mint,2\n".repeat(12_000));
  expect(large).not.toContain("<table>");
  expect(large).toContain("Showing about");
  expect(large).toContain("Mint,2");
});

test("a wide CSV uses source without hiding any of its cells", () => {
  const source = "start," + "cell,".repeat(100) + "end";
  const markup = render("wide.csv", "table", source);
  expect(markup).not.toContain("<table>");
  expect(markup).not.toContain("keep the full file");
  expect(markup).toContain(source);
});

test("separates tab-delimited fields by MIME type when the filename has no extension", () => {
  const markup = render("measurements", "table", "Plant\tQuantity\nMint\t2\n", "text/tab-separated-values; charset=utf-8");
  expect(markup).toContain(">Plant</th>");
  expect(markup).toContain('<td data-numeric="true">2</td>');
});

test("formatted JSON offers Source and hides formatted line numbers", () => {
  const markup = render("plan.json", "json", '{"mint":2}\n');
  expect(markup).toContain(">Formatted</button>");
  expect(markup).toContain(">Source</button>");
  expect(markup).not.toContain("viewer__gutter");
});
