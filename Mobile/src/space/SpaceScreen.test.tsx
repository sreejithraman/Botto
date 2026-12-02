import type { BottoEvent, BottoService, Conversation, Space } from "@botto/core/contract";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Storage } from "expo-sqlite/kv-store";
import { AppState, type AppStateStatus } from "react-native";
import { haptics } from "../haptics";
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
jest.mock("@expo/ui/swift-ui", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  const Button = ({ label, onPress }: { label: string; onPress: () => void }) => (
    <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable>
  );
  function Menu({ label, children, onPrimaryAction, modifiers }: {
    label: React.ReactNode; children: React.ReactNode; onPrimaryAction?: () => void;
    modifiers?: { $type: string; label?: string }[];
  }) {
    const [open, setOpen] = React.useState(false);
    const show = () => setOpen(true);
    return <><Pressable accessibilityRole="button" onPress={onPrimaryAction ?? show} onLongPress={show}
      accessibilityLabel={modifiers?.find(({ $type }) => $type === "accessibilityLabel")?.label}>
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
});
afterEach(() => { AppState.currentState = previousAppState; });

function page(props: { service: BottoService; space?: Space; focused?: boolean; scope?: string; onOpenBotPage?: () => void }) {
  return <SpaceScreen service={props.service} workspaceScope={props.scope ?? `tests-${testRun}`} space={props.space ?? garden}
    focused={props.focused ?? true} onOpenBotPage={props.onOpenBotPage ?? (() => {})} />;
}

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
