import { FakeBottoService } from "@botto/core/fake";
import { replyBlocks } from "@botto/core/presentation";
import { RichReply, RichReplyOriginContext } from "./RichReply";
import type { Message } from "@botto/core/contract";
import * as Clipboard from "expo-clipboard";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { performance } from "node:perf_hooks";
import { StyleSheet } from "react-native";
import { performanceChunks, performanceHistory } from "./performanceFixture";
import { SpaceTranscript, type SpaceTranscriptProps } from "./SpaceTranscript";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("../../modules/botto-rich-content/BottoRichContent", () => ({
  __esModule: true, default: require("react-native").View, FileViewport: require("react-native").View,
}));

const assistant = (id: string, text: string): Message => ({ id, text, role: "assistant", attachments: [] });
const oldest = assistant("older", "An older reply.");
const latest = assistant("latest", "The newest reply.");

const defaults: SpaceTranscriptProps = {
  messages: [oldest, latest], requests: [], hasEarlierMessages: false, isWorking: false, isTyping: false,
  botName: "Pip", tone: "light", onAtLatestChange: () => {}, onLayout: () => {},
};

function renderTranscript(props: Partial<SpaceTranscriptProps> = {}) {
  return <SpaceTranscript {...defaults} {...props} />;
}

test("keeps Latest messages a deliberate action while the reader is looking through history", async () => {
  const onAtLatestChange = jest.fn();
  const view = await render(renderTranscript({ onAtLatestChange }));
  const list = screen.getByTestId("chat-transcript");
  const event = { nativeEvent: { contentOffset: { x: 0, y: 240 } } };
  await fireEvent(list, "scrollBeginDrag", event);
  await fireEvent(list, "scrollEndDrag", event);
  expect(onAtLatestChange).toHaveBeenLastCalledWith(false);

  await view.rerender(renderTranscript({ isWorking: true, onAtLatestChange }));
  expect(screen.getByTestId("chat-working-indicator")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Latest messages" })).toBeNull();

  await view.rerender(renderTranscript({
    isWorking: true, isTyping: true, messages: [oldest, latest, assistant("incoming", "New streamed text")], onAtLatestChange,
  }));
  expect(screen.getByTestId("chat-typing-indicator")).toBeVisible();
  expect(screen.getByText("An older reply.")).toBeVisible();
  expect(screen.getByText("New streamed text")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Latest messages" }));
  expect(screen.queryByRole("button", { name: "Latest messages" })).toBeNull();
  expect(onAtLatestChange).toHaveBeenLastCalledWith(true);
});

test("leaves the native footer as an anchor when the only reply is growing", async () => {
  await render(renderTranscript({ messages: [latest], isWorking: true, isTyping: true }));
  const list = screen.getByTestId("chat-transcript");
  const event = { nativeEvent: { contentOffset: { x: 0, y: 240 } } };
  await fireEvent(list, "scrollBeginDrag", event);
  await fireEvent(list, "scrollEndDrag", event);

  // FlatList passes the header, reply and footer to the native scroll view.
  expect(screen.getByTestId("chat-transcript").props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 2 });
});

test("greets with the bot in an empty Space and says how to pick it up while offline", async () => {
  const view = await render(renderTranscript({ messages: [] }));
  expect(screen.getByRole("header", { name: "Hello, Pip." })).toBeVisible();
  expect(screen.getByText(/This is a good place to start\./u)).toBeVisible();

  await view.rerender(renderTranscript({ messages: [], offline: true }));
  expect(screen.getByText(/Reconnect to pick this space up\./u)).toBeVisible();
  expect(screen.queryByText(/This is a good place to start/u)).toBeNull();
});

test("renders headings, separated paragraphs and highlighted code on one read-only text surface", async () => {
  const reply = assistant("formatted", "# A heading\n\nFirst **paragraph**.\n\nSecond *paragraph*.\n\n```javascript\nconst answer = 42;\n```");
  await render(renderTranscript({ messages: [reply] }));

  const surface = screen.getByTestId("transcript-text-formatted");
  expect(surface.props.editable).toBe(false);
  expect(surface.props.multiline).toBe(true);
  expect(surface).toHaveTextContent(/A heading\s+First paragraph\.\s+Second paragraph\.\s+const answer = 42;/);
  expect(screen.getByText("const", { exact: true })).toBeVisible();
});

test("web and email autolinks show their destination once", async () => {
  const reply = assistant("links", "<https://example.com>, [https://example.org](https://example.org), and <pip@example.com>");
  await render(renderTranscript({ messages: [reply] }));
  expect(screen.getByTestId("transcript-text-links")).toHaveTextContent("https://example.com, https://example.org, and pip@example.com");
});

test("strikes through text in a GitHub-flavored reply", async () => {
  await render(renderTranscript({ messages: [assistant("strike", "Use ~~the old plan~~ the new plan.")] }));

  expect(screen.getByText("the old plan", { exact: true })).toHaveStyle({ textDecorationLine: "line-through" });
  expect(screen.getByTestId("transcript-text-strike")).toHaveTextContent("Use the old plan the new plan.");
});

test("renders a GitHub-flavored table with headers and aligned cells", async () => {
  const source = "| Name | Count |\n| --- | ---: |\n| Pip | 12 |";
  await render(renderTranscript({ messages: [assistant("table", source)] }));

  const table = within(screen.getByLabelText("Table"));
  expect(table.getByRole("header", { name: "Name" })).toBeVisible();
  expect(table.getByRole("header", { name: "Count" })).toHaveStyle({ textAlign: "right" });
  expect(table.getByText("Pip")).toBeVisible();
  expect(table.getByText("12")).toBeVisible();
  expect(table.queryByText(/\|/u)).toBeNull();
});

test("refreshes native table text on appearance and stream completion while keeping the scroller", async () => {
  const messages = [assistant("table", "| Name |\n| --- |\n| Pip |")];
  const view = await render(renderTranscript({ messages, isWorking: true }));
  const scroller = screen.getByLabelText("Table");
  const header = () => within(scroller).getByRole("header", { name: "Name" });
  const lightHeader = header();

  await view.rerender(renderTranscript({ messages, isWorking: true, tone: "dark" }));
  expect(screen.getByLabelText("Table")).toBe(scroller);
  const darkHeader = header();
  expect(darkHeader).not.toBe(lightHeader);

  await view.rerender(renderTranscript({ messages, tone: "dark" }));
  expect(screen.getByLabelText("Table")).toBe(scroller);
  expect(header()).not.toBe(darkHeader);
});

test("keeps a wide table inside its message and scrolls across all columns", async () => {
  const source = "| Day | Area | Stop | Time | Cost | Note |\n| --- | --- | --- | --- | --- | --- |\n" +
    "| Friday | Alfama | Lookout | Morning | Free | Bring water |";
  await render(renderTranscript({ messages: [assistant("wide", source)] }));

  const table = within(screen.getByTestId("transcript-message-wide")).getByLabelText("Table");
  expect(table.props.horizontal).toBe(true);
  expect(table).toHaveStyle({ maxWidth: "100%" });
  expect(StyleSheet.flatten(table.props.contentContainerStyle)).toHaveProperty("flexDirection", "column");
  expect(StyleSheet.flatten(table.props.contentContainerStyle)?.width).toBeGreaterThan(390);
  expect(within(table).getAllByRole("header")).toHaveLength(6);
  expect(within(table).getByText("Bring water")).toBeVisible();
});

test("keeps a quoted table in order with formatted prose, code, tasks and autolinks", async () => {
  const source = [
    "First **paragraph**.",
    "",
    "Second paragraph with `~~literal~~`.",
    "",
    "> | Change |",
    "> | --- |",
    "> | ~~Old stop~~ New stop |",
    "",
    "- [x] Check in",
    "- [ ] Pack",
    "",
    "See www.example.com or pip@example.com.",
    "",
    "```javascript",
    "const answer = 42;",
    "```",
  ].join("\n");
  await render(renderTranscript({ messages: [assistant("mixed", source)] }));

  expect(screen.getByTestId("transcript-text-mixed")).toHaveTextContent(/First paragraph\.\s+Second paragraph with ~~literal~~\./u);
  const table = within(screen.getByLabelText("Table"));
  expect(table.getByText("Old stop", { exact: true })).toHaveStyle({ textDecorationLine: "line-through" });
  expect(screen.getByTestId("transcript-text-mixed-part-2")).toHaveTextContent(
    /☑ Check in\s+☐ Pack\s+See www\.example\.com or pip@example\.com\.\s+const answer = 42;/u,
  );
  expect(screen.getByText("const", { exact: true })).toBeVisible();
});

test("preserves duplicate occurrences as text and keeps silence-like replies visible", async () => {
  await render(renderTranscript({
    messages: [assistant("same", "NO REPLY"), assistant("same", "Silent.")], hasEarlierMessages: true,
  }));
  expect(screen.getAllByTestId("transcript-message-same")).toHaveLength(2);
  expect(screen.getByText("NO REPLY")).toBeVisible();
  expect(screen.getByText("Silent.")).toBeVisible();
  expect(screen.getByTestId("chat-earlier-history")).toBeVisible();
  expect(screen.getAllByTestId("transcript-text-same").map((text) => text.props.dataDetectorTypes)).toEqual(["none", "none"]);
});

test("the 400-message fixture starts at message 399 and renders a bounded window while streaming", async () => {
  const history = performanceHistory();
  const start = performance.now();
  const view = await render(renderTranscript({ messages: history }));
  const opened = performance.now();
  const finalHistory = screen.getByTestId("transcript-text-performance-399");
  expect(finalHistory).toHaveTextContent(/Paragraph 7\..*words arrive\./);
  expect(screen.queryAllByTestId(/^transcript-message-performance-\d+$/)).toHaveLength(12);
  expect(screen.queryByTestId("transcript-message-performance-0")).toBeNull();

  const streamStart = performance.now();
  for (const reply of performanceChunks()) {
    await view.rerender(renderTranscript({ isWorking: true, isTyping: true, messages: [...history, reply] }));
  }
  expect(screen.getByTestId("transcript-text-performance-reply-1")).toHaveTextContent(/Performance stream 1 complete\.$/);
  console.info(JSON.stringify({ list: "SpaceTranscript", initialRows: 12, openMs: Math.round(opened - start),
    streamMs: Math.round(performance.now() - streamStart) }));
}, 30_000);

test("opens one Work details sheet for a contiguous tool group, expands its payload and closes", async () => {
  const tool = (id: string, toolName: string, text: string): Message => ({ id, toolName, text, role: "tool", attachments: [] });
  const first = tool("find", "Find notes", "notes/day-one.md");
  const second = tool("read", "Read notes", "hello");
  const view = await render(renderTranscript({ messages: [oldest, first, second], isWorking: true }));
  await fireEvent.press(screen.getByRole("button", { name: "Work details, 2 tools, Working" }));
  expect(screen.getByTestId("work-details-sheet")).toBeVisible();
  expect(screen.queryByTestId("work-details-payload-find")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Expand Find notes" }));
  expect(screen.getByTestId("work-details-payload-find")).toHaveTextContent("notes/day-one.md");
  await view.rerender(renderTranscript({ messages: [oldest, first, second, tool("check", "Check notes", "All clear")] }));
  expect(screen.getByRole("button", { name: "Expand Check notes" })).toBeVisible();
  expect(screen.getByTestId("work-details-payload-find")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Expand all" }));
  expect(screen.getByTestId("work-details-payload-check")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Collapse all" }));
  expect(screen.queryByTestId("work-details-payload-find")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByTestId("work-details-sheet")).toBeNull();
});

test("retiring a Work details group removes the old sheet and withdraws actions when IDs collide", async () => {
  const tool: Message = { id: "tool", role: "tool", toolName: "Check notes", text: "All clear", attachments: [] };
  const view = await render(renderTranscript({ messages: [oldest, tool] }));
  await fireEvent.press(screen.getByTestId("work-details-tool"));
  expect(screen.getByTestId("work-details-sheet")).toBeVisible();
  await view.rerender(renderTranscript({ messages: [oldest, tool, { ...tool, text: "Another result" }] }));
  expect(screen.queryByTestId("work-details-sheet")).toBeNull();
  expect(screen.queryByTestId("work-details-tool")).toBeNull();
  expect(screen.getByText("Some messages have duplicate identities.")).toBeVisible();
});

test("virtualizes long work output in short text runs and copies every byte", async () => {
  const copy = jest.spyOn(Clipboard, "setStringAsync").mockResolvedValueOnce(true);
  try {
    const text = "first line of a long log\n" + "é😀".repeat(8192) + "\nlast line";
    const tool: Message = { id: "log", role: "tool", toolName: "Read log", text, attachments: [] };
    await render(renderTranscript({ messages: [oldest, tool] }));
    await fireEvent.press(screen.getByTestId("work-details-log"));
    await fireEvent.press(screen.getByRole("button", { name: "Expand Read log" }));
    const runs = screen.getAllByTestId(/^work-details-payload-log/);
    expect(runs.length).toBeGreaterThan(1);
    expect(runs.length).toBeLessThan(Math.ceil(text.length / 512));
    expect(runs[0]).toHaveTextContent("first line of a long log");
    expect(runs.every((run) => typeof run.props.children === "string" && run.props.children.length <= 512)).toBe(true);
    await fireEvent.press(screen.getByTestId("work-details-copy-log"));
    expect(copy).toHaveBeenCalledWith(text);
    expect(await screen.findByRole("button", { name: "Copied, Read log" })).toBeVisible();
  } finally {
    copy.mockRestore();
  }
});

test("shows Markdown and JSON sections under the tool and summarizes failed work", async () => {
  const tool: Message = {
    id: "repair", role: "tool", toolName: "Repair",
    text: JSON.stringify({ output: "## Verified text", exit_code: 1 }), attachments: [],
  };
  await render(renderTranscript({ messages: [oldest, tool] }));
  await fireEvent.press(screen.getByTestId("work-details-repair"));
  expect(screen.getByText("Exit code: 1 · Verified text")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Expand Repair" }));
  expect(screen.getByRole("header", { name: "Output" })).toBeVisible();
  expect(screen.getByTestId("work-details-payload-repair")).toHaveTextContent("Verified text");
  expect(screen.getByRole("header", { name: "Details" })).toBeVisible();
  expect(screen.getByTestId("work-details-payload-repair-part-1")).toHaveTextContent(/"exit_code": 1/u);
});

test("opens the source of a complete assistant preview and leaves a user's fence as text", async () => {
  const text = "```html\n<p>Local preview</p>\n```";
  const messages: Message[] = [assistant("bot", text), { ...assistant("reader", text), role: "user" }];
  const service = new FakeBottoService({ seed: "milo" });
  const conversation = (await service.selectSpace("canvas"))!;
  await render(<RichReplyOriginContext.Provider value={{ service, spaceId: "canvas", conversation: { ...conversation, messages } }}>
    {renderTranscript({ messages })}
  </RichReplyOriginContext.Provider>);
  await fireEvent.press(screen.getByRole("button", { name: "Show HTML source" }));
  expect(screen.getByLabelText("Preview source")).toHaveTextContent("<p>Local preview</p>");
  expect(screen.getByTestId("transcript-text-reader")).toHaveTextContent(/```html.*Local preview.*```/);
});

test("downloads a visible HTML directive from its exact idle reply, and refuses malformed bytes", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  const canvas = (await service.selectSpace("canvas"))!;
  const reply = canvas.messages.at(-1)!;
  const block = replyBlocks(reply).find((item) => item.kind === "file")!;
  const viewport = `file-viewport-${reply.id}-${block.id}`;
  const download = jest.spyOn(service, "downloadAttachment").mockResolvedValueOnce({
    data: Uint8Array.from([0xc3, 0x28]), name: "bad.html", mimeType: "text/html",
  });
  const transcript = (isWorking: boolean) => (
    <RichReplyOriginContext.Provider value={{ service, spaceId: "canvas", conversation: { ...canvas, isWorking } }}>
      <RichReply message={reply} block={block} tone="light" />
    </RichReplyOriginContext.Provider>
  );
  const view = await render(transcript(true));
  expect(screen.queryByTestId(viewport)).toBeNull();
  await view.rerender(transcript(false));
  expect(screen.getByText(block.file.attachment.name)).toBeVisible();
  expect(download).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId(viewport), "exposure", { nativeEvent: { visible: true } });
  expect(download).toHaveBeenCalledWith(expect.objectContaining({ path: "/demo/canvas/inline-visual-test.html" }), {
    spaceId: "canvas", origin: { selection: canvas.selection, messageId: reply.id, text: reply.text },
  });
  expect(screen.queryByRole("button", { name: "Show HTML source" })).toBeNull();
  expect(screen.getByText(/nonempty UTF-8 HTML file/)).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Retry file preview" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Show HTML source" }));
  expect(screen.getByLabelText("Preview source")).toHaveTextContent(/Three milestones/);
});

test("discards a file arriving after the originating reply was replaced", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  const canvas = (await service.selectSpace("canvas"))!;
  const reply = canvas.messages.at(-1)!;
  const block = replyBlocks(reply).find((item) => item.kind === "file")!;
  const file = await service.downloadAttachment(block.file.attachment);
  let finish!: (value: typeof file) => void;
  const download = jest.spyOn(service, "downloadAttachment").mockImplementationOnce(() =>
    new Promise((resolve) => { finish = resolve; }));
  const row = (message: Message) => (
    <RichReplyOriginContext.Provider value={{ service, spaceId: "canvas", conversation: { ...canvas, messages: [message] } }}>
      <RichReply message={message} block={block} tone="light" />
    </RichReplyOriginContext.Provider>
  );
  const view = await render(row(reply));
  await fireEvent(screen.getByTestId(`file-viewport-${reply.id}-${block.id}`), "exposure", { nativeEvent: { visible: true } });
  expect(download).toHaveBeenCalledTimes(1);
  await view.rerender(row({ ...reply, text: reply.text + "\nUpdated." }));
  await act(() => finish(file));
  expect(screen.queryByRole("button", { name: "Show HTML source" })).toBeNull();
});
