import type { Message } from "@botto/core/contract";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { performance } from "node:perf_hooks";
import { performanceChunks, performanceHistory } from "./performanceFixture";
import { SpaceTranscript, type SpaceTranscriptProps } from "./SpaceTranscript";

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
