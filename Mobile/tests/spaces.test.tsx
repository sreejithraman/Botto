import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { FakeBottoService } from "@botto/core/fake";
import { Dimensions, Platform } from "react-native";
import { demoService } from "../src/shell/demoService";

jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@shopify/react-native-skia", () => ({ Skia: { Surface: { Make: () => null } } }));
jest.mock("../src/shell/demoService");

// Expo Router's Reanimated mock predates the gesture handler's shared-value check.
Object.assign(jest.requireMock("react-native-reanimated"), { isSharedValue: () => false });

const mockDemoService = jest.mocked(demoService);
const window = Dimensions.get("window");

function mockIPad(isPad: boolean) {
  if (Platform.OS !== "ios") throw new Error("Spaces tests require iOS");
  jest.spyOn(Platform, "isPad", "get").mockReturnValue(isPad);
}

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

  const grip = panel.getByTestId("pin-grip-thread-garden");
  const list = panel.getByTestId("spaces-panel-list");
  await fireEvent(grip, "responderGrant", { nativeEvent: { pageY: 240 } });
  expect(list.props.scrollEnabled).toBe(false);
  await fireEvent(grip, "responderMove", { nativeEvent: { pageY: 192 } });
  await fireEvent(grip, "responderTerminate");
  expect(list.props.scrollEnabled).toBe(true);
  expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden")?.pinOrder).toBe(pinned?.pinOrder);

  await fireEvent(grip, "responderGrant", { nativeEvent: { pageY: 240 } });
  await fireEvent(grip, "responderMove", { nativeEvent: { pageY: 192 } });
  await fireEvent(grip, "responderRelease", { nativeEvent: { pageY: 192 } });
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

test("uses the iPad rail placeholder at 600 points", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 600 });
  const router = await renderRouter();
  expect(await screen.findByTestId("ipad-shell")).toBeVisible();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(router.getPathname()).toBe("/");
});

test("uses the iPad tabs at 599 points", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 599 });
  const router = await renderRouter();
  await waitFor(() => expect(router.getPathname()).toBe("/main"));
  expect(screen.queryByTestId("ipad-shell")).toBeNull();
});

test("keeps the iPhone tabs in landscape", async () => {
  mockIPad(false);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 874, height: 402 });
  const router = await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(router.getPathname()).toBe("/main");
  expect(screen.queryByTestId("ipad-shell")).toBeNull();
});

test("uses the shell workspace on the Bot page and returns to the same conversation", async () => {
  const service = new FakeBottoService();
  await service.renameBot("Workspace Pip");
  service.setSpaceAway("thread-garden", true);
  mockDemoService.mockReturnValue(service);
  const router = await renderRouter();

  expect(await screen.findByText("Good morning!")).toBeVisible();
  const original = await service.snapshot();
  expect(original.conversation?.selection).toEqual(expect.any(String));
  await fireEvent.press(screen.getByRole("button", { name: "Open Workspace Pip’s page" }));
  const name = await screen.findByLabelText("Name");
  expect(name).toHaveDisplayValue("Workspace Pip");
  expect(router.getPathname()).toBe("/bot");

  await fireEvent.changeText(name, "Juniper");
  await fireEvent(name, "endEditing", { nativeEvent: { text: "Juniper" } });
  expect((await service.snapshot()).bot?.name).toBe("Juniper");
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("Good morning!")).toBeVisible();
  expect(screen.getByRole("button", { name: "Open Juniper’s page" })).toBeVisible();
  expect(router.getPathname()).toBe("/main");
  expect((await service.snapshot()).conversation?.selection).toBe(original.conversation?.selection);
});
