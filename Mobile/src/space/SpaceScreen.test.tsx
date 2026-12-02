import type { BottoEvent, BottoService, Conversation, Space } from "@botto/core/contract";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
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

const garden = fakeSeeds.default.spaces.find((space) => space.id === "thread-garden")!;
const lisbon = fakeSeeds.default.spaces.find((space) => space.id === "thread-lisbon")!;
const gardenReply = "May I order the seed trays?";
const lisbonReply = "Plan three days in Lisbon.";
let testRun = 0;
beforeEach(() => { testRun++; });

function page(props: { service: BottoService; space?: Space; focused?: boolean; scope?: string; onOpenBotPage?: () => void }) {
  return <SpaceScreen service={props.service} workspaceScope={props.scope ?? `tests-${testRun}`} space={props.space ?? garden}
    focused={props.focused ?? true} onOpenBotPage={props.onOpenBotPage ?? (() => {})} />;
}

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

test("keeps history readable after disconnect and during a quiet revalidation", async () => {
  const service = new FakeBottoService();
  await render(page({ service }));
  expect(await screen.findByText(gardenReply)).toBeVisible();
  await act(() => service.disconnect());
  expect(screen.getByText(gardenReply)).toBeVisible();
  expect(screen.getByText("Previously waiting")).toBeVisible();
  expect(screen.queryByText("Needs you")).toBeNull();
  expect(screen.queryByText("Opening your space…")).toBeNull();
  await act(() => service.connect());
  expect(await screen.findByText("Needs you")).toBeVisible();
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
  expect(await screen.findByText("Needs you")).toBeVisible();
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
  await act(() => {
    publish({ type: "connection", connection: { state: "connecting" } });
    publish({ type: "selection", spaceId: lisbon.id });
    publish({ type: "conversation", conversation: {
      ...initial, selection: "restored", messages: [
        ...initial.messages, { id: "restored-message", text: "Reply from the restored selection.", role: "assistant", attachments: [] },
      ],
    } });
    publish({ type: "connection", connection: { state: "connected" } });
  });
  expect(await screen.findByText("Reply from the restored selection.")).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "selectSpace")).toHaveLength(1);
});

test("selection retirement keeps history readable and offers a fresh retry", async () => {
  const service = new FakeBottoService();
  await render(page({ service }));
  expect(await screen.findByText("Needs you")).toBeVisible();
  await act(() => service.selectSpace(lisbon.id));
  expect(screen.getByText(gardenReply)).toBeVisible();
  expect(screen.queryByText(lisbonReply)).toBeNull();
  expect(screen.getByText("Previously waiting")).toBeVisible();
  await fireEvent.press(await screen.findByRole("button", { name: "Retry opening this space" }));
  expect(await screen.findByText("Needs you")).toBeVisible();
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
