import type { BottoEvent, BottoService, Conversation, Space } from "@botto/core/contract";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Storage } from "expo-sqlite/kv-store";
import { AppState, type AppStateStatus } from "react-native";
import { haptics } from "../haptics";
import { pickAttachments, type AttachmentInput } from "./attachments/attachmentSources";
import { setSpaceDraft } from "./drafts";
import { spaceCache } from "./spaceCache";
import type { SpaceHistory } from "./spaceHistory";
import { SpaceScreen } from "./SpaceScreen";

// The reader mounts still icons. Native worklets are exercised on the simulator.
jest.mock("react-native-reanimated", () => ({}));

jest.mock("./spaceCache", () => {
  const cache = new Map<string, unknown>();
  const key = (scope: string, spaceId: string) => JSON.stringify([scope, spaceId]);
  return {
    spaceCache: {
      async load(scope: string, spaceId: string) { return cache.get(key(scope, spaceId)); },
      async save(scope: string, spaceId: string, history: SpaceHistory) { cache.set(key(scope, spaceId), history); },
    },
  };
});
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-sqlite/kv-store");
// The icon sheet's own behavior is covered with the Spaces shell. Here it only covers the Space.
jest.mock("../shell/SpaceIconPicker", () => ({ SpaceIconSheet: () => null }));
jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("./attachments/attachmentSources", () => ({ ...jest.requireActual("./attachments/attachmentSources"), pickAttachments: jest.fn() }));
jest.mock("@expo/ui/swift-ui", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  const isDisabled = (modifiers?: { $type: string; disabled?: boolean }[]) => modifiers?.some(({ $type, disabled }) => $type === "disabled" && disabled);
  const Button = ({ label, onPress, modifiers }: { label: string; onPress?: () => void; modifiers?: { $type: string; disabled?: boolean }[] }) => (
    <Pressable accessibilityRole="button" disabled={isDisabled(modifiers)} onPress={onPress}><Text>{label}</Text></Pressable>
  );
  function Menu({ label, children, onPrimaryAction, modifiers }: {
    label: React.ReactNode; children: React.ReactNode; onPrimaryAction?: () => void;
    modifiers?: { $type: string; label?: string; disabled?: boolean }[];
  }) {
    const [open, setOpen] = React.useState(false);
    const show = () => setOpen(true);
    return <><Pressable accessibilityRole="button" onPress={onPrimaryAction ?? show} onLongPress={show}
      disabled={isDisabled(modifiers)} accessibilityLabel={modifiers?.find(({ $type }) => $type === "accessibilityLabel")?.label}>
      {typeof label === "string" ? <Text>{label}</Text> : null}
    </Pressable>{open && children}</>;
  }
  return { ...jest.requireActual("@expo/ui/swift-ui"), Button, Host: View, Menu };
});

const garden = fakeSeeds.default.spaces.find((space) => space.id === "thread-garden")!;
const lisbon = fakeSeeds.default.spaces.find((space) => space.id === "thread-lisbon")!;
const gardenReply = "May I order the seed trays?";
const lisbonReply = "Plan three days in Lisbon.";
let testRun = 0;
let previousAppState: typeof AppState.currentState;
beforeEach(() => {
  testRun++;
  previousAppState = AppState.currentState;
  AppState.currentState = "active";
  jest.mocked(pickAttachments).mockReset();
});
afterEach(() => { AppState.currentState = previousAppState; });

function page(props: { service: BottoService; space?: Space; focused?: boolean; scope?: string; onOpenBotPage?: () => void }) {
  return <SpaceScreen service={props.service} workspaceScope={props.scope ?? `tests-${testRun}`} space={props.space ?? garden}
    focused={props.focused ?? true} onOpenBotPage={props.onOpenBotPage ?? (() => {})} />;
}

async function chooseAttachments(label = "Choose a file") {
  if (label === "Paste") {
    await fireEvent(screen.getByTestId("composer-paste-attachment"), "paste", { nativeEvent: { offer: "paste-fixture" } });
    return;
  }
  await fireEvent.press(screen.getByRole("button", { name: "Add attachment" }));
  await fireEvent.press(screen.getByRole("button", { name: label }));
}

function attachmentInput(name: string, read: AttachmentInput["read"] = async () => ({ data: Uint8Array.of(1) })) {
  return { name, mimeType: "text/plain", read, discard: jest.fn() };
}

test.each([false, true])("attachment preflight %s owns the picker and releases it on return", async (cancelled) => {
  const service = new FakeBottoService();
  const upload = jest.spyOn(service, "uploadAttachment");
  const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
  jest.mocked(pickAttachments).mockReturnValueOnce(picker.promise);
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Keep this draft");
  await chooseAttachments();
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(upload).not.toHaveBeenCalled();
  await act(() => picker.resolve({ inputs: cancelled ? [] : [attachmentInput("kept.txt")] }));
  if (!cancelled) expect(await screen.findByRole("button", { name: "Remove kept.txt" })).toBeVisible();
  expect(upload).toHaveBeenCalledTimes(cancelled ? 0 : 1);
  expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Keep this draft");
});

test("shows each pending file, and stages the successful files in order through a partial failure", async () => {
  const service = new FakeBottoService();
  const reading = Promise.withResolvers<{ data: Uint8Array; thumbnail: string }>();
  const uploading = Promise.withResolvers<void>();
  const upload = service.uploadAttachment.bind(service);
  const calls = jest.spyOn(service, "uploadAttachment").mockImplementationOnce(async (...args) => {
    await uploading.promise;
    return upload(...args);
  });
  const first = attachmentInput("a.txt", () => reading.promise);
  const broken = attachmentInput("b.txt", async () => { throw new Error("Couldn’t read b.txt."); });
  const third = attachmentInput("c.txt");
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [first, broken, third] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Files for Lisbon");
  await chooseAttachments();
  expect(screen.getByLabelText("a.txt")).toHaveAccessibilityValue({ text: "Reading" });
  expect(screen.getByLabelText("b.txt")).toHaveAccessibilityValue({ text: "Waiting to attach" });
  expect(screen.getByLabelText("c.txt")).toHaveAccessibilityValue({ text: "Waiting to attach" });
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  await act(() => reading.resolve({ data: Uint8Array.of(2), thumbnail: "data:image/jpeg;base64,abc" }));
  expect(screen.getByLabelText("a.txt")).toHaveAccessibilityValue({ text: "Uploading" });
  expect(screen.queryByRole("button", { name: "Remove a.txt" })).toBeNull();
  await act(() => uploading.resolve());
  expect(await screen.findByRole("button", { name: "Remove c.txt" })).toBeVisible();
  expect(calls.mock.calls.map(([file]) => file.name)).toEqual(["a.txt", "c.txt"]);
  expect(screen.getByRole("alert", { name: "Couldn’t read b.txt." })).toBeVisible();
  expect(screen.queryByTestId("composer-pending-attachment")).toBeNull();
  for (const input of [first, broken, third]) expect(input.discard).toHaveBeenCalledTimes(1);
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("d.txt")] });
  await chooseAttachments();
  expect(await screen.findByRole("button", { name: "Remove d.txt" })).toBeVisible();
  expect(screen.queryByText("Couldn’t read b.txt.")).toBeNull();
});

test.each([false, true])("cancelling a read releases the batch slot without the provider (%s)", async (withNext) => {
  const service = new FakeBottoService();
  const upload = jest.spyOn(service, "uploadAttachment");
  const reading = Promise.withResolvers<{ data: Uint8Array }>();
  const held = attachmentInput("held.txt", () => reading.promise);
  const skipped = attachmentInput("skipped.txt");
  const next = attachmentInput("next.txt");
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: withNext ? [held, skipped, next] : [held] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "A draft");
  await chooseAttachments();
  if (withNext) await fireEvent.press(screen.getByRole("button", { name: "Cancel skipped.txt" }));
  await fireEvent.press(screen.getByRole("button", { name: "Cancel held.txt" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled());
  expect(held.discard).not.toHaveBeenCalled();
  expect(upload.mock.calls.map(([file]) => file.name)).toEqual(withNext ? ["next.txt"] : []);
  if (withNext) expect(skipped.discard).toHaveBeenCalledTimes(1);
  await act(() => reading.resolve({ data: Uint8Array.of(3) }));
  expect(held.discard).toHaveBeenCalledTimes(1);
  expect(upload.mock.calls.map(([file]) => file.name)).toEqual(withNext ? ["next.txt"] : []);
  expect(screen.queryByLabelText("held.txt")).toBeNull();
});

test.each([false, true])("an upload cancelled in progress drains without staging (%s cancels all)", async (all) => {
  const service = new FakeBottoService();
  const uploading = Promise.withResolvers<void>();
  const upload = service.uploadAttachment.bind(service);
  const calls = jest.spyOn(service, "uploadAttachment").mockImplementationOnce(async (...args) => {
    await uploading.promise;
    return upload(...args);
  });
  const queued = attachmentInput("next.txt");
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("held.txt"), queued] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Preserve this");
  await chooseAttachments();
  expect(await screen.findByLabelText("held.txt")).toHaveAccessibilityValue({ text: "Uploading" });
  expect(screen.getByRole("button", { name: "Cancel All" })).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: all ? "Cancel All" : "Cancel held.txt" }));
  expect(screen.getByLabelText("held.txt")).toHaveAccessibilityValue({ text: "Cancelling" });
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  await act(() => uploading.resolve());
  expect(screen.queryByLabelText("held.txt")).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel All" })).toBeNull();
  expect(calls.mock.calls.map(([file]) => file.name)).toEqual(all ? ["held.txt"] : ["held.txt", "next.txt"]);
  expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
  expect(screen.queryByText("Attachment cancelled.")).toBeNull();
  expect(queued.discard).toHaveBeenCalledTimes(1);
});

test("an over-budget selection stages only admissible files, and removal frees capacity", async () => {
  const service = new FakeBottoService();
  const upload = jest.spyOn(service, "uploadAttachment").mockImplementation(async ({ name, mimeType, data }) => ({
    name, mimeType, byteCount: data.length, path: `private/${name}`,
  }));
  const fileAtLimit = new Uint8Array(25 * 1024 * 1024);
  const largeImage = { ...attachmentInput("big.png", async () => ({ data: new Uint8Array(10 * 1024 * 1024 + 1) })), mimeType: "image/png" };
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [largeImage, ...["one.txt", "two.txt"].map((name) =>
    attachmentInput(name, async () => ({ data: fileAtLimit }))), attachmentInput("over-total.txt")] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await chooseAttachments();
  expect(await screen.findByText("That’s more than one message can carry.")).toBeVisible();
  expect(upload.mock.calls.map(([file]) => file.name)).toEqual(["one.txt", "two.txt"]);
  await fireEvent.press(screen.getByRole("button", { name: "Remove one.txt" }));
  const smallFiles = Array.from({ length: 11 }, (_, index) => attachmentInput(`file-${index + 1}.txt`));
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: smallFiles });
  await chooseAttachments("Photo library");
  expect(pickAttachments).toHaveBeenLastCalledWith("photos", 9);
  expect(upload.mock.calls.map(([file]) => file.name)).toEqual(["one.txt", "two.txt", ...smallFiles.slice(0, 9).map((file) => file.name)]);
  expect(smallFiles[10]?.discard).toHaveBeenCalledTimes(1);
});

test("a picker from a different Space discards its late files without changing either draft", async () => {
  const service = new FakeBottoService();
  const upload = jest.spyOn(service, "uploadAttachment");
  const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
  jest.mocked(pickAttachments).mockReturnValueOnce(picker.promise);
  const view = await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Lisbon draft");
  await chooseAttachments("Paste");
  await view.rerender(page({ service, space: garden }));
  const file = attachmentInput("late.txt");
  await act(() => picker.resolve({ inputs: [file], text: "Late clipboard text" }));
  expect(file.discard).toHaveBeenCalledTimes(1);
  expect(upload).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("");
  await view.rerender(page({ service, space: lisbon }));
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Lisbon draft");
});

test("a renewed opening waits for a dispatched upload and ignores its late error", async () => {
  const service = new FakeBottoService();
  const receipt = Promise.withResolvers<never>();
  jest.spyOn(service, "uploadAttachment").mockReturnValueOnce(receipt.promise);
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("old.txt"), attachmentInput("discarded.txt")] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Draft in the renewed Space");
  await chooseAttachments();
  expect(await screen.findByLabelText("old.txt")).toHaveAccessibilityValue({ text: "Uploading" });
  await act(() => service.selectSpace(lisbon.id));
  expect(screen.getByLabelText("old.txt")).toHaveAccessibilityValue({ text: "Cancelling" });
  expect(screen.queryByLabelText("discarded.txt")).toBeNull();
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  await act(() => receipt.reject(new Error("An old upload failed.")));
  expect(screen.queryByLabelText("old.txt")).toBeNull();
  expect(screen.queryByText("An old upload failed.")).toBeNull();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Draft in the renewed Space");
  expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
});

test("keeps staged attachments through backgrounding and retires the pending picker", async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const addEventListener = AppState.addEventListener;
  AppState.addEventListener = (event, handler) => {
    const onChange = handler as (state: AppStateStatus) => void;
    if (event === "change") listeners.add(onChange);
    return { remove: () => { listeners.delete(onChange); } };
  };
  function moveApp(state: AppStateStatus) {
    AppState.currentState = state;
    listeners.forEach((onChange) => onChange(state));
  }

  const service = new FakeBottoService();
  const send = jest.spyOn(service, "send");
  const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
  const late = attachmentInput("late.txt");
  jest.mocked(pickAttachments)
    .mockResolvedValueOnce({ inputs: [attachmentInput("staged.txt")] })
    .mockReturnValueOnce(picker.promise)
    .mockResolvedValueOnce({ inputs: [attachmentInput("copied.txt")] });

  try {
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const opening = (await service.snapshot()).conversation!.selection;
    await chooseAttachments();
    expect(await screen.findByLabelText("staged.txt")).toHaveAccessibilityValue({ text: "Attached" });
    await chooseAttachments();

    await act(() => moveApp("background"));
    await act(() => moveApp("active"));
    await act(() => picker.resolve({ inputs: [late] }));
    expect(late.discard).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("late.txt")).toBeNull();
    expect(screen.getByLabelText("staged.txt")).toHaveAccessibilityValue({ text: "Attached" });

    await chooseAttachments("Paste");
    expect(await screen.findByLabelText("copied.txt")).toHaveAccessibilityValue({ text: "Attached" });
    const sendButton = screen.getByRole("button", { name: "Send message" });
    expect(sendButton).toBeEnabled();
    await fireEvent.press(sendButton);
    expect(send.mock.calls.map(([message]) => [message.selection, message.attachments.map((file) => file.name)])).toEqual([
      [opening, ["staged.txt", "copied.txt"]],
    ]);
  } finally {
    await act(() => service.reset("default"));
    AppState.addEventListener = addEventListener;
  }
});

test("requires reattachment for a staged file from a retired opening", async () => {
  const service = new FakeBottoService();
  const send = jest.spyOn(service, "send");
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("old.txt")] });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const opening = (await service.snapshot()).conversation!.selection;
  await chooseAttachments();
  expect(await screen.findByLabelText("old.txt")).toHaveAccessibilityValue({ text: "Attached" });

  await act(async () => { expect((await service.selectSpace(lisbon.id))!.selection).not.toBe(opening); });
  expect(screen.getByLabelText("old.txt")).toHaveAccessibilityValue({ text: "Attach again" });
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});

test("Paste keeps the latest draft and stages only the files returned by the provider", async () => {
  const service = new FakeBottoService();
  const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
  jest.mocked(pickAttachments).mockReturnValueOnce(picker.promise);
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "My note");
  await chooseAttachments("Paste");
  await fireEvent.changeText(field, "My latest note");
  await act(() => picker.resolve({ text: "https://example.test/notes", inputs: [attachmentInput("untitled")] }));
  expect(field).toHaveDisplayValue("My latest note\nhttps://example.test/notes");
  expect(await screen.findByRole("button", { name: "Remove untitled" })).toBeVisible();
});

test("a file-only send can retry and keeps its sent preview after leaving the Space", async () => {
  const service = new FakeBottoService();
  service.failNext("send", { code: "failed", message: "One failed send" });
  const send = jest.spyOn(service, "send");
  const name = "brief.txt";
  jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput(name, async () => ({ data: Uint8Array.of(1), excerpt: "Local briefing text" }))] });
  const { rerender } = await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await chooseAttachments();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(screen.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(send.mock.calls.map(([message]) => [message.text, message.attachments.map((file) => file.name)])).toEqual([
    ["", [name]], ["", [name]],
  ]);
  expect(screen.queryByRole("button", { name: `Remove ${name}` })).toBeNull();
  expect(await screen.findByRole("button", { name: "Open brief.txt" })).toBeVisible();
  expect(screen.getByTestId("sent-attachment-stack")).toBeVisible();
  expect(screen.getByText("Local briefing text", { includeHiddenElements: true })).toBeOnTheScreen();
  await rerender(page({ service, space: garden }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  await rerender(page({ service, space: lisbon }));
  expect(await screen.findByRole("button", { name: "Open brief.txt" })).toBeVisible();
  expect(screen.getByTestId("sent-attachment-stack")).toBeVisible();
  expect(screen.getByText("Local briefing text", { includeHiddenElements: true })).toBeOnTheScreen();
  await act(() => service.reset("default"));
});

test("shows a pending approval and an interactive HTML reply in the same transcript", async () => {
  const service = new FakeBottoService();
  service.receiveReply(garden.id, "```html\n<p>Seed tray layout</p>\n```");
  await render(page({ service }));
  const list = await screen.findByTestId("chat-transcript");
  await fireEvent(list, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 640 } } });

  const transcript = within(list);
  expect(transcript.getByRole("header", { name: "Order seed trays" })).toBeVisible();
  expect(transcript.getByRole("button", { name: "Allow" })).toBeEnabled();
  await fireEvent.press(transcript.getByRole("button", { name: "Show HTML source" }));
  expect(screen.getByLabelText("Preview source")).toHaveTextContent("<p>Seed tray layout</p>");
});

test("opens the selected Space, shows the header activity and opens the bot page", async () => {
  const service = new FakeBottoService();
  const onOpenBotPage = jest.fn();
  await render(page({ service, onOpenBotPage }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  const header = screen.getByRole("button", { name: "Garden plan, Needs you" });
  await fireEvent.press(header);
  expect(onOpenBotPage).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("chat-working-indicator")).toBeNull();
});

test("keeps unsent drafts in their own Spaces after the screen and service are recreated", async () => {
  const view = await render(page({ service: new FakeBottoService() }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Order seeds Saturday");
  await view.rerender(page({ service: new FakeBottoService(), space: lisbon }));
  expect(await screen.findByLabelText("Message Pip")).toHaveDisplayValue("");
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Book the train");
  await view.unmount();

  await render(page({ service: new FakeBottoService() }));
  expect(await screen.findByLabelText("Message Pip")).toHaveDisplayValue("Order seeds Saturday");
});

test("dispatches one reserved send and clears only the draft that was accepted", async () => {
  const service = new FakeBottoService();
  const send = service.send.bind(service);
  let accept!: () => void;
  const receipt = new Promise<void>((resolve) => { accept = resolve; });
  const dispatch = jest.spyOn(service, "send").mockImplementation(async (input) => {
    await receipt;
    await send(input);
  });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Book the train");
  const action = screen.getByRole("button", { name: "Send message" });
  await fireEvent.press(action);
  await fireEvent.press(action);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(field).toHaveDisplayValue("Book the train");
  await act(() => accept());
  await waitFor(() => expect(field).toHaveDisplayValue(""));
  expect(await screen.findByText("Book the train")).toBeVisible();
});

test("keeps a blocked draft and sends it only after a deliberate retry", async () => {
  const service = new FakeBottoService();
  const dispatch = jest.spyOn(service, "send");
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await act(() => service.disconnect());
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Keep this plan");
  expect(screen.queryByText("Reconnect to send. Your message is kept.")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(screen.getByText("Reconnect to send. Your message is kept.")).toBeVisible();
  await act(() => service.connect());
  expect(screen.queryByText("Reconnect to send. Your message is kept.")).toBeNull();
  expect(field).toHaveDisplayValue("Keep this plan");
  expect(dispatch).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("Keep this plan")).toBeVisible();
});

test("a lost send receipt is reconciled against reopened history without replaying the send", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  service.loseNextAck("send", { disconnect: true });
  const dispatch = jest.spyOn(service, "send");
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Keep the receipt");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  const check = await screen.findByRole("button", { name: "Check message" });
  expect(field).toHaveDisplayValue("Keep the receipt");
  const stored = () => Storage.getItemSync(JSON.stringify(["space-draft", `tests-${testRun}`, lisbon.id]));
  expect(JSON.parse(stored()!)).toMatchObject({ text: "Keep the receipt", pending: { send: { text: "Keep the receipt" } } });
  await act(() => service.connect());
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Stop response" })).toBeEnabled();
  await fireEvent.press(check);
  await waitFor(() => expect(field).toHaveDisplayValue(""));
  expect(JSON.parse(stored()!)).not.toHaveProperty("pending");
  expect(await screen.findByText("Keep the receipt")).toBeVisible();
  expect(dispatch).toHaveBeenCalledTimes(1);
  await act(() => service.reset("default"));
});

test("checking an unconfirmed send that never arrived keeps the edited draft verbatim", async () => {
  const service = new FakeBottoService();
  service.failNext("send", { code: "uncertain", message: "Receipt lost" });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Book the train");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  const check = await screen.findByRole("button", { name: "Check message" });
  await fireEvent.changeText(field, "Book the train tomorrow");
  await fireEvent.press(check);
  expect(field).toHaveDisplayValue("Book the train tomorrow");
  expect(screen.queryByRole("button", { name: "Check message" })).toBeNull();
});

test("can stop the active turn once while a Steer receipt is pending", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  const opening = (await service.selectSpace(lisbon.id))!;
  await service.send({ spaceId: lisbon.id, selection: opening.selection, text: "First", attachments: [] });
  const steerReceipt = Promise.withResolvers<void>();
  const stopReceipt = Promise.withResolvers<void>();
  const steer = jest.spyOn(service, "steer").mockReturnValue(steerReceipt.promise);
  const stop = jest.spyOn(service, "stopTurn").mockReturnValue(stopReceipt.promise);
  try {
    await render(page({ service, space: lisbon }));
    await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Follow up");
    await fireEvent.press(screen.getByRole("button", { name: "Steer message" }));
    expect(steer).toHaveBeenCalledTimes(1);
    const action = screen.getByRole("button", { name: "Stop response" });
    expect(action).toBeEnabled();
    await fireEvent.press(action);
    await fireEvent.press(action);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop.mock.calls[0]?.[0].turnId).toBe(steer.mock.calls[0]?.[0].turnId);
  } finally {
    await act(async () => {
      stopReceipt.resolve();
      steerReceipt.resolve();
      service.reset("default");
    });
  }
});

test("steers the current turn by default and queues through the working action menu", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Outline the trip");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  const started = (await service.snapshot()).conversation;
  expect(started?.activeTurnId).toEqual(expect.any(String));

  await fireEvent.changeText(field, "Make it kid friendly");
  await fireEvent.press(screen.getByRole("button", { name: "Steer message" }));
  expect(await screen.findByText("Make it kid friendly")).toBeVisible();
  expect((await service.snapshot()).conversation?.activeTurnId).toBe(started?.activeTurnId);

  await fireEvent.changeText(field, "Check museum hours");
  await fireEvent(screen.getByRole("button", { name: "Steer message" }), "longPress");
  await fireEvent.press(screen.getByRole("button", { name: "Queue" }));
  expect((await service.snapshot()).conversation?.queuedMessages.map(({ text }) => text)).toEqual(["Check museum hours"]);
  await act(() => service.reset("default"));
});

test("keeps showing the Space’s model while no models are listed", async () => {
  const service = new FakeBottoService();
  jest.spyOn(service, "listModels").mockResolvedValue([]);
  await render(page({ service, space: lisbon }));
  const chip = await screen.findByRole("button", { name: "Model: claude-opus" });
  // As in SwiftUI, the chip still opens and says why there is nothing to pick.
  expect(chip).toBeEnabled();
  await fireEvent.press(chip);
  expect(await screen.findByRole("button", { name: "No models available" })).toBeDisabled();
});

test("stops saying models are loading once the list fails", async () => {
  const service = new FakeBottoService();
  jest.spyOn(service, "listModels").mockRejectedValue(new Error("offline"));
  await render(page({ service, space: lisbon }));
  await fireEvent.press(await screen.findByRole("button", { name: "Model: claude-opus" }));
  expect(await screen.findByRole("button", { name: "No models available" })).toBeDisabled();
  expect(screen.queryByText("Loading models…")).toBeNull();
});

test("keeps the models it listed when a later refresh fails", async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const addEventListener = AppState.addEventListener;
  AppState.addEventListener = (event, handler) => {
    const onChange = handler as (state: AppStateStatus) => void;
    if (event === "change") listeners.add(onChange);
    return { remove: () => { listeners.delete(onChange); } };
  };
  try {
    const service = new FakeBottoService();
    const listModels = jest.spyOn(service, "listModels");
    await render(page({ service, space: lisbon }));
    expect(await screen.findByRole("button", { name: "Model: Claude Opus" })).toBeVisible();
    listModels.mockRejectedValue(new Error("offline"));
    for (const state of ["background", "active"] as const) {
      await act(async () => {
        AppState.currentState = state;
        listeners.forEach((onChange) => onChange(state));
      });
    }
    await waitFor(() => expect(listModels).toHaveBeenCalledTimes(2));
    await fireEvent.press(await screen.findByRole("button", { name: "Model: Claude Opus" }));
    expect(await screen.findByText("GPT Codex")).toBeVisible();
    expect(screen.queryByText("No models available")).toBeNull();
  } finally {
    AppState.addEventListener = addEventListener;
  }
});

test("changes the selected Space’s model from the composer chip", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  const option = (await service.listModels()).find(({ label }) => label === "GPT Codex")!;
  const opening = (await service.selectSpace(lisbon.id))!;
  await service.send({ spaceId: lisbon.id, selection: opening.selection, text: "First", attachments: [] });
  const receipt = Promise.withResolvers<void>();
  const setModel = service.setSpaceModel.bind(service);
  const changeModel = jest.spyOn(service, "setSpaceModel").mockImplementation(async (...args) => {
    await receipt.promise;
    await setModel(...args);
  });
  try {
    await render(page({ service, space: lisbon }));
    await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Follow up");
    await fireEvent.press(await screen.findByRole("button", { name: "Model: Claude Opus" }));
    await fireEvent.press(screen.getByRole("button", { name: "GPT Codex" }));
    expect(changeModel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Steer message" })).toBeVisible();
    await act(() => receipt.resolve());
    const space = (await service.snapshot()).spaces.find(({ id }) => id === lisbon.id);
    expect(space?.model).toEqual({ providerInstanceId: option.providerInstanceId, model: option.modelId });
  } finally {
    await act(() => {
      receipt.resolve();
      service.reset("default");
    });
  }
});

test("saves an edited queued message and can keep later edits as a local draft", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  const selection = (await service.selectSpace(lisbon.id))!.selection;
  await service.send({ spaceId: lisbon.id, selection, text: "First", attachments: [] });
  await service.send({ spaceId: lisbon.id, selection, text: "Original question", attachments: [] });
  try {
    await render(page({ service, space: lisbon }));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit queued message 1" }));
    await fireEvent.changeText(screen.getByLabelText("Queued message text"), "Revised question");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Revised question")).toBeVisible();
    expect((await service.snapshot()).conversation?.queuedMessages[0]?.text).toBe("Revised question");

    await fireEvent.press(screen.getByRole("button", { name: "Edit queued message 1" }));
    await fireEvent.changeText(screen.getByLabelText("Queued message text"), "A different question");
    await fireEvent.press(screen.getByRole("button", { name: "Keep as draft" }));
    expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("A different question");
    expect((await service.snapshot()).conversation?.queuedMessages[0]?.text).toBe("Revised question");
  } finally {
    await act(() => service.reset("default"));
  }
});

test("keeps local edits when a queued message leaves before Save", async () => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  const selection = (await service.selectSpace(lisbon.id))!.selection;
  await service.send({ spaceId: lisbon.id, selection, text: "First", attachments: [] });
  await service.send({ spaceId: lisbon.id, selection, text: "Queued question", attachments: [] });
  try {
    await render(page({ service, space: lisbon }));
    await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Current draft");
    await fireEvent.press(screen.getByRole("button", { name: "Edit queued message 1" }));
    await fireEvent.changeText(screen.getByLabelText("Queued message text"), "My edit");
    await act(() => service.stop(lisbon.id, selection));
    expect(await screen.findByRole("header", { name: "Message has left the queue" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Keep as draft" }));
    expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Current draft\n\nMy edit");
    expect(service.mutationLog().some(({ method }) => method === "replaceQueuedMessage")).toBe(false);
  } finally {
    await act(() => service.reset("default"));
  }
});

test.each(["receipt first", "signal first"])("plays Stop feedback only after the receipt and the matching turn ending (%s)", async (order) => {
  const service = new FakeBottoService({ replyDelayMs: 5_000 });
  const selection = (await service.selectSpace(lisbon.id))!.selection;
  await service.send({ spaceId: lisbon.id, selection, text: "First", attachments: [] });
  await service.send({ spaceId: lisbon.id, selection, text: "Queued next", attachments: [] });
  const accepted = Promise.withResolvers<void>();
  const interrupt = service.stopTurn.bind(service);
  const stop = jest.spyOn(service, "stopTurn").mockImplementation(async (input) => {
    if (order === "signal first") {
      await interrupt(input);
      await accepted.promise;
    }
  });
  const play = jest.spyOn(haptics, "play").mockImplementation(() => {});
  try {
    await render(page({ service, space: lisbon }));
    const list = await screen.findByTestId("chat-transcript");
    await fireEvent(list, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 640 } } });
    await fireEvent.press(screen.getByRole("button", { name: "Stop response" }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();
    await act(async () => {
      if (order === "receipt first") await interrupt(stop.mock.calls[0]![0]);
      else accepted.resolve();
    });
    expect(play.mock.calls).toEqual([["stopped"]]);
  } finally {
    play.mockRestore();
    await act(() => service.reset("default"));
  }
});

test("keeps history readable after disconnect and during a quiet revalidation", async () => {
  const service = new FakeBottoService();
  await render(page({ service }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  await act(() => service.disconnect());
  expect(screen.getByText(gardenReply)).toBeVisible();
  expect(screen.getByText("Previously waiting")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Garden plan, Needs you" })).toBeNull();
  expect(screen.queryByText("Opening your space…")).toBeNull();
  await act(() => service.connect());
  expect(await screen.findByRole("button", { name: "Garden plan, Needs you" })).toBeVisible();
  expect(screen.getByText(gardenReply)).toBeVisible();
});

test("a new screen can read cached history offline and keeps it through a failed refresh", async () => {
  const readingScope = "offline-reopen";
  const seeded = new FakeBottoService();
  const view = await render(page({ service: seeded, scope: readingScope }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  await view.unmount();

  const offline = new FakeBottoService({ connected: false });
  offline.failNext("selectSpace", { code: "failed", message: "Opening failed" });
  await render(page({ service: offline, scope: readingScope }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  expect(screen.getByText("Previously waiting")).toBeVisible();
  await act(() => offline.connect());
  const retry = await screen.findByRole("button", { name: "Retry opening this space" });
  expect(screen.getByText(gardenReply)).toBeVisible();
  await fireEvent.press(retry);
  expect(await screen.findByRole("button", { name: "Garden plan, Needs you" })).toBeVisible();
  expect(screen.queryByTestId("chat-opening-retry")).toBeNull();
});

test("an uncached open can fail and the retry loads the current Space exactly once", async () => {
  const service = new FakeBottoService();
  service.failNext("selectSpace", { code: "failed", message: "Opening failed" });
  await render(page({ service, space: lisbon, scope: "retry" }));
  const retry = await screen.findByRole("button", { name: "Retry opening this space" });
  expect(screen.queryByText(lisbonReply)).toBeNull();
  await fireEvent.press(retry);
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  expect(screen.getByTestId("chat-earlier-history")).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(2);
});

test("ignores an opening that finishes after selection changes", async () => {
  const service = new FakeBottoService();
  const selectSpace = service.selectSpace.bind(service);
  let finish: (value: Conversation | null) => void = () => {};
  const late = new Promise<Conversation | null>((resolve) => { finish = resolve; });
  const choose = jest.spyOn(service, "selectSpace").mockImplementation((id) => id === garden.id ? late : selectSpace(id));
  const view = await render(page({ service, scope: "late" }));
  await waitFor(() => expect(choose).toHaveBeenCalledWith(garden.id));
  await view.rerender(page({ service, space: lisbon, scope: "late" }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  await act(() => finish({ ...fakeSeeds.default.conversations.find((item) => item.spaceId === garden.id)!, selection: "retired" }));
  expect(screen.queryByText(gardenReply)).toBeNull();
  expect(await spaceCache.load("late", garden.id)).toBeUndefined();
});

test("a covered reader leaves the selection to the focused screen", async () => {
  const service = new FakeBottoService();
  const view = await render(page({ service, focused: false }));
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(0);
  await view.rerender(page({ service, focused: true }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(1);
});

test("keeps a stream update that arrives while the initial snapshot is in flight", async () => {
  const service = new FakeBottoService();
  await service.selectSpace(lisbon.id);
  const snapshot = await service.snapshot();
  let deliver: () => void = () => {};
  jest.spyOn(service, "snapshot").mockReturnValue(new Promise((resolve) => {
    deliver = () => resolve(snapshot);
  }));

  await render(page({ service, space: lisbon, scope: "initial-snapshot" }));
  await act(() => service.receiveReply(lisbon.id, "A newer reply arrived."));
  await act(deliver);
  expect(await screen.findByText("A newer reply arrived.")).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(1);
});

test("uses the selection restored by the paired service before its connected publication", async () => {
  const service = new FakeBottoService();
  let publish: (event: BottoEvent) => void = () => {};
  jest.spyOn(service, "subscribe").mockImplementation((observe) => {
    publish = observe;
    return () => {};
  });
  await render(page({ service, space: lisbon }));
  expect(await screen.findByText(lisbonReply)).toBeVisible();
  const initial = (await service.snapshot()).conversation!;
  const send = jest.spyOn(service, "send").mockResolvedValue();
  const field = screen.getByLabelText("Message Pip");
  await fireEvent.changeText(field, "Draft through recovery");
  await act(() => {
    publish({ type: "connection", connection: { state: "connecting" } });
    publish({ type: "selection", spaceId: lisbon.id });
    publish({ type: "conversation", conversation: {
      ...initial, selection: "restored", messages: [
        ...initial.messages, { id: "restored-message", text: "Reply from the restored selection.", role: "assistant", attachments: [] },
      ],
    } });
  });
  expect(screen.queryByText("Reply from the restored selection.")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(send).not.toHaveBeenCalled();
  await act(() => publish({ type: "connection", connection: { state: "connected" } }));
  expect(await screen.findByText("Reply from the restored selection.")).toBeVisible();
  expect(field).toHaveDisplayValue("Draft through recovery");
  expect(send).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ selection: "restored", text: "Draft through recovery" }));
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(1);
});

test("selection retirement keeps history readable and offers a fresh retry", async () => {
  const service = new FakeBottoService();
  await render(page({ service }));
  expect(await screen.findByRole("button", { name: "Garden plan, Needs you" })).toBeVisible();
  await act(() => service.selectSpace(lisbon.id));
  expect(screen.getByText(gardenReply)).toBeVisible();
  expect(screen.queryByText(lisbonReply)).toBeNull();
  expect(screen.getByText("Previously waiting")).toBeVisible();
  await fireEvent.press(await screen.findByRole("button", { name: "Retry opening this space" }));
  expect(await screen.findByRole("button", { name: "Garden plan, Needs you" })).toBeVisible();
});

test("marks only the live watermark once the unread transcript is visible at Latest", async () => {
  let onAppStateChange: (state: AppStateStatus) => void = () => {};
  const addEventListener = AppState.addEventListener;
  AppState.addEventListener = (event, listener) => {
    if (event === "change") onAppStateChange = listener as (state: AppStateStatus) => void;
    return { remove: () => {} };
  };
  try {
    const service = new FakeBottoService();
    const markReadThrough = jest.spyOn(service, "markSpaceReadThrough");
    const unread = { ...lisbon, isUnread: true };
    const view = await render(page({ service, space: unread }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const list = screen.getByTestId("chat-transcript");
    const readOlder = { nativeEvent: { contentOffset: { x: 0, y: 240 } } };
    await fireEvent(list, "scrollBeginDrag", readOlder);
    await fireEvent(list, "scrollEndDrag", readOlder);
    await act(() => onAppStateChange("active"));
    await fireEvent(list, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 640 } } });
    expect(markReadThrough).not.toHaveBeenCalled();
    await act(() => service.receiveReply(lisbon.id, "An unread reply arrived."));
    const live = (await service.snapshot()).conversation!;
    await act(() => onAppStateChange("background"));
    await fireEvent.press(await screen.findByRole("button", { name: "Latest messages" }));
    expect(markReadThrough).not.toHaveBeenCalled();
    await act(() => onAppStateChange("active"));
    expect(markReadThrough).toHaveBeenCalledTimes(1);
    expect(markReadThrough).toHaveBeenCalledWith({ spaceId: lisbon.id, selection: live.selection, through: live.visitMark });
    await view.rerender(page({ service, space: unread, focused: false }));
    expect(screen.getByTestId("t3-chat-header").props.accessibilityHint).toBe("Open Pip’s page.");
    expect(markReadThrough).toHaveBeenCalledTimes(1);
  } finally {
    AppState.addEventListener = addEventListener;
  }
});

test("retains the last bot identity when refocusing with a failed snapshot", async () => {
  const service = new FakeBottoService();
  const view = await render(page({ service }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  expect(screen.getByTestId("t3-chat-header").props.accessibilityHint).toBe("Open Pip’s page.");
  await view.rerender(page({ service, focused: false }));
  jest.spyOn(service, "snapshot").mockRejectedValueOnce(new Error("Snapshot unavailable"));
  await view.rerender(page({ service, focused: true }));
  expect(await screen.findByRole("button", { name: "Retry opening this space" })).toBeVisible();
  expect(screen.getByTestId("t3-chat-header").props.accessibilityHint).toBe("Open Pip’s page.");
});

function stubAppState() {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const addEventListener = AppState.addEventListener;
  AppState.addEventListener = (event, handler) => {
    const onChange = handler as (state: AppStateStatus) => void;
    if (event === "change") listeners.add(onChange);
    return { remove: () => { listeners.delete(onChange); } };
  };
  return {
    moveApp(state: AppStateStatus) {
      AppState.currentState = state;
      listeners.forEach((onChange) => onChange(state));
    },
    restore() { AppState.addEventListener = addEventListener; },
  };
}

describe("Paste puts clipboard text at the caret, like the SwiftUI editor", () => {
  async function pasteInto(draft: string, caret: { start: number; end: number } | undefined, text: string) {
    const service = new FakeBottoService();
    jest.mocked(pickAttachments).mockResolvedValueOnce({ text, inputs: [attachmentInput("clip.txt")] });
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const field = screen.getByLabelText("Message Pip");
    await fireEvent.changeText(field, draft);
    if (caret) {
      await fireEvent(field, "focus");
      await fireEvent(field, "selectionChange", { nativeEvent: { selection: caret } });
      await fireEvent(field, "blur");
    }
    await chooseAttachments("Paste");
    expect(await screen.findByRole("button", { name: "Remove clip.txt" })).toBeVisible();
    return field;
  }

  test("inserts at a collapsed caret", async () => {
    const field = await pasteInto("Hello world", { start: 5, end: 5 }, ", big");
    expect(field).toHaveDisplayValue("Hello, big world");
  });

  test("replaces the selected text", async () => {
    const field = await pasteInto("Hello world", { start: 6, end: 11 }, "there");
    expect(field).toHaveDisplayValue("Hello there");
  });

  test("places the next paste after the inserted text", async () => {
    const field = await pasteInto("ac", { start: 1, end: 1 }, "b");
    expect(field).toHaveDisplayValue("abc");
    jest.mocked(pickAttachments).mockResolvedValueOnce({ text: "B", inputs: [] });
    await chooseAttachments("Paste");
    await waitFor(() => expect(field).toHaveDisplayValue("abBc"));
  });

  test("keeps a new line between pastes into a field that was never focused", async () => {
    const service = new FakeBottoService();
    jest.mocked(pickAttachments)
      .mockResolvedValueOnce({ text: "world", inputs: [] })
      .mockResolvedValueOnce({ text: "again", inputs: [] });
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const field = screen.getByLabelText("Message Pip");
    await fireEvent.changeText(field, "Hello");
    await chooseAttachments("Paste");
    await waitFor(() => expect(field).toHaveDisplayValue("Hello\nworld"));
    await chooseAttachments("Paste");
    await waitFor(() => expect(field).toHaveDisplayValue("Hello\nworld\nagain"));
  });

  test("drops a caret when the text changes without a new selection", async () => {
    const service = new FakeBottoService();
    jest.mocked(pickAttachments).mockResolvedValueOnce({ text: "Clip", inputs: [] });
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const field = screen.getByLabelText("Message Pip");
    await fireEvent.changeText(field, "Hello world");
    await fireEvent(field, "focus");
    await fireEvent(field, "selectionChange", { nativeEvent: { selection: { start: 6, end: 11 } } });
    await fireEvent(field, "blur");
    await fireEvent.changeText(field, "Hi");
    await chooseAttachments("Paste");
    await waitFor(() => expect(field).toHaveDisplayValue("Hi\nClip"));
  });

  test("hands the caret to the field once, then releases it", async () => {
    const field = await pasteInto("ac", { start: 1, end: 1 }, "b");
    expect(field).toHaveDisplayValue("abc");
    await waitFor(() => expect(field.props.selection).toBeUndefined());
  });

  test("ignores a selection the field reported before it was focused", async () => {
    const service = new FakeBottoService();
    jest.mocked(pickAttachments).mockResolvedValueOnce({ text: "Later", inputs: [] });
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const field = screen.getByLabelText("Message Pip");
    await fireEvent.changeText(field, "First");
    await fireEvent(field, "selectionChange", { nativeEvent: { selection: { start: 0, end: 0 } } });
    await chooseAttachments("Paste");
    await waitFor(() => expect(field).toHaveDisplayValue("First\nLater"));
  });

  test("falls back to a new line at the end when the draft changed after the caret was read", async () => {
    const service = new FakeBottoService();
    const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
    jest.mocked(pickAttachments).mockReturnValueOnce(picker.promise);
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    const field = screen.getByLabelText("Message Pip");
    await fireEvent.changeText(field, "Draft");
    await fireEvent(field, "focus");
    await fireEvent(field, "selectionChange", { nativeEvent: { selection: { start: 2, end: 2 } } });
    await chooseAttachments("Paste");
    await act(() => setSpaceDraft(`tests-${testRun}`, lisbon.id, "Draft edited elsewhere"));
    await act(() => picker.resolve({ text: "Clip", inputs: [] }));
    expect(field).toHaveDisplayValue("Draft edited elsewhere\nClip");
  });
});

describe("an interrupted import shows the SwiftUI notice", () => {
  const stopped = "Attachment import stopped. Check the attached files before sending.";

  async function importTwo(service = new FakeBottoService()) {
    const uploading = Promise.withResolvers<void>();
    const upload = service.uploadAttachment.bind(service);
    jest.spyOn(service, "uploadAttachment").mockImplementationOnce(async (...args) => {
      await uploading.promise;
      return upload(...args);
    });
    jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("held.txt"), attachmentInput("next.txt")] });
    await render(page({ service, space: lisbon }));
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    await chooseAttachments();
    expect(await screen.findByLabelText("held.txt")).toHaveAccessibilityValue({ text: "Uploading" });
    return { service, uploading };
  }

  test("after Cancel All, until the next import starts", async () => {
    const { uploading } = await importTwo();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel All" }));
    expect(screen.getByText(stopped)).toBeVisible();
    await act(() => uploading.resolve());
    expect(screen.getByText(stopped)).toBeVisible();
    jest.mocked(pickAttachments).mockResolvedValueOnce({ inputs: [attachmentInput("again.txt")] });
    await chooseAttachments();
    expect(await screen.findByLabelText("again.txt")).toHaveAccessibilityValue({ text: "Attached" });
    expect(screen.queryByText(stopped)).toBeNull();
  });

  test("not after cancelling a single file", async () => {
    const { uploading } = await importTwo();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel next.txt" }));
    await act(() => uploading.resolve());
    expect(screen.queryByText(stopped)).toBeNull();
  });

  test("when the opening is renewed during the import", async () => {
    const { service, uploading } = await importTwo();
    await act(() => service.selectSpace(lisbon.id));
    expect(screen.getByText(stopped)).toBeVisible();
    await act(() => uploading.resolve());
    expect(screen.getByText(stopped)).toBeVisible();
  });

  test("when a sheet covers the Space during the import", async () => {
    const { uploading } = await importTwo();
    await fireEvent.press(screen.getByRole("button", { name: /^Change icon for / }));
    expect(screen.getByText(stopped)).toBeVisible();
    await act(() => uploading.resolve());
    expect(screen.queryByLabelText("next.txt")).toBeNull();
  });

  test("not after the import's service is replaced, even while the new one opens", async () => {
    const { uploading } = await importTwo();
    const replacement = new FakeBottoService();
    const opening = Promise.withResolvers<void>();
    const snapshot = replacement.snapshot.bind(replacement);
    jest.spyOn(replacement, "snapshot").mockImplementationOnce(async () => {
      await opening.promise;
      return snapshot();
    });
    await screen.rerender(page({ service: replacement, space: lisbon }));
    expect(screen.queryByText(stopped)).toBeNull();
    // The new service opens while the old upload is still draining.
    await act(() => opening.resolve());
    expect(await screen.findByText(lisbonReply)).toBeVisible();
    expect(screen.queryByText(stopped)).toBeNull();
    await act(() => uploading.resolve());
    expect(screen.queryByText(stopped)).toBeNull();
  });

  test("after backgrounding during the import, and still on return", async () => {
    const { moveApp, restore } = stubAppState();
    try {
      const { uploading } = await importTwo();
      await act(() => moveApp("background"));
      await act(() => moveApp("active"));
      await act(() => uploading.resolve());
      expect(screen.getByText(stopped)).toBeVisible();
      expect(screen.queryByLabelText("next.txt")).toBeNull();
    } finally {
      restore();
    }
  });

  test("a failure notice also survives backgrounding, as in SwiftUI", async () => {
    const { moveApp, restore } = stubAppState();
    try {
      jest.mocked(pickAttachments).mockResolvedValueOnce({
        inputs: [attachmentInput("bad.txt", async () => { throw new Error("Couldn’t read bad.txt."); })],
      });
      await render(page({ service: new FakeBottoService(), space: lisbon }));
      expect(await screen.findByText(lisbonReply)).toBeVisible();
      await chooseAttachments();
      expect(await screen.findByText("Couldn’t read bad.txt.")).toBeVisible();
      await act(() => moveApp("background"));
      await act(() => moveApp("active"));
      expect(screen.getByText("Couldn’t read bad.txt.")).toBeVisible();
    } finally {
      restore();
    }
  });

  test("not when backgrounding with only the picker open", async () => {
    const { moveApp, restore } = stubAppState();
    try {
      const picker = Promise.withResolvers<Awaited<ReturnType<typeof pickAttachments>>>();
      jest.mocked(pickAttachments).mockReturnValueOnce(picker.promise);
      await render(page({ service: new FakeBottoService(), space: lisbon }));
      expect(await screen.findByText(lisbonReply)).toBeVisible();
      await chooseAttachments();
      await act(() => moveApp("background"));
      await act(() => moveApp("active"));
      await act(() => picker.resolve({ inputs: [] }));
      expect(screen.queryByText(stopped)).toBeNull();
    } finally {
      restore();
    }
  });
});
