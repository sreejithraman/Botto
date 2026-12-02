import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { Markdown } from "./Markdown.tsx";

test("renders GitHub tables, strikethrough and surrounding reply prose", () => {
  const source = [
    "Use ~~yesterday's plan~~ the new plan.",
    "",
    "| Name | Count |",
    "| --- | ---: |",
    "| **Pip** | ~~2~~ 3 |",
    "",
    "See <https://example.com>.",
  ].join("\n");
  const markup = renderToStaticMarkup(createElement(Markdown, { source }));

  expect(markup).toContain("<p>Use <del>yesterday&#x27;s plan</del> the new plan.</p>");
  expect(markup).toContain('<table><thead><tr><th scope="col">Name</th><th class="md__cell--right" scope="col">Count</th></tr></thead>');
  expect(markup).toContain('<tbody><tr><td><strong>Pip</strong></td><td class="md__cell--right"><del>2</del> 3</td></tr></tbody></table>');
  expect(markup).toContain("<p>See <span>https://example.com</span>.</p>");
});
