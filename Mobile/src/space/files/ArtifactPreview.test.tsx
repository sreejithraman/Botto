import { attachmentLimits, type DownloadedFile, type Message } from "@botto/core/contract";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { shareAsync } from "expo-sharing";
import { useLayoutEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import BottoFiles from "../../../modules/botto-files";
import { RichReplyOriginContext } from "../RichReply";
import { SpaceTranscript, type SpaceTranscriptProps } from "../SpaceTranscript";
import { useSpaceRequests } from "../useSpaceRequests";
import type { ArtifactSource } from "./artifactSource";

jest.mock("../../avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-sharing", () => ({ shareAsync: jest.fn(async () => {}) }));
jest.mock("../../../modules/botto-rich-content/BottoRichContent", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ expanded }: { expanded: boolean }) =>
      <View testID={expanded ? "expanded-rich-preview" : "inline-rich-preview"} />,
    FileViewport: View,
  };
});
jest.mock("../../../modules/botto-files", () => {
  const { Text } = jest.requireActual("react-native");
  const files = new Map<string, Uint8Array>();
  return {
    __esModule: true,
    default: {
      stage: jest.fn(async (name: string, bytes: Uint8Array) => {
        const uri = `file:///test/${encodeURIComponent(name)}`;
        files.set(uri, bytes);
        return uri;
      }),
      release: jest.fn(async (uri: string) => { files.delete(uri); }),
      stagedBytes: jest.fn(async (uri: string) => Uint8Array.from(files.get(uri)!).buffer),
      canPreview: jest.fn(async () => true),
      save: jest.fn(async () => true),
      cancelSave: jest.fn(async () => {}),
    },
    PreviewSwipeEdge: "PreviewSwipeEdge",
    QuickLook: "QuickLook",
    ZoomableImage: "ZoomableImage",
    TextReader: ({ text, monospaced }: { text: string; monospaced?: boolean }) =>
      <Text testID="artifact-text" style={monospaced ? { fontFamily: "monospace" } : undefined}>{text}</Text>,
  };
});
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: jest.requireActual("react-native").View }));
jest.mock("@expo/ui/swift-ui", () => {
  const { useState } = jest.requireActual("react");
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const Button = ({ label, onPress }: { label: string; onPress?: () => void }) =>
    <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable>;
  const Menu = ({ label, children }: { label: string; children: React.ReactNode }) => {
    const [open, setOpen] = useState(false);
    return <View><Button label={label} onPress={() => setOpen(!open)} />{open ? children : null}</View>;
  };
  return { Host: View, Menu, Button };
});
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_algorithm: string, raw: string) => raw,
}));
jest.mock("./artifactCaptures", () => {
  const entries = new Map<string, unknown>();
  return { artifactCaptures: {
    retention: () => () => true,
    async load(key: unknown) { return entries.get(JSON.stringify(key)); },
    async save(key: unknown, value: unknown, current: () => boolean) {
      if (current()) entries.set(JSON.stringify(key), value);
    },
  } };
});

const notes = { path: "/demo/notes.txt", name: "notes.txt", mimeType: "text/plain" };
const pdf = { path: "/demo/report.pdf", name: "report.pdf", mimeType: "application/pdf" };
const reply: Message = { id: "files-reply", role: "assistant", text: "Here are the originals.", attachments: [notes] };
const garden = fakeSeeds.default.spaces.find((item) => item.id === "thread-garden")!;
const original: DownloadedFile = { name: notes.name, mimeType: notes.mimeType, data: new TextEncoder().encode("Original bytes\r\n") };
const edgeInset = (preview: { props: { style?: unknown } }) =>
  StyleSheet.flatten(preview.props.style as never)?.marginHorizontal;
let run = 0;
beforeEach(() => { run++; jest.clearAllMocks(); });

function transcript(message: Message, artifactSource: ArtifactSource, extra: Partial<SpaceTranscriptProps> = {}) {
  return <SpaceTranscript messages={[message]} hasEarlierMessages={false} isWorking={false} isTyping={false}
    botName="Pip" tone="light" onAtLatestChange={() => {}} onLayout={() => {}} artifactSource={artifactSource} {...extra} />;
}

async function source(message = reply): Promise<ArtifactSource> {
  const service = new FakeBottoService();
  const conversation = await service.selectSpace(garden.id);
  return { service, scope: `artifact-tests-${run}`, spaceId: garden.id, focused: true,
    conversation: { ...conversation!, messages: [message] } };
}

test("the third card in a sent deck opens the reader at index 2 with its original attachment", async () => {
  const third = { path: "/demo/third.txt", name: "third.txt", mimeType: "text/plain" };
  const message: Message = { id: "sent-deck", role: "user", text: "", attachments: [notes, pdf, third] };
  const opened = await source(message);
  expect(opened.conversation?.messages[0]).toBe(message);
  const download = jest.spyOn(opened.service, "downloadAttachment")
    .mockImplementation(async (file) => ({ ...file, data: original.data }));

  await render(transcript(message, opened));
  expect(screen.getByTestId("sent-attachment-stack")).toBeVisible();
  expect(screen.getByRole("button", { name: "Open notes.txt" })).toHaveAccessibilityValue({ text: "1 of 3" });
  expect(screen.getByRole("button", { name: "Open report.pdf" })).toHaveAccessibilityValue({ text: "2 of 3" });
  expect(screen.getByRole("button", { name: "Open third.txt" })).toHaveAccessibilityValue({ text: "3 of 3" });
  expect(screen.getByText("1 of 3", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(download).not.toHaveBeenCalled();
  await fireEvent.scroll(screen.getByTestId("sent-attachment-pager"), {
    nativeEvent: { contentOffset: { x: 408, y: 0 } },
  });
  expect(screen.getByText("3 of 3", { includeHiddenElements: true })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Open third.txt" }));

  expect(within(await screen.findByTestId("artifact-preview")).getByText("3 of 3")).toBeVisible();
  expect(await screen.findByTestId("artifact-text")).toHaveTextContent("Original bytes");
  expect(download.mock.calls[0]?.[0]).toBe(third);
  expect(download.mock.calls[0]?.[1]).toMatchObject({
    spaceId: garden.id,
    origin: { selection: opened.conversation!.selection, messageId: message.id, text: "" },
  });
});

test("a repeated sent path uses one ordinary card", async () => {
  const message: Message = { id: "repeated-path", role: "user", text: "", attachments: [notes, notes] };
  await render(transcript(message, await source(message)));
  expect(screen.getAllByRole("button", { name: "Open notes.txt" })).toHaveLength(1);
  expect(screen.queryByTestId("sent-attachment-stack")).toBeNull();
});


test("keeps requests, Work details, inline previews and original-file cards independent in one transcript", async () => {
  const html = { path: "/demo/dashboard.html", name: "dashboard.html", mimeType: "text/html" };
  const message = { ...reply, text: '::preview{file="/demo/dashboard.html"}' };
  const tool: Message = { id: "checked-notes", role: "tool", toolName: "Check notes", text: "All clear", attachments: [] };
  const opened = await source(message);
  const conversation = { ...opened.conversation!, messages: [tool, message] };
  const context = { ...opened, conversation };
  const origin = { selection: conversation.selection, messageId: message.id, text: message.text };
  const dashboard = { ...html, data: new TextEncoder().encode("<p>Dashboard</p>") };
  const download = jest.spyOn(context.service, "downloadAttachment")
    .mockImplementation(async (file) => file.path === html.path ? dashboard : original);

  function CombinedTranscript() {
    const requestCards = useSpaceRequests({ ...context, active: true, covered: false, archived: false });
    const { observeConversation } = requestCards;
    useLayoutEffect(() => observeConversation(conversation, "connected"), [observeConversation]);
    return <RichReplyOriginContext.Provider value={context}>
      {transcript(message, context, { messages: conversation.messages, requests: conversation.pendingRequests, requestCards })}
    </RichReplyOriginContext.Provider>;
  }

  await render(<CombinedTranscript />);
  expect(screen.getByTestId("chat-request-request-trays")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Work details, 1 tool" }));
  expect(screen.getByTestId("work-details-sheet")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByTestId("work-details-sheet")).toBeNull();

  expect(screen.getAllByRole("button", { name: "Open notes.txt" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Open dashboard.html" })).toHaveLength(1);
  expect(screen.getAllByText("dashboard.html", { exact: true })).toHaveLength(1);
  expect(download).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId(/^file-viewport-/u), "exposure", { nativeEvent: { visible: true } });
  const expand = await screen.findByRole("button", { name: "Expand HTML preview" });
  expect(screen.getAllByTestId("inline-rich-preview")).toHaveLength(1);
  expect(screen.getAllByText("dashboard.html", { exact: true })).toHaveLength(1);
  expect(download).toHaveBeenCalledTimes(1);
  expect(download).toHaveBeenCalledWith(html, { spaceId: context.spaceId, origin });
  await fireEvent.press(expand);
  expect(screen.getAllByTestId("expanded-rich-preview")).toHaveLength(1);
  expect(screen.queryByTestId("artifact-preview")).toBeNull();
  expect(download).toHaveBeenCalledTimes(1);
  expect(BottoFiles.stage).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Close HTML preview" }));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(screen.getByTestId("artifact-preview")).toBeVisible();
  expect(screen.queryByTestId("expanded-rich-preview")).toBeNull();
  expect(download).toHaveBeenNthCalledWith(2, notes, {
    spaceId: context.spaceId, origin, signal: expect.objectContaining({ aborted: false }),
  });
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  await fireEvent.press(screen.getByRole("button", { name: "Open dashboard.html" }));
  expect(await screen.findByTestId("artifact-quick-look")).toBeVisible();
  expect(screen.queryByTestId("expanded-rich-preview")).toBeNull();
  expect(screen.getByRole("button", { name: "Next file" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Previous file" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Previous file" })).toBeNull();
});

test("opens the selected occurrence, decodes it and exports its unchanged private copy", async () => {
  const context = await source();
  const download = jest.spyOn(context.service, "downloadAttachment").mockResolvedValue(original);
  await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledWith(notes, expect.objectContaining({
    spaceId: context.spaceId,
    origin: { selection: context.conversation!.selection, messageId: reply.id, text: reply.text },
  }));
  expect(BottoFiles.stage).toHaveBeenCalledWith("notes.txt", original.data);
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Save to Files" }));
  expect(BottoFiles.save).toHaveBeenCalledWith("file:///test/notes.txt");
});

test.each([
  ["activity.log", "text/plain", "Water the basil.\n", "Water the basil.\n"],
  ["plants.csv", "text/csv", "Plant,Quantity\nBasil,2\n", "Plant,Quantity\nBasil,2\n"],
  ["plan.json", "application/json", '{"basil":2}\n', '{\n  "basil": 2\n}'],
  ["broken.json", "application/json", '{"basil":\n', '{"basil":\n'],
  ["water.ts", "text/x-typescript", "export const liters = 2;\n", "export const liters = 2;\n"],
])("opens %s in monospace and saves the unchanged staged file", async (name, mimeType, sourceText, previewText) => {
  const file = { path: "/demo/" + name, name, mimeType };
  const message = { ...reply, attachments: [file] };
  const context = await source(message);
  const data = new TextEncoder().encode(sourceText);
  jest.spyOn(context.service, "downloadAttachment").mockResolvedValue({ name, mimeType, data });
  await render(transcript(message, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open " + name }));
  expect(await screen.findByText(previewText)).toHaveStyle({ fontFamily: "monospace" });
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Save to Files" }));
  expect(BottoFiles.stage).toHaveBeenCalledWith(name, new TextEncoder().encode(sourceText));
  expect(BottoFiles.save).toHaveBeenCalledWith("file:///test/" + name);
});

test("the same occurrence reopens offline, with no service retry", async () => {
  const context = await source();
  const download = jest.spyOn(context.service, "downloadAttachment").mockResolvedValue(original);
  const view = await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  await view.unmount();
  await render(transcript(reply, { ...context, conversation: undefined }));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledTimes(1);
});

test("closing a reader aborts the read and discards late bytes", async () => {
  const context = await source();
  let resolve!: (value: DownloadedFile) => void;
  const pending = new Promise<DownloadedFile>((done) => { resolve = done; });
  const download = jest.spyOn(context.service, "downloadAttachment").mockReturnValue(pending);
  await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(download.mock.calls[0]?.[1]).toMatchObject({ signal: { aborted: true } });
  await act(() => resolve(original));
  expect(BottoFiles.stage).not.toHaveBeenCalled();
  expect(screen.queryByText("Original bytes\r\n")).toBeNull();
});

test("an oversized service result has no local file and deliberate retry uses the current Space", async () => {
  const context = await source();
  const download = jest.spyOn(context.service, "downloadAttachment")
    .mockResolvedValueOnce({ ...original, data: new Uint8Array(attachmentLimits.fileBytes + 1) })
    .mockResolvedValueOnce(original);
  await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Files can be up to 25 MiB.")).toBeVisible();
  expect(BottoFiles.stage).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Try Again" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledTimes(2);
});

test("file references and directives get a card, while web links and code examples stay text", async () => {
  const message = { ...reply, attachments: [], text: [
    "MEDIA:/demo/notes.txt", "[Website](https://example.com)", "`MEDIA:/demo/hidden.txt`",
    '::preview{file="/demo/report.html"}',
  ].join("\n\n") };
  await render(transcript(message, await source(message)));
  expect(screen.getByRole("button", { name: "Open notes.txt" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Open report.html" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Open hidden.txt" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open Website" })).toBeNull();
});

test("an unreadable encoding still shares the original bytes", async () => {
  const context = await source();
  const invalid = Uint8Array.of(0xff, 0, 0xef, 0xb8);
  jest.spyOn(context.service, "downloadAttachment").mockResolvedValue({ ...original, data: invalid });
  await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Could Not Read Text")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(screen.getByRole("button", { name: "Share" }));
  expect(shareAsync).toHaveBeenCalledWith("file:///test/notes.txt");
  expect(BottoFiles.stage).toHaveBeenCalledWith("notes.txt", invalid);
});

test("paging moves the export target to the PDF and retains the neighboring original", async () => {
  const deck = { ...reply, attachments: [notes, pdf] };
  const context = await source(deck);
  const download = jest.spyOn(context.service, "downloadAttachment")
    .mockImplementation(async (file) => file.path === notes.path ? original : { ...pdf, data: Uint8Array.of(4) });
  await render(transcript(deck, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  await waitFor(() => expect(BottoFiles.canPreview).toHaveBeenCalled());
  const pager = screen.getByTestId("artifact-pager");
  await fireEvent(pager, "momentumScrollEnd", { nativeEvent: { contentOffset: { x: Dimensions.get("window").width } } });
  const preview = await screen.findByTestId("artifact-quick-look");
  expect(preview).toBeVisible();
  expect(preview.props).toMatchObject({ preferPDF: true });
  expect(edgeInset(preview)).toBeUndefined();
  expect(screen.queryByTestId("artifact-previous-edge")).toBeNull();
  expect(screen.getByTestId("artifact-title").props).toMatchObject({
    numberOfLines: Dimensions.get("window").fontScale >= 1.6 ? 2 : 1,
    ellipsizeMode: "middle",
  });
  expect(screen.queryByRole("button", { name: "Previous file" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(screen.getByRole("button", { name: "Save to Files" }));
  expect(BottoFiles.save).toHaveBeenCalledWith("file:///test/report.pdf");
  await fireEvent(screen.getByRole("adjustable", { name: "Attachment 2 of 2" }), "accessibilityAction",
    { nativeEvent: { actionName: "decrement" } });
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledTimes(2);
});

test("a single file in Quick Look keeps the full width and has no swipe edges", async () => {
  const html = { path: "/demo/report.html", name: "report.html", mimeType: "text/html" };
  const message = { ...reply, attachments: [html] };
  const context = await source(message);
  jest.spyOn(context.service, "downloadAttachment")
    .mockResolvedValue({ ...html, data: new TextEncoder().encode("<p>Report</p>") });
  await render(transcript(message, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open report.html" }));
  const preview = await screen.findByTestId("artifact-quick-look");
  await fireEvent(preview, "quickLookAttached");
  expect(edgeInset(screen.getByTestId("artifact-quick-look"))).toBeUndefined();
  expect(screen.queryByTestId("artifact-previous-edge")).toBeNull();
  expect(screen.queryByTestId("artifact-next-edge")).toBeNull();
});

test("a paged PDF that falls back to Quick Look moves aside for its swipe edges", async () => {
  const deck = { ...reply, attachments: [notes, pdf] };
  const context = await source(deck);
  jest.spyOn(context.service, "downloadAttachment")
    .mockImplementation(async (file) => file.path === notes.path ? original : { ...pdf, data: Uint8Array.of(4) });
  await render(transcript(deck, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open report.pdf" }));
  const preview = await screen.findByTestId("artifact-quick-look");
  expect(edgeInset(preview)).toBeUndefined();
  await fireEvent(preview, "quickLookAttached");
  expect(edgeInset(screen.getByTestId("artifact-quick-look"))).toBe(28);
  await fireEvent(screen.getByTestId("artifact-previous-edge"), "swipe");
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
});

test("offline access does not replay a tap and retry binds to the new opening", async () => {
  const context = await source();
  const download = jest.spyOn(context.service, "downloadAttachment").mockResolvedValue(original);
  const view = await render(transcript(reply, { ...context, conversation: undefined }));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Reconnect to open this file, then try again.")).toBeVisible();
  await view.rerender(transcript(reply, context));
  expect(download).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Try Again" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledTimes(1);
});

test("a completed preview stays usable during recovery and retires when changing Spaces", async () => {
  const context = await source();
  jest.spyOn(context.service, "downloadAttachment").mockResolvedValue(original);
  const view = await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  await view.rerender(transcript(reply, { ...context, conversation: undefined }));
  expect(screen.getByText("Original bytes\r\n")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  expect(screen.getByRole("button", { name: "Save to Files" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reload from Bot" })).toBeNull();
  await view.rerender(transcript(reply, { ...context, spaceId: "some-other-space", conversation: undefined }));
  expect(screen.queryByTestId("artifact-preview")).toBeNull();
  expect(BottoFiles.release).toHaveBeenCalledWith("file:///test/notes.txt");
});

test("changing the same Space's opening rejects a delayed older read", async () => {
  const context = await source();
  let resolve!: (value: DownloadedFile) => void;
  const download = jest.spyOn(context.service, "downloadAttachment")
    .mockReturnValue(new Promise((done) => { resolve = done; }));
  const view = await render(transcript(reply, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  await view.rerender(transcript(reply, { ...context,
    conversation: { ...context.conversation!, selection: "newly-opened" },
  }));
  expect(download.mock.calls[0]?.[1]).toMatchObject({ signal: { aborted: true } });
  await act(() => resolve(original));
  expect(BottoFiles.stage).not.toHaveBeenCalled();
  expect(await screen.findByRole("button", { name: "Try Again" })).toBeVisible();
});

test("a large adjacent log previews a bounded prefix and saves the staged original", async () => {
  const large = { name: "large.log", path: "/demo/large.log", mimeType: notes.mimeType };
  const deck = { ...reply, attachments: [notes, large] };
  const context = await source(deck);
  const data = new Uint8Array(3 * 1024 * 1024).fill(65);
  jest.spyOn(context.service, "downloadAttachment")
    .mockImplementation(async (file) => file.path === notes.path ? original : { ...large, data });
  await render(transcript(deck, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  await waitFor(() => expect(BottoFiles.stage).toHaveBeenCalledWith("large.log", data));
  expect(BottoFiles.stagedBytes).not.toHaveBeenCalled();
  await fireEvent(screen.getByRole("adjustable", { name: "Attachment 1 of 2" }), "accessibilityAction",
    { nativeEvent: { actionName: "increment" } });
  const reader = await screen.findByTestId("artifact-text");
  expect(reader.props.children).toHaveLength(64 * 1024);
  expect(screen.getByText("Preview truncated. Save to keep the full file.")).toBeVisible();
  expect(BottoFiles.stagedBytes).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Save to Files" }));
  expect(BottoFiles.save).toHaveBeenCalledWith("file:///test/large.log");
});

test("a small adjacent text original is ready when paging reaches it", async () => {
  const next = { ...notes, name: "next.txt", path: "/demo/next.txt" };
  const deck = { ...reply, attachments: [notes, next] };
  const context = await source(deck);
  const download = jest.spyOn(context.service, "downloadAttachment").mockImplementation(async (file) =>
    file.path === notes.path ? original : { ...next, data: new TextEncoder().encode("Next page") });
  await render(transcript(deck, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  await waitFor(() => expect(BottoFiles.stage).toHaveBeenCalledTimes(2));
  await fireEvent(screen.getByRole("adjustable", { name: "Attachment 1 of 2" }), "accessibilityAction",
    { nativeEvent: { actionName: "increment" } });
  expect(screen.getByText("Next page")).toBeVisible();
  expect(screen.queryByText("Opening file…")).toBeNull();
  expect(BottoFiles.stagedBytes).not.toHaveBeenCalled();
  expect(download).toHaveBeenCalledTimes(2);
});

test("a staged Markdown read failure keeps original-file actions and identifies a load error", async () => {
  const markdown = { path: "/demo/notes.md", name: "notes.md", mimeType: "text/markdown" };
  const message = { ...reply, attachments: [markdown] };
  const context = await source(message);
  jest.spyOn(context.service, "downloadAttachment").mockResolvedValue({
    ...markdown, data: new Uint8Array(128 * 1024).fill(65),
  });
  jest.mocked(BottoFiles.stagedBytes).mockRejectedValueOnce(new Error("Read failed"));
  await render(transcript(message, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.md" }));
  expect(await screen.findByText("Could Not Load File")).toBeVisible();
  expect(screen.queryByText("Could Not Read Text")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  expect(screen.getByRole("button", { name: "Save to Files" })).toBeVisible();
});

test("an image zoom disables paging and a failed image decode tries Quick Look with swipe edges", async () => {
  const chart = { path: "/demo/chart.png", name: "chart.png", mimeType: "image/png" };
  const deck = { ...reply, attachments: [chart, notes] };
  const context = await source(deck);
  jest.spyOn(context.service, "downloadAttachment").mockImplementation(async (file) =>
    file.path === chart.path ? { ...chart, data: Uint8Array.of(1, 2, 3) } : original);
  await render(transcript(deck, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open chart.png" }));
  const image = await screen.findByTestId("artifact-image");
  await fireEvent(image, "zoomChanged", { nativeEvent: { zoomed: true } });
  expect(screen.getByTestId("artifact-pager").props.scrollEnabled).toBe(false);
  await fireEvent(image, "zoomChanged", { nativeEvent: { zoomed: false } });
  expect(screen.getByTestId("artifact-pager").props.scrollEnabled).toBe(true);
  await fireEvent(image, "decodeFailed");
  const preview = await screen.findByTestId("artifact-quick-look");
  expect(preview.props).toMatchObject({ preferPDF: false });
  expect(BottoFiles.canPreview).toHaveBeenCalledWith("file:///test/chart.png");
  expect(edgeInset(preview)).toBe(28);
  await fireEvent(preview, "quickLookAttached");
  expect(screen.queryByTestId("artifact-previous-edge")).toBeNull();
  await fireEvent(screen.getByTestId("artifact-next-edge"), "swipe");
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
});

test("routes both Quick Look edge swipes to their adjacent files and keeps the paging buttons", async () => {
  const html = { path: "/demo/report.html", name: "report.html", mimeType: "text/html" };
  const next = { ...notes, path: "/demo/next.txt", name: "next.txt" };
  const deck = { ...reply, attachments: [notes, html, next] };
  const context = await source(deck);
  jest.spyOn(context.service, "downloadAttachment").mockImplementation(async (file) => {
    if (file.path === notes.path) return original;
    const body = file.path === html.path ? "<p>Report</p>" : "Next original";
    return { name: file.name, mimeType: file.mimeType, data: new TextEncoder().encode(body) };
  });
  await render(transcript(deck, context));

  await fireEvent.press(screen.getByRole("button", { name: "Open report.html" }));
  const preview = await screen.findByTestId("artifact-quick-look");
  expect(preview).toBeVisible();
  expect(edgeInset(preview)).toBe(28);
  expect(screen.getByTestId("artifact-previous-edge")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Previous file" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Next file" })).toBeEnabled();
  await fireEvent(screen.getByTestId("artifact-previous-edge"), "swipe");
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(screen.getByTestId("artifact-title")).toHaveTextContent("notes.txt");

  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  await fireEvent.press(screen.getByRole("button", { name: "Open report.html" }));
  expect(await screen.findByTestId("artifact-quick-look")).toBeVisible();
  await fireEvent(screen.getByTestId("artifact-next-edge"), "swipe");
  expect(await screen.findByText("Next original")).toBeVisible();
  expect(screen.getByTestId("artifact-title")).toHaveTextContent("next.txt");
});

test("a card shows the safe filename and opens the source attachment unchanged", async () => {
  const file = { ...notes, name: "no\u200Ftes.txt" };
  const message = { ...reply, attachments: [file] };
  const context = await source(message);
  const download = jest.spyOn(context.service, "downloadAttachment").mockResolvedValue(original);
  await render(transcript(message, context));
  await fireEvent.press(screen.getByRole("button", { name: "Open notes.txt" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledWith(file, expect.objectContaining({ signal: expect.any(AbortSignal) }));
});
