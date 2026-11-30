// The Swift cases from Tests/BottoCoreTests/ReplyContentTests.swift.
import { describe, expect, test } from "vitest";

import type { MessageRole } from "../../../contract/model.ts";
import { type ReplyBlock, replyBlocks } from "./replyBlocks.ts";

const reply = (text: string, isStreaming = false) => replyBlocks({ role: "assistant", text }, isStreaming);
const joined = (blocks: readonly ReplyBlock[]) => blocks.map((block) => block.raw).join("");
const kinds = (blocks: readonly ReplyBlock[]) =>
  blocks.map((block) =>
    block.kind === "code" ? `code:${block.language ?? ""}` : block.kind === "preview" ? `preview:${block.format}` : block.kind,
  );
const files = (blocks: readonly ReplyBlock[]) => blocks.flatMap((block) => (block.kind === "file" ? [block.file.attachment.path] : []));

describe("reply blocks", () => {
  test("a host file preview keeps the text around it", () => {
    const text = `Before\r\n::preview{file="/Users/example.world/.hermes/workspace/inline-visual-test.html" height='480'}\r\nAfter`;
    const blocks = reply(text);
    expect(kinds(blocks)).toEqual(["text", "file", "text"]);
    const block = blocks[1];
    expect(block?.kind === "file" && block.file).toEqual({
      attachment: { name: "inline-visual-test.html", path: "/Users/example.world/.hermes/workspace/inline-visual-test.html", mimeType: "text/html" },
      height: 480,
    });
    expect(joined(blocks)).toBe(text);
    expect(reply(text, true)[1]?.isComplete).toBe(false);
  });

  test.each([
    '`::preview{file="a.html"}`',
    '\\::preview{file="a.html"}',
    '    ::preview{file="a.html"}',
    '> ::preview{file="a.html"}',
    '::preview{file="https://example.com/a.html"}',
    '::preview{file="//host/a.html"}',
    '::preview{file="a.html"',
    "::preview{file=a.html}",
    '::preview{file=""}',
    '```text\n::preview{file="a.html"}\n```',
    '`\n::preview{file="a.html"}\n`',
  ])("examples and invalid directives stay source: %j", (text) => {
    expect(files(reply(text))).toEqual([]);
    expect(joined(reply(text))).toBe(text);
  });

  test("directive attributes are case-blind and the height is bounded", () => {
    const [block] = reply("::preview{File='reports/a b.HTML' height='9000'}");
    expect(block?.kind === "file" && block.file).toMatchObject({ height: 1200, attachment: { path: "reports/a b.HTML" } });
    for (const role of ["user", "tool", "system"] as MessageRole[]) {
      expect(kinds(replyBlocks({ role, text: "::preview{file='a.html'}" }))).toEqual(["text"]);
    }
  });

  test.each(["A literal backtick: `\n\n", "`\n\n`\n\n", "`unmatched\n"])("an unmatched backtick doesn't hide a later directive: %j", (prefix) => {
    const text = `${prefix}::preview{file='report.html'}`;
    expect(files(reply(text))).toEqual(["report.html"]);
    expect(joined(reply(text))).toBe(text);
  });

  test("code spans can't cross fences to hide a directive", () => {
    const text = "Use the ` character to quote code.\n```text\nExample\n```\n::preview{file='report.html'}\nThen open `report.html`.";
    expect(files(reply(text))).toEqual(["report.html"]);
    expect(joined(reply(text))).toBe(text);
  });

  test.each(["# Report", "> A quote", "- A list", "1. A list", "---", "Title\n==="])("block boundaries don't join backticks: %j", (boundary) => {
    const text = `Use the \` character.\n${boundary}\n::preview{file='report.html'}\nThen open \`report.html\`.`;
    expect(files(reply(text))).toEqual(["report.html"]);
  });

  test.each(["```", "~~~"])("nested fenced examples never preview: %s", (fence) => {
    const text = `- ${fence}text\n  ::preview{file='example.html'}\n  ${fence}\n\n::preview{file='report.html'}\n\n\`\`\`html\n<p>Live HTML</p>\n\`\`\``;
    const blocks = reply(text);
    expect(files(blocks)).toEqual(["report.html"]);
    expect(kinds(blocks).at(-1)).toBe("preview:html");
    expect(joined(blocks)).toBe(text);
  });

  test("text, code and previews keep their order", () => {
    const text = "Before\n\n```html\n<b>Hello</b>\n```\nAfter\n\n~~~swift\nprint(1)\n~~~\nEnd";
    const blocks = reply(text);
    expect(kinds(blocks)).toEqual(["text", "preview:html", "text", "code:swift", "text"]);
    expect(blocks.map((block) => block.source)).toEqual(["Before\n\n", "<b>Hello</b>\n", "After\n\n", "print(1)\n", "End"]);
    expect(joined(blocks)).toBe(text);
  });

  test.each(["user", "tool", "system"] as MessageRole[])("%s messages never become rich", (role) => {
    const text = "```html\n<script>alert(1)</script>\n```";
    expect(replyBlocks({ role, text })).toEqual([{ id: 0, kind: "text", source: text, raw: text, isComplete: true }]);
  });

  test("matching fences, Unicode and line endings", () => {
    const text = "前\r\n  ~~~~sVg\r\n<svg/>\r\n~~~\r\n```\r\n~~~~ trailing\r\n   ~~~~~\t\r\n後";
    const blocks = reply(text);
    expect(kinds(blocks)).toEqual(["text", "preview:svg", "text"]);
    expect(blocks[1]?.source).toBe("<svg/>\r\n~~~\r\n```\r\n~~~~ trailing\r\n");
    expect(joined(blocks)).toBe(text);
    // IDs are offsets in the message's UTF-16 text, where BottoCore counts UTF-8 bytes.
    expect(blocks[1]?.id).toBe(3);
  });

  test.each(["<b>prose</b>", "    ```html\nhi\n    ```", "> ```html\n> hi\n> ```", "```html`bad\nhi\n```", "`<svg/>`", "graph LR; A-->B"])(
    "previews aren't inferred: %j",
    (text) => {
      expect(kinds(reply(text)).some((kind) => kind.startsWith("preview"))).toBe(false);
      expect(joined(reply(text))).toBe(text);
    },
  );

  test("nested examples don't close the outer fence", () => {
    const text = "````markdown\n```html\n<b>example</b>\n```\n````\n~~~HTM\n<p>preview</p>\n~~~";
    expect(kinds(reply(text))).toEqual(["code:markdown", "preview:html"]);
    expect(joined(reply(text))).toBe(text);
    expect(reply("")).toEqual([]);
  });

  test("oversized previews stay complete code", () => {
    const html = "é".repeat(65_537);
    const text = `\`\`\`html\n${html}\n\`\`\``;
    const [block] = reply(text);
    expect(block).toMatchObject({ kind: "code", language: "html", source: `${html}\n`, raw: text, isComplete: true });
    expect(kinds(reply(`~~~mermaid\n${"A-->B\n".repeat(3_000)}~~~`))).toEqual(["code:mermaid"]);
  });

  test("streaming waits for an unambiguous close and keeps finished blocks", () => {
    const prefix = "🌿 Intro\n```HTML\n<button>Local</button>\n```";
    const provisional = reply(prefix, true);
    expect(provisional.at(-1)).toMatchObject({ kind: "code", language: "html", isComplete: false });
    const closed = reply(`${prefix}\n`, true);
    const more = reply(`${prefix}\nLater\n~~~mermaid\ngraph LR\nA-->B`, true);
    expect(kinds(closed).at(-1)).toBe("preview:html");
    expect(more.slice(0, 2)).toEqual(closed);
    expect(more.at(-1)?.isComplete).toBe(false);
    expect(kinds(reply(prefix)).at(-1)).toBe("preview:html");
    expect(reply(`${prefix}x`, true).at(-1)?.isComplete).toBe(false);
  });
});
