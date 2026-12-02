import { attachmentLimits, type DownloadedFile, type Message } from "@botto/core/contract";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { shareAsync } from "expo-sharing";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import BottoFiles from "../../../modules/botto-files";
import { SpaceTranscript } from "../SpaceTranscript";
import type { ArtifactSource } from "./artifactSource";

jest.mock("expo-sharing", () => ({ shareAsync: jest.fn(async () => {}) }));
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
    QuickLook: "QuickLook",
    TextReader: ({ text }: { text: string }) => <Text testID="artifact-text">{text}</Text>,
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
let run = 0;
beforeEach(() => { run++; jest.clearAllMocks(); });

function transcript(message: Message, artifactSource: ArtifactSource) {
  return <SpaceTranscript messages={[message]} hasEarlierMessages={false} isWorking={false} isTyping={false}
    botName="Pip" tone="light" onAtLatestChange={() => {}} onLayout={() => {}} artifactSource={artifactSource} />;
}

async function source(message = reply): Promise<ArtifactSource> {
  const service = new FakeBottoService();
  const conversation = await service.selectSpace(garden.id);
  return { service, scope: `artifact-tests-${run}`, spaceId: garden.id, focused: true,
    conversation: { ...conversation!, messages: [message] } };
}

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
  await fireEvent.press(screen.getByRole("button", { name: "Next file" }));
  expect(await screen.findByTestId("artifact-quick-look")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Actions" }));
  await fireEvent.press(screen.getByRole("button", { name: "Save to Files" }));
  expect(BottoFiles.save).toHaveBeenCalledWith("file:///test/report.pdf");
  await fireEvent.press(screen.getByRole("button", { name: "Previous file" }));
  expect(await screen.findByText("Original bytes\r\n")).toBeVisible();
  expect(download).toHaveBeenCalledTimes(2);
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

test("stages a large adjacent text original quietly and reads it only on selection", async () => {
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
  expect(BottoFiles.stagedBytes).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "Next file" }));
  const reader = await screen.findByTestId("artifact-text");
  expect(reader.props.children).toHaveLength(data.length);
  expect(BottoFiles.stagedBytes).toHaveBeenLastCalledWith("file:///test/large.log");
});
