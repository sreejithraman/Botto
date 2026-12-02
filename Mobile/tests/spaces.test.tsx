import { act, fireEvent, renderRouter, screen, testRouter, waitFor, within } from "expo-router/testing-library";
import { FakeBottoService } from "@botto/core/fake";
import { Dimensions, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { demoService } from "../src/shell/demoService";

jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@shopify/react-native-skia", () => ({ Skia: { Surface: { Make: () => null } } }));
jest.mock("../src/shell/demoService");

// Expo Router's Reanimated mock predates these Gesture Handler detector APIs.
Object.assign(jest.requireMock("react-native-reanimated"), {
  isSharedValue: () => false,
  useComposedEventHandler: () => null,
});

const mockDemoService = jest.mocked(demoService);
const window = Dimensions.get("window");

beforeEach(() => {
  jest.spyOn(Dimensions, "get").mockReturnValue({ ...window, width: 390 });
  const warn = console.warn;
  jest.spyOn(console, "warn").mockImplementation((message, ...args) => {
    // The simulator spike checks the visible transition through this native host remount.
    if (!String(message).startsWith("NativeTabs remounted and reset all tab state")) warn(message, ...args);
  });
  mockDemoService.mockReturnValue(new FakeBottoService());
});

afterEach(() => jest.restoreAllMocks());

test("opens the Space that needs you and reaches another Space through the panel", async () => {
  const router = await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));

  const panel = within(await screen.findByTestId("spaces-panel"));
  expect(panel.getByRole("header", { name: "Pip" })).toBeVisible();
  expect(panel.getByRole("header", { name: "Pinned" })).toBeVisible();
  expect(panel.getByRole("header", { name: "Spaces" })).toBeVisible();
  expect(panel.getByRole("button", { name: "Pip, Main Space" })).toBeVisible();
  expect(panel.getByRole("button", { name: "Garden plan, Needs you" })).toBeVisible();
  expect(panel.getByText("Garden plan").props.numberOfLines).toBe(1);
  expect(panel.getByRole("button", { name: "Tax documents" })).toBeVisible();
  expect(panel.getByRole("button", { name: "Create a space" })).toBeVisible();
  expect(panel.queryByText("Old ideas")).toBeNull();

  await fireEvent.press(panel.getByRole("button", { name: "Search" }));
  await fireEvent.changeText(panel.getByLabelText("Search Spaces"), "Lisbon");
  expect(panel.queryByRole("button", { name: "Tax documents" })).toBeNull();
  await fireEvent.press(panel.getByRole("button", { name: "Lisbon trip" }));
  expect(await screen.findByText("Lisbon trip")).toBeVisible();
  expect(screen.getByText("Plan three days in Lisbon.")).toBeVisible();
  expect(router.getPathname()).toBe("/pin-1");
});

test("pinning, dragging and unpinning update the saved pin order", async () => {
  const service = new FakeBottoService();
  mockDemoService.mockReturnValue(service);
  const router = await renderRouter();
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "A note for Garden plan");
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  const garden = () => panel.getByRole("button", { name: "Garden plan, Needs you" });

  await fireEvent(garden(), "accessibilityAction", { nativeEvent: { actionName: "pin" } });
  const pinned = (await service.snapshot()).spaces.find(({ id }) => id === "thread-garden");
  expect(pinned?.pinOrder).toBeDefined();
  await waitFor(() => expect(router.getPathname()).toBe("/pin-2"));

  await act(async () => {
    fireGestureHandler(getByGestureTestId("reorder-pin-thread-garden"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: -8 },
      { state: State.ACTIVE, translationY: -48 },
      { state: State.END, translationY: -48 },
    ]);
  });
  const snapshot = await service.snapshot();
  const first = snapshot.spaces.find(({ id }) => id === "thread-garden")?.pinOrder;
  const second = snapshot.spaces.find(({ id }) => id === "thread-lisbon")?.pinOrder;
  expect(first).toEqual(expect.any(String));
  expect(second).toEqual(expect.any(String));
  expect(first! < second!).toBe(true);
  expect(service.mutationLog()).toContainEqual({
    method: "movePinnedSpace", args: ["thread-garden", { before: "thread-lisbon" }],
  });
  expect(panel.getByRole("button", { name: "Garden plan, Needs you", selected: true })).toBeVisible();
  await waitFor(() => expect(router.getPathname()).toBe("/pin-1"));

  await fireEvent(garden(), "accessibilityAction", { nativeEvent: { actionName: "unpin" } });
  expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden"))
    .toMatchObject({ isPinned: false });
  expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden")?.pinOrder).toBeUndefined();
  expect(panel.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
  await fireEvent.press(panel.getByRole("button", { name: "Close Spaces" }));
  await waitFor(() => expect(router.getPathname()).toBe("/main"));
  expect(screen.getByDisplayValue("A note for Garden plan")).toBeVisible();
});

test("uses the rail placeholder at 600 points", async () => {
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 600 });
  const router = await renderRouter();
  expect(await screen.findByTestId("ipad-shell")).toBeVisible();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(router.getPathname()).toBe("/");
});

test("uses the tabs at 599 points", async () => {
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 599 });
  const router = await renderRouter();
  await waitFor(() => expect(router.getPathname()).toBe("/main"));
  expect(screen.queryByTestId("ipad-shell")).toBeNull();
});

test("opens the Bot page from Main and returns to the same conversation", async () => {
  const service = new FakeBottoService();
  service.setSpaceAway("thread-garden", true);
  mockDemoService.mockReturnValue(service);
  const router = await renderRouter({
    appDir: "./app",
    overrides: {
      "bot/index": () => <Text accessibilityRole="header">Bot page fixture</Text>,
    },
  });

  expect(await screen.findByText("Good morning!")).toBeVisible();
  const original = await service.snapshot();
  expect(original.conversation?.selection).toEqual(expect.any(String));
  await fireEvent.press(screen.getByRole("button", { name: "Open Pip’s page" }));
  expect(await screen.findByRole("header", { name: "Bot page fixture" })).toBeVisible();
  expect(router.getPathname()).toBe("/bot");

  await testRouter.back("/main");
  expect(await screen.findByText("Good morning!")).toBeVisible();
  expect((await service.snapshot()).conversation?.selection).toBe(original.conversation?.selection);
});
