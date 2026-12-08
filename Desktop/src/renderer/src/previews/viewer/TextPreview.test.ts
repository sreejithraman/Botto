import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { artifactTextPreview, type TextPreviewKind } from "@botto/core/presentation";
import { TextPreview } from "./TextPreview.tsx";

function render(name: string, kind: Exclude<TextPreviewKind, "markdown">, source: string) {
  const preview = artifactTextPreview(new TextEncoder().encode(source), "", kind);
  if ("error" in preview) throw new Error("Expected a text fixture.");
  return renderToStaticMarkup(createElement(TextPreview, { name, kind, ...preview }));
}

test("a code preview uses a monospace source block and excludes the truncated tail", () => {
  const markup = render("notes.txt", "text", "a".repeat(64 * 1024) + "TAIL");
  expect(markup).toContain('<pre class="viewer__code">');
  expect(markup).toContain("Preview truncated. Save to keep the full file.");
  expect(markup).not.toContain("TAIL");
});

test("a small CSV preview uses a table, while a truncated CSV uses readable source", () => {
  expect(render("garden.csv", "table", 'Plant,Quantity\n"Basil, Genovese",2\n')).toContain("<td>Basil, Genovese</td>");
  const large = render("garden.csv", "table", "Plant,Quantity\n" + "Mint,2\n".repeat(12_000));
  expect(large).not.toContain("<table>");
  expect(large).toContain("Preview truncated.");
  expect(large).toContain("Mint,2");
});

test("a wide CSV uses source without hiding any of its cells", () => {
  const source = "start," + "cell,".repeat(100) + "end";
  const markup = render("wide.csv", "table", source);
  expect(markup).not.toContain("<table>");
  expect(markup).not.toContain("Preview truncated.");
  expect(markup).toContain(source);
});
