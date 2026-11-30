// Rich replies rendered to markup: what reads as prose and code, and when file actions are withdrawn.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import type { Message } from "../../../contract/model.ts";
import type { BottoService } from "../../../contract/service.ts";
import { RichReply } from "./RichReply.tsx";

const service = {} as BottoService;
const reply = (text: string, fields: Partial<Message> = {}): Message => ({ id: "m", role: "assistant", text, attachments: [], ...fields });
const render = (message: Message, options: { withdrawn?: boolean; spaceId?: string | undefined; isStreaming?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(RichReply, {
      message,
      isStreaming: options.isStreaming ?? false,
      service,
      spaceId: "spaceId" in options ? options.spaceId : "space",
      ...(options.withdrawn ? { withdrawn: true } : {}),
    }),
  );

describe("rich replies", () => {
  test("Markdown and code render as elements, raw HTML as its source", () => {
    const html = render(reply("# Plan\n\n**Bold** <b>raw</b>\n\n```js\nconst a = 1;\n```"));
    expect(html).toContain("<h3");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("&lt;b&gt;");
    expect(html).not.toContain("<b>raw</b>");
    expect(html).toContain('class="hljs-keyword">const</span>');
  });

  test("files a reply delivers become cards, a delivered-only line leaves the prose", () => {
    const html = render(reply("Done.\n\nMEDIA:/host/out/report.pdf\n"));
    expect(html).not.toContain("MEDIA:");
    expect(html).toContain('aria-label="Preview report.pdf"');
    expect(html).toContain("Files in this reply".replace("Files", "File"));
  });

  test("a repeated message shows its files with their actions withdrawn (ADR 0015)", () => {
    const message = reply("See MEDIA:/host/a.png and [notes](./notes.md).\n\n::preview{file='page.html'}");
    const live = render(message);
    expect(live).not.toContain("disabled");
    const withdrawn = render(message, { withdrawn: true });
    const buttons = withdrawn.match(/<button[^>]*class="(file-chip|file-card__open)"[^>]*>/gu) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const button of buttons) expect(button).toContain("disabled");
    expect(withdrawn).toContain("can’t open from here");
  });

  test("files can't open without the Space that shows them, or before a streaming reply settles", () => {
    expect(render(reply("MEDIA:/host/a.png"), { spaceId: undefined })).toMatch(/class="file-card__open"[^>]*disabled/u);
    expect(render(reply("::preview{file='page.html'}"), { isStreaming: true })).toContain("It opens once this work finishes.");
  });

  test("files a reply asks to preview wait while its conversation is still working", () => {
    const message = reply("::preview{file='page.html'}");
    const markup = renderToStaticMarkup(createElement(RichReply, { message, isStreaming: false, service, spaceId: "space", filesSettled: false }));
    expect(markup).toMatch(/aria-label="Preview page.html"[^>]*disabled|disabled[^>]*aria-label="Preview page.html"/u);
    expect(markup).toContain("It opens once this work finishes.");
  });

  test("references survive Markdown that would split them", () => {
    for (const text of ["Icon: MEDIA:/host/out/logo@2x.png done", "See MEDIA:/Users/me/Sites/www.example.com/index.html now", "Star MEDIA:/tmp/*x*.png here", "Q MEDIA:\"/host/a &amp; b.pdf\" here"]) {
      const html = render(reply(text));
      expect(html, text).not.toContain("MEDIA:");
      expect(html, text).not.toContain("mailto:");
      expect(html, text).not.toContain("http://www");
      expect(html, text).toContain('class="file-chip"');
    }
  });

  test("other roles stay plain text", () => {
    expect(render(reply("```html\n<script>x</script>\n```", { role: "tool" }))).toBe(
      '<p class="reply-text">```html\n&lt;script&gt;x&lt;/script&gt;\n```</p>',
    );
  });
});
