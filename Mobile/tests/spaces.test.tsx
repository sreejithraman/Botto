import { act, cleanup } from "@testing-library/react-native";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { FakeBottoService } from "@botto/core/fake";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { Alert, Dimensions, Keyboard, Platform, StyleSheet } from "react-native";
import { mockSavedConnection } from "../src/pairing/testConnection";

jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@shopify/react-native-skia", () => ({ Skia: { Surface: { Make: () => null } } }));
jest.mock("../src/pairing/connection", () => ({
  ...jest.requireActual("../src/pairing/connection"), createPairingRuntime: jest.fn(),
}));
jest.mock("../modules/botto-continuity", () => ({
  credentialStore: { load: jest.fn(), save: jest.fn(), clear: jest.fn() }, importLegacyData: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../src/avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-sqlite/kv-store");
jest.mock("@expo/ui/swift-ui", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  const container = ({ children }: { children: React.ReactNode }) => children;
  const button = ({ label, onPress, modifiers }: {
    label: React.ReactNode; onPress?: () => void; modifiers?: { $type: string; label?: string }[];
  }) => (
    <Pressable accessibilityRole="button" onPress={onPress}
      accessibilityLabel={modifiers?.find(({ $type }) => $type === "accessibilityLabel")?.label}>
      {typeof label === "string" ? <Text>{label}</Text> : null}
    </Pressable>
  );
  return {
    ...jest.requireActual("@expo/ui/swift-ui"),
    Host: container,
    RNHostView: container,
    ContextMenu: Object.assign(container, { Trigger: container, Items: () => null }),
    Button: button,
    Menu: ({ label, children, modifiers }: {
      label: React.ReactNode; children: React.ReactNode; modifiers?: { $type: string; label?: string }[];
    }) => {
      const [open, setOpen] = React.useState(false);
      return <>{button({ label, modifiers, onPress: () => setOpen(!open) })}{open && children}</>;
    },
  };
});

// Expo Router's test harness mocks Reanimated with an empty module (see reanimatedStub); fill it in.
Object.assign(jest.requireMock("react-native-reanimated"), require("./reanimatedStub"));
// Worklets' mock defers JS callbacks to a microtask Jest never runs here; call them at once instead.
Object.assign(jest.requireMock("react-native-worklets"), {
  scheduleOnRN: (perform: (...args: unknown[]) => void, ...args: unknown[]) => perform(...args),
});

const window = Dimensions.get("window");
let coldRouteActive = false;

function mockIPad(isPad: boolean) {
  if (Platform.OS !== "ios") throw new Error("Spaces tests require iOS");
  jest.spyOn(Platform, "isPad", "get").mockReturnValue(isPad);
}

beforeEach(() => {
  if (coldRouteActive) throw new Error("The first Spaces route test did not finish cleaning up.");
  jest.spyOn(Dimensions, "get").mockReturnValue({ ...window, width: 390 });
  const warn = console.warn;
  jest.spyOn(console, "warn").mockImplementation((message, ...args) => {
    // The iPhone Spaces flow checks the visible transition through this native host remount.
    if (!String(message).startsWith("NativeTabs remounted and reset all tab state")) warn(message, ...args);
  });
  mockSavedConnection(new FakeBottoService());
});

afterEach(() => jest.restoreAllMocks());

describe("cold route startup", () => {
  let navigation: Promise<void> | undefined;

  // Run before the library's outer cleanup. Jest timing out does not cancel
  // the test promise, and renderRouter registers its unmount after it resolves.
  afterEach(async () => {
    if (!navigation) return;
    await navigation.catch(() => {});
    await cleanup();
    navigation = undefined;
    coldRouteActive = false;
  }, 15_000);

  test("opens the Space that needs you and reaches another Space through the panel", () => {
    coldRouteActive = true;
    navigation = verifyInitialSpaceNavigation();
    return navigation;
  }, 15_000);
});

async function verifyInitialSpaceNavigation() {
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

  await fireEvent.changeText(panel.getByLabelText("Search Spaces and files"), "Lisbon");
  expect(panel.queryByRole("button", { name: "Tax documents" })).toBeNull();
  await fireEvent.press(panel.getByRole("button", { name: "Lisbon trip" }));
  expect(await screen.findByText("Lisbon trip")).toBeVisible();
  expect(screen.getByText("Plan three days in Lisbon.")).toBeVisible();
  expect(router.getPathname()).toBe("/pin-1");
}

test("pinning, dragging and unpinning update the saved pin order", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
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
  expect(service.mutationLog().filter(({ method }) => method === "setSpacePinned")).toEqual([
    { method: "setSpacePinned", args: ["thread-garden", true] },
    { method: "setSpacePinned", args: ["thread-garden", false] },
  ]);
  expect(panel.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
  await fireEvent.press(panel.getByRole("button", { name: "Close Spaces" }));
  await waitFor(() => expect(router.getPathname()).toBe("/main"));
  expect(screen.getByDisplayValue("A note for Garden plan")).toBeVisible();
});

test("keeps the panel highlight on the selected Space while pins move and change", async () => {
  const service = new FakeBottoService();
  await service.setSpacePinned("thread-taxes", true);
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  await fireEvent.press(within(await screen.findByTestId("spaces-panel")).getByRole("button", { name: "Lisbon trip" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  const highlighted = () => panel.getAllByRole("button", { selected: true }).map((row) => row.props.accessibilityLabel);
  expect(highlighted()).toEqual(["Lisbon trip"]);

  // The highlight follows the Space, not the row it was on, as pins reorder and the pin set changes.
  await fireEvent(panel.getByRole("button", { name: "Tax documents" }), "accessibilityAction", { nativeEvent: { actionName: "moveUp" } });
  await waitFor(() => expect(service.mutationLog()).toContainEqual({
    method: "movePinnedSpace", args: ["thread-taxes", { before: "thread-lisbon" }],
  }));
  expect(highlighted()).toEqual(["Lisbon trip"]);
  await fireEvent(panel.getByRole("button", { name: "Garden plan, Needs you" }), "accessibilityAction", { nativeEvent: { actionName: "pin" } });
  await waitFor(async () => expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden")?.isPinned).toBe(true));
  expect(highlighted()).toEqual(["Lisbon trip"]);
  await fireEvent(panel.getByRole("button", { name: "Lisbon trip" }), "accessibilityAction", { nativeEvent: { actionName: "unpin" } });
  await waitFor(async () => expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-lisbon")?.isPinned).toBe(false));
  expect(highlighted()).toEqual(["Lisbon trip"]);
});

test("names the bot on Main and the Space shown under the bot's tab", async () => {
  const router = await renderRouter();
  // Launch opens the Space that needs you; unpinned, it shows under the bot's tab (W19-M2) and names itself.
  await waitFor(() => expect(screen.getByTestId("space-title")).toHaveTextContent("Garden plan"));
  expect(router.getPathname()).toBe("/main");

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(within(await screen.findByTestId("spaces-panel")).getByRole("button", { name: "Pip, Main Space" }));
  await waitFor(() => expect(screen.getByTestId("space-title")).toHaveTextContent("Pip"));
  expect(router.getPathname()).toBe("/main");
});

test("uses the iPad rail at 600 points", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 600 });
  const router = await renderRouter();
  expect(await screen.findByTestId("ipad-shell")).toBeVisible();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(within(screen.getByTestId("ipad-rail")).getByRole("button", { name: "Pip, Main Space" })).toBeVisible();
  expect(router.getPathname()).toBe("/");
});

test("opens a pin from the iPad rail and keeps the pushed sidebar open on pick in landscape", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 1180, height: 820 });
  await renderRouter();
  const rail = within(await screen.findByTestId("ipad-rail"));
  expect(rail.getByRole("button", { name: "Pip, Main Space" })).toBeVisible();
  expect(rail.queryByRole("button", { name: "Garden plan" })).toBeNull();
  await fireEvent.press(rail.getByRole("button", { name: "Lisbon trip" }));
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  expect(screen.getByTestId("spaces-panel", { includeHiddenElements: true })).not.toBeVisible();

  const dismiss = jest.spyOn(Keyboard, "dismiss");
  // The iPhone's and the iPad's Spaces buttons share one ID, so shared flows open Spaces on either.
  expect(screen.getByTestId("open-spaces")).toHaveAccessibleName("Show sidebar");
  await fireEvent.press(screen.getByTestId("open-spaces"));
  const panel = within(screen.getByTestId("spaces-panel"));
  expect(screen.queryByTestId("open-spaces")).toBeNull();
  expect(screen.getByTestId("close-spaces")).toHaveAccessibleName("Hide sidebar");
  expect(screen.getByTestId("spaces-panel")).toBeVisible();
  // Pushed aside, the conversation and its composer stay usable.
  expect(dismiss).not.toHaveBeenCalled();
  expect(screen.getByTestId("ipad-rail", { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByTestId("ipad-scrim")).toBeNull();
  await fireEvent.press(panel.getByRole("button", { name: "Tax documents" }));
  expect(await screen.findByTestId("space-title")).toHaveTextContent("Tax documents");
  expect(screen.getByTestId("spaces-panel")).toBeVisible();

  await fireEvent.press(screen.getByRole("button", { name: "Hide sidebar" }));
  expect(screen.getByTestId("spaces-panel", { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId("ipad-rail")).toBeVisible();
});

test("starts the iPad sidebar over once it has closed", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 1180, height: 820 });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Show sidebar" }));
  const panel = within(screen.getByTestId("spaces-panel"));
  await fireEvent.changeText(panel.getByLabelText("Search Spaces and files"), "Lisbon");
  expect(panel.queryByRole("button", { name: "Tax documents" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Hide sidebar" }));
  await fireEvent.press(screen.getByRole("button", { name: "Show sidebar" }));
  expect(panel.getByLabelText("Search Spaces and files")).toHaveDisplayValue("");
  expect(panel.getByRole("button", { name: "Tax documents" })).toBeVisible();
});

test("titles the iPad sidebar with the bot and counts the Spaces that need you on its Home row", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 1180, height: 820 });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Show sidebar" }));
  const panel = within(screen.getByTestId("spaces-panel"));
  expect(panel.getByRole("header", { name: "Pip" })).toBeVisible();
  const home = panel.getByTestId("sidebar-home");
  expect(home).toHaveAccessibleName("Home, 1 Space needs you");
  expect(home).not.toBeSelected();

  await fireEvent.press(home);
  expect(await screen.findByTestId("t3-fresh-send")).toBeVisible();
  expect(home).toHaveAccessibleName("Home");
  expect(home).toBeSelected();
  expect(within(home).queryByText("1")).toBeNull();
});

test("floats the iPad sidebar over a scrim in portrait and closes it on pick", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 820, height: 1180 });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Show sidebar" }));
  await fireEvent.press(within(screen.getByTestId("spaces-panel")).getByRole("button", { name: "Lisbon trip" }));
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  expect(screen.getByTestId("spaces-panel", { includeHiddenElements: true })).not.toBeVisible();

  const dismiss = jest.spyOn(Keyboard, "dismiss");
  await fireEvent.press(screen.getByRole("button", { name: "Show sidebar" }));
  expect(screen.getByTestId("spaces-panel")).toBeVisible();
  // Floating over the conversation, the sidebar takes over from its composer.
  expect(dismiss).toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId("ipad-scrim"));
  expect(screen.getByTestId("spaces-panel", { includeHiddenElements: true })).not.toBeVisible();
});

test("closes the icon picker before the iPad sidebar when its scrim is tapped", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 820, height: 1180 });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Show sidebar" }));
  const panel = within(screen.getByTestId("spaces-panel"));
  await fireEvent(panel.getByTestId("space-row-thread-lisbon"), "accessibilityAction", { nativeEvent: { actionName: "changeIcon" } });
  const picker = await panel.findByTestId("space-icon-picker");
  expect(picker).toBeVisible();
  // The picker's sheet flexes to fill the sidebar, so whatever wraps it has to fill the sidebar too.
  expect(StyleSheet.flatten(picker.parent?.props.style)).toMatchObject({ flex: 1 });

  await fireEvent.press(screen.getByTestId("ipad-scrim"));
  expect(panel.queryByTestId("space-icon-picker")).toBeNull();
  expect(screen.getByTestId("spaces-panel")).toBeVisible();
  expect(panel.getByRole("button", { name: "Tax documents" })).toBeVisible();

  await fireEvent.press(screen.getByTestId("ipad-scrim"));
  expect(screen.getByTestId("spaces-panel", { includeHiddenElements: true })).not.toBeVisible();
});

test("uses the iPad tabs at 599 points", async () => {
  mockIPad(true);
  jest.mocked(Dimensions.get).mockReturnValue({ ...window, width: 599 });
  const router = await renderRouter();
  await waitFor(() => expect(router.getPathname()).toBe("/main"));
  expect(screen.queryByTestId("ipad-shell")).toBeNull();
});

test("a glyph choice replaces the drawing and the open picker follows another client’s choice", async () => {
  const service = new FakeBottoService();
  await service.redrawSpaceIcon("thread-garden");
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  const picker = within(await screen.findByTestId("space-icon-picker"));
  expect(picker.getByText("Drawn by Pip")).toBeVisible();

  await fireEvent.press(picker.getByRole("button", { name: "Teal" }));
  await fireEvent.press(picker.getByRole("button", { name: "House" }));
  expect(await picker.findByRole("button", { name: "House", selected: true })).toBeVisible();
  expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-garden")?.icon)
    .toMatchObject({ origin: "chosen", color: "#2B7C8C" });

  await act(async () => service.setSpaceIcon("thread-garden", {
    svg: '<svg><circle cx="12" cy="12" r="5"/></svg>', color: "#85558F", origin: "chosen",
  }));
  expect(await picker.findByRole("button", { name: "Plum", selected: true })).toBeVisible();
  expect(picker.getByRole("button", { name: "House", selected: false })).toBeVisible();

  await fireEvent.press(picker.getByRole("button", { name: "Use first letter" }));
  expect(await picker.findByText("Shows its first letter")).toBeVisible();
  expect(service.mutationLog()).toContainEqual({ method: "setSpaceIcon", args: ["thread-garden", null] });
});

test("changes a Space icon from the panel and returns to the same search", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  const main = panel.getByRole("button", { name: "Pip, Main Space" });
  expect(main.props.accessibilityActions).not.toContainEqual(expect.objectContaining({ name: "changeIcon" }));
  await fireEvent.changeText(panel.getByLabelText("Search Spaces and files"), "Lisbon");
  await fireEvent(await panel.findByTestId("space-row-thread-lisbon"), "accessibilityAction", { nativeEvent: { actionName: "changeIcon" } });

  const picker = within(await panel.findByTestId("space-icon-picker"));
  expect(picker.getByText("Lisbon trip")).toBeVisible();
  await fireEvent.press(picker.getByRole("button", { name: "Teal" }));
  expect(service.mutationLog().filter(({ method }) => method === "setSpaceIcon")).toEqual([]);
  await fireEvent.press(picker.getByRole("button", { name: "House" }));
  expect(await picker.findByRole("button", { name: "House", selected: true })).toBeVisible();
  await fireEvent.press(picker.getByRole("button", { name: "Done" }));
  expect(await panel.findByLabelText("Search Spaces and files")).toHaveDisplayValue("Lisbon");
  expect(panel.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
  expect((await service.snapshot()).spaces.find(({ id }) => id === "thread-lisbon")?.icon)
    .toMatchObject({ origin: "chosen", color: "#2B7C8C" });
});

test("keeps an icon save and its failure when the picker is dismissed", async () => {
  const service = new FakeBottoService();
  const saveIcon = service.setSpaceIcon.bind(service);
  const release = Promise.withResolvers<void>();
  service.failNext("setSpaceIcon", { code: "unavailable", message: "Check the connection to your Mac." });
  const save = jest.spyOn(service, "setSpaceIcon").mockImplementationOnce(async (id, icon) => {
    await release.promise;
    return saveIcon(id, icon);
  });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  let picker = within(await screen.findByTestId("space-icon-picker"));
  await fireEvent.press(picker.getByRole("button", { name: "House" }));
  const pendingChoice = picker.getByRole("button", { name: "House" });
  expect(pendingChoice).toBeDisabled();
  await fireEvent.press(pendingChoice);
  expect(save).toHaveBeenCalledTimes(1);

  await fireEvent.press(picker.getByRole("button", { name: "Done" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  picker = within(await screen.findByTestId("space-icon-picker"));
  expect(picker.getByRole("button", { name: "House" })).toBeDisabled();
  await fireEvent.press(picker.getByRole("button", { name: "Done" }));

  await act(async () => release.resolve());
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  await fireEvent(panel.getByTestId("space-row-thread-garden"), "accessibilityAction", { nativeEvent: { actionName: "changeIcon" } });
  picker = within(await panel.findByTestId("space-icon-picker"));
  expect(await picker.findByRole("alert")).toHaveTextContent("Check the connection to your Mac.");
  expect(picker.getByText("Shows its first letter")).toBeVisible();
  await fireEvent.press(picker.getByRole("button", { name: "House" }));
  expect(await picker.findByRole("button", { name: "House", selected: true })).toBeVisible();
  expect(picker.queryByRole("alert")).toBeNull();
  expect(save).toHaveBeenCalledTimes(2);
});

test("redraws with the staged colour and keeps the drawing busy across dismissal", async () => {
  const drawing = Promise.withResolvers<string>();
  const draw = jest.fn(() => drawing.promise);
  const service = new FakeBottoService({ drawSpaceIcon: draw });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  let picker = within(await screen.findByTestId("space-icon-picker"));
  await fireEvent.press(picker.getByRole("button", { name: "Plum" }));
  await fireEvent.press(picker.getByRole("button", { name: "Redraw" }));
  expect(await picker.findByText("Pip is drawing a new icon…")).toBeVisible();
  expect(picker.getByText("G", { includeHiddenElements: true })).toBeOnTheScreen();

  await fireEvent.press(picker.getByRole("button", { name: "Done" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  picker = within(await screen.findByTestId("space-icon-picker"));
  expect(picker.getByRole("button", { name: "Redraw" })).toBeDisabled();
  expect(picker.getByRole("button", { name: "Use first letter" })).toBeDisabled();
  expect(draw).toHaveBeenCalledTimes(1);

  await act(async () => drawing.resolve('<svg><circle cx="12" cy="12" r="5"/></svg>'));
  expect(await picker.findByText("Drawn by Pip")).toBeVisible();
  expect(picker.getByRole("button", { name: "Plum", selected: true })).toBeVisible();
  expect(service.mutationLog()).toContainEqual({ method: "redrawSpaceIcon", args: ["thread-garden", undefined, "#85558F"] });
});

test("keeps the letter and description when a drawing fails after Done", async () => {
  const rejected = Promise.withResolvers<string>();
  const draw = jest.fn()
    .mockReturnValueOnce(rejected.promise)
    .mockResolvedValue('<svg><circle cx="12" cy="12" r="5"/></svg>');
  const service = new FakeBottoService({ drawSpaceIcon: draw });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  let picker = within(await screen.findByTestId("space-icon-picker"));
  await fireEvent.press(picker.getByRole("button", { name: "Plum" }));
  await fireEvent.press(picker.getByRole("button", { name: "Describe it…" }));
  await fireEvent.changeText(picker.getByLabelText("Describe the icon"), "  A watering can  ");
  await fireEvent.press(picker.getByRole("button", { name: "Draw" }));
  await fireEvent.press(picker.getByRole("button", { name: "Done" }));
  await act(async () => rejected.resolve("<svg/>"));

  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
  picker = within(await screen.findByTestId("space-icon-picker"));
  expect(await picker.findByRole("alert")).toHaveTextContent("The drawing could not be used as a Space icon.");
  expect(picker.getByText("Shows its first letter")).toBeVisible();
  expect(picker.getByText("G", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(picker.getByLabelText("Describe the icon")).toHaveDisplayValue("A watering can");
  expect(picker.getByRole("button", { name: "Plum", selected: true })).toBeVisible();
  expect(draw).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(picker.getByLabelText("Describe the icon"), "A seed tray");
  await fireEvent.press(picker.getByRole("button", { name: "Teal" }));
  await fireEvent.press(picker.getByRole("button", { name: "Try again" }));
  expect(await picker.findByText("Drawn by Pip")).toBeVisible();
  expect(picker.getByRole("button", { name: "Teal", selected: true })).toBeVisible();
  expect(picker.queryByLabelText("Describe the icon")).toBeNull();
  expect(draw.mock.calls).toEqual([["Garden plan", "A watering can"], ["Garden plan", "A seed tray"]]);
  expect(service.mutationLog().filter(({ method }) => method === "redrawSpaceIcon")).toEqual([
    { method: "redrawSpaceIcon", args: ["thread-garden", "A watering can", "#85558F"] },
    { method: "redrawSpaceIcon", args: ["thread-garden", "A seed tray", "#2B7C8C"] },
  ]);
});

test.each([
  { situation: "with the picker open", dismissed: false },
  { situation: "after Done", dismissed: true },
])("an uncertain drawing offers no retry $situation", async ({ dismissed }) => {
  const service = new FakeBottoService();
  const redraw = service.redrawSpaceIcon.bind(service);
  const release = Promise.withResolvers<void>();
  service.failNext("redrawSpaceIcon", { code: "uncertain", message: "The connection closed." });
  jest.spyOn(service, "redrawSpaceIcon").mockImplementationOnce(async (...args) => {
    await release.promise;
    return redraw(...args);
  });
  mockSavedConnection(service);
  await renderRouter();
  const openPicker = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden plan" }));
    return within(await screen.findByTestId("space-icon-picker"));
  };
  let picker = await openPicker();
  await fireEvent.press(picker.getByRole("button", { name: "Redraw" }));
  if (dismissed) await fireEvent.press(picker.getByRole("button", { name: "Done" }));
  await act(async () => release.resolve());
  if (dismissed) picker = await openPicker();

  expect(await picker.findByRole("alert")).toHaveTextContent("The drawing may still arrive. Check the icon before redrawing.");
  expect(picker.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(picker.getByText("Shows its first letter")).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "redrawSpaceIcon")).toHaveLength(1);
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
  mockSavedConnection(service);
  const router = await renderRouter();

  expect(await screen.findByText("Good morning!")).toBeVisible();
  const original = await service.snapshot();
  expect(original.conversation?.selection).toEqual(expect.any(String));
  const header = screen.getByTestId("t3-chat-header");
  expect(header.props.accessibilityHint).toBe("Open Workspace Pip’s page.");
  await fireEvent.press(header);
  const name = await screen.findByLabelText("Name");
  expect(name).toHaveDisplayValue("Workspace Pip");
  expect(router.getPathname()).toBe("/bot");

  await fireEvent.changeText(name, "Juniper");
  await fireEvent(name, "endEditing", { nativeEvent: { text: "Juniper" } });
  expect((await service.snapshot()).bot?.name).toBe("Juniper");
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("Good morning!")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("t3-chat-header").props.accessibilityHint).toBe("Open Juniper’s page."));
  expect(router.getPathname()).toBe("/main");
  expect((await service.snapshot()).conversation?.selection).toBe(original.conversation?.selection);
});

test("creates a named Space and sends its first message with the chosen model", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  await renderRouter();
  await screen.findByText("Garden plan", {}, { timeout: 8000 });
  await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  expect(await screen.findByText("While you were away")).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Name this space (optional)"), "  Kyoto trip  ");
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "  Plan three days.  ");
  await fireEvent.press(await screen.findByRole("button", { name: "Claude Opus" }));
  await fireEvent.press(await screen.findByText("GPT Codex"));
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));

  expect(await screen.findByText("Kyoto trip")).toBeVisible();
  expect(await screen.findByText("Plan three days.")).toBeVisible();
  const created = (await service.snapshot()).spaces.find(({ title }) => title === "Kyoto trip");
  expect(created?.model).toEqual({ providerInstanceId: "codex", model: "gpt-codex" });
  expect(service.mutationLog()).toEqual(expect.arrayContaining([
    { method: "createSpace", args: [{ title: "Kyoto trip" }] },
    { method: "setSpaceModel", args: [created?.id, expect.objectContaining({ modelId: "gpt-codex" })] },
    { method: "send", args: [{ spaceId: created?.id, selection: expect.any(String), text: "Plan three days.", attachments: [] }] },
  ]));
});

test("shows the automatic drawing for a new named Space without asking for Redraw", async () => {
  const drawing = Promise.withResolvers<string>();
  const draw = jest.fn(() => drawing.promise);
  const service = new FakeBottoService({ drawSpaceIcon: draw });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Name this space (optional)"), "Kitchen garden");
  await fireEvent.press(screen.getByRole("button", { name: "Create space" }));

  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Kitchen garden" }));
  const picker = within(await screen.findByTestId("space-icon-picker"));
  expect(await picker.findByText("Pip is drawing an icon…")).toBeVisible();
  expect(picker.getByText("K", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(draw).toHaveBeenCalledTimes(1);
  expect(service.mutationLog().filter(({ method }) => method === "redrawSpaceIcon")).toEqual([]);

  await act(async () => drawing.resolve('<svg><circle cx="12" cy="12" r="5"/></svg>'));
  expect(await picker.findByText("Drawn by Pip")).toBeVisible();
  expect(picker.queryByText("K", { includeHiddenElements: true })).toBeNull();
});

test("keeps the first letter if the first message's automatic drawing fails", async () => {
  const draw = jest.fn().mockResolvedValue("<svg/>");
  const service = new FakeBottoService({ drawSpaceIcon: draw });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Garden tools");
  expect(draw).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));

  await fireEvent.press(await screen.findByRole("button", { name: "Change icon for Garden tools" }));
  const picker = within(await screen.findByTestId("space-icon-picker"));
  expect(await picker.findByText("Shows its first letter")).toBeVisible();
  expect(picker.getByText("G", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(picker.getByRole("button", { name: "Redraw" })).toBeEnabled();
  expect(draw).toHaveBeenCalledTimes(1);
});

test("renames a Space through the row action and keeps the same Space", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  const prompt = jest.spyOn(Alert, "prompt").mockImplementation((_title, _message, buttons) => {
    if (Array.isArray(buttons)) buttons.find(({ text }) => text === "Rename")?.onPress?.("  Annual taxes  ");
  });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  await fireEvent(panel.getByTestId("space-row-thread-taxes"), "accessibilityAction", { nativeEvent: { actionName: "rename" } });

  expect(prompt).toHaveBeenCalled();
  expect(await panel.findByRole("button", { name: "Annual taxes" })).toBeVisible();
  expect(service.mutationLog()).toContainEqual({ method: "renameSpace", args: ["thread-taxes", "Annual taxes"] });
});

test("archives a Space and restores it through Archived N", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  expect(panel.getByRole("button", { name: "Archived 1" })).toBeVisible();
  await fireEvent(panel.getByTestId("space-row-thread-garden"), "accessibilityAction", { nativeEvent: { actionName: "archive" } });
  expect(panel.queryByTestId("space-row-thread-garden")).toBeNull();
  await fireEvent.press(panel.getByRole("button", { name: "Archived 2" }));
  expect(panel.getByRole("button", { name: "Hide archived 2", expanded: true })).toBeVisible();
  const archived = panel.getByTestId("space-row-thread-garden");
  expect(archived.props.accessibilityActions).not.toContainEqual(expect.objectContaining({ name: "changeIcon" }));
  await fireEvent.press(archived);
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(await screen.findByTestId("transcript-text-garden-1")).toBeVisible();
  expect(screen.queryByLabelText("Message Pip")).toBeNull();
  expect(screen.queryByRole("button", { name: "Change icon for Garden plan" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  const reopened = within(await screen.findByTestId("spaces-panel"));
  await fireEvent.press(reopened.getByRole("button", { name: "Archived 2" }));
  await fireEvent(reopened.getByTestId("space-row-thread-garden"), "accessibilityAction", { nativeEvent: { actionName: "unarchive" } });
  expect(await reopened.findByRole("button", { name: "Hide archived 1" })).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "setSpaceArchived")).toEqual([
    { method: "setSpaceArchived", args: ["thread-garden", true] },
    { method: "setSpaceArchived", args: ["thread-garden", false] },
  ]);
});

test("marks unread activity read without opening the Space", async () => {
  const service = new FakeBottoService();
  service.receiveReply("thread-taxes", "Your tax return is ready.");
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  const unread = panel.getByRole("button", { name: "Tax documents, Unread" });
  await fireEvent(unread, "accessibilityAction", { nativeEvent: { actionName: "read" } });

  expect(await panel.findByRole("button", { name: "Tax documents" })).toBeVisible();
  expect(service.mutationLog()).toContainEqual({ method: "markSpaceRead", args: ["thread-taxes"] });
  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-taxes"] });
});

test("finds Spaces and output files together and opens the matched output", async () => {
  const service = new FakeBottoService();
  const download = jest.spyOn(service, "downloadOutput");
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  const query = panel.getByLabelText("Search Spaces and files");
  await fireEvent.changeText(query, "xyzzy");
  expect(await panel.findByText("Nothing matches “xyzzy”.")).toBeVisible();
  await fireEvent.changeText(query, "lísbon");
  expect(panel.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
  await fireEvent.press(await panel.findByRole("button", { name: "File lisbon-plan.md" }));
  expect(await panel.findByText(/Day 2: Alfama/u)).toBeVisible();
  expect(download).toHaveBeenCalledWith("outputs/lisbon-plan.md");
  await fireEvent.press(panel.getByRole("button", { name: "Back to Search" }));
  expect(panel.getByLabelText("Search Spaces and files")).toHaveDisplayValue("lísbon");
});

test("keeps the created Space and draft after an interrupted first send, even after navigating away", async () => {
  const service = new FakeBottoService();
  service.loseNextAck("send");
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Name this space (optional)"), "Kyoto trip");
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByText("The Space was created. Open it to continue.")).toBeVisible();

  await fireEvent.press(screen.getByTestId("t3-away-thread-garden"));
  await waitFor(() => expect(service.mutationLog().filter(({ method }) => method === "selectSpace").at(-1))
    .toEqual({ method: "selectSpace", args: ["thread-garden"] }));
  expect((await service.snapshot()).selectedSpaceId).toBe("thread-garden");
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  expect(await screen.findByRole("button", { name: "Open Space" })).toBeVisible();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Open Space" }));
  expect(await screen.findByText("Kyoto trip")).toBeVisible();
  expect(await screen.findByText("Plan three days.")).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "createSpace")).toHaveLength(1);
  expect(service.mutationLog().filter(({ method }) => method === "send")).toHaveLength(1);
});

test("uploads an attachment to the new Space before the first send", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  jest.spyOn(require("expo-document-picker"), "getDocumentAsync").mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///tmp/notes.txt", name: "notes.txt", mimeType: "text/plain", size: 3, lastModified: 0 }],
  } satisfies Awaited<ReturnType<typeof getDocumentAsync>>);
  jest.spyOn(File.prototype, "bytes").mockResolvedValue(new Uint8Array([65, 66, 67]));
  jest.spyOn(File.prototype, "size", "get").mockReturnValue(3);
  const deleted = jest.spyOn(File.prototype, "delete").mockClear().mockImplementation(() => {});
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Add attachment" }));
  await fireEvent.press(screen.getByRole("button", { name: "Choose a file" }));
  expect(await screen.findByRole("button", { name: "Remove notes.txt" })).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));

  await waitFor(() => expect(service.mutationLog().filter(({ method }) =>
    method === "createSpace" || method === "uploadAttachment" || method === "send",
  )).toEqual([
    { method: "createSpace", args: [undefined] },
    { method: "uploadAttachment", args: [expect.objectContaining({ name: "notes.txt", data: new Uint8Array([65, 66, 67]) })] },
    { method: "send", args: [expect.objectContaining({
      text: "", attachments: [expect.objectContaining({ name: "notes.txt" })],
    })] },
  ]));
  const snapshot = await service.snapshot();
  expect(snapshot.conversation?.messages[0]?.attachments[0]?.name).toBe("notes.txt");
  // The draft held the bytes, so the picker's copy went when the file was added.
  expect(deleted).toHaveBeenCalledTimes(1);
});

function mockPaste(...sizes: number[]) {
  const native = require("../modules/botto-attachments/BottoAttachments").default;
  const names = sizes.map((_, index) => index ? `clip-${index}.txt` : "clip.txt");
  jest.spyOn(native, "capturePaste").mockResolvedValue({
    files: names.map((name, index) => ({ id: `clip-${index}`, name, mimeType: "text/plain" })), text: " from the clipboard",
  });
  jest.spyOn(native, "copyPastedFile").mockImplementation(async (id) => {
    const index = Number(String(id).slice("clip-".length));
    return { uri: `file:///tmp/${names[index]}`, name: names[index], mimeType: "text/plain" };
  });
  const bytes = [...sizes];
  jest.spyOn(File.prototype, "size", "get").mockImplementation(() => bytes.shift() ?? 0);
  jest.spyOn(File.prototype, "bytes").mockResolvedValue(new Uint8Array([65, 66, 67]));
  return {
    released: jest.spyOn(native, "discardPastedFile").mockClear(),
    deleted: jest.spyOn(File.prototype, "delete").mockClear().mockImplementation(() => {}),
  };
}

async function pasteIntoNewSpace() {
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByTestId("t3-fresh-message"), "Notes");
  const page = within(screen.getByTestId("t3-fresh-page"));
  await fireEvent(page.getByTestId("composer-paste-attachment"), "paste", { nativeEvent: { offer: "offer" } });
  return page;
}

test("pastes files and text into the new Space's composer and sends them", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  const { released, deleted } = mockPaste(3);
  const page = await pasteIntoNewSpace();
  expect(await page.findByRole("button", { name: "Remove clip.txt" })).toBeVisible();
  expect(page.getByTestId("t3-fresh-message")).toHaveDisplayValue("Notes from the clipboard");
  // The draft holds the bytes: the pasteboard item is released and its scratch copy is gone.
  expect(released).toHaveBeenCalledWith("clip-0");
  expect(deleted).toHaveBeenCalledTimes(1);
  await fireEvent.press(page.getByRole("button", { name: "Send message" }));

  await waitFor(() => expect(service.mutationLog().filter(({ method }) =>
    method === "uploadAttachment" || method === "send",
  )).toEqual([
    { method: "uploadAttachment", args: [expect.objectContaining({ name: "clip.txt", data: new Uint8Array([65, 66, 67]) })] },
    { method: "send", args: [expect.objectContaining({
      text: "Notes from the clipboard", attachments: [expect.objectContaining({ name: "clip.txt" })],
    })] },
  ]));
});

test("a paste with a file the engine won't take keeps its text but no files or copies", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  const { released, deleted } = mockPaste(3, 0);
  const page = await pasteIntoNewSpace();
  expect(await page.findByText("clip-1.txt can't be attached.")).toBeVisible();
  expect(page.queryByRole("button", { name: /^Remove / })).toBeNull();
  expect(page.getByTestId("t3-fresh-message")).toHaveDisplayValue("Notes from the clipboard");
  expect(released.mock.calls).toEqual([["clip-0"], ["clip-1"]]);
  expect(deleted).toHaveBeenCalledTimes(2);
});

test("finishes creating and sending when the Spaces panel opens over the fresh page", async () => {
  const service = new FakeBottoService();
  const create = service.createSpace.bind(service);
  const gate = Promise.withResolvers<void>();
  jest.spyOn(service, "createSpace").mockImplementation(async (options) => {
    await gate.promise;
    return create(options);
  });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Plan three days.");
  await fireEvent.press(await screen.findByRole("button", { name: "Claude Opus" }));
  await fireEvent.press(await screen.findByText("GPT Codex"));
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  expect(await screen.findByTestId("spaces-panel")).toBeVisible();
  await act(async () => gate.resolve());

  expect(service.mutationLog().filter(({ method }) =>
    method === "createSpace" || method === "setSpaceModel" || method === "send",
  ).map(({ method }) => method)).toEqual(["createSpace", "setSpaceModel", "send"]);
  expect(screen.getByTestId("spaces-panel")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Close Spaces" }));
  expect(await within(screen.getByTestId("chat-transcript")).findByText("Plan three days.")).toBeVisible();
});

test.each(["header", "panel"])("keeps the current start on a repeat New space tap from the %s", async (entry) => {
  const service = new FakeBottoService();
  const create = service.createSpace.bind(service);
  const gate = Promise.withResolvers<void>();
  const creating = jest.spyOn(service, "createSpace").mockImplementation(async (options) => {
    await gate.promise;
    return create(options);
  });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(creating).toHaveBeenCalledTimes(1);

  if (entry === "panel") {
    await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
    const panel = within(await screen.findByTestId("spaces-panel"));
    await fireEvent.press(panel.getByRole("button", { name: "New space" }));
    expect(screen.queryByTestId("spaces-panel")).toBeNull();
  } else {
    await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  }
  expect(screen.getByTestId("t3-fresh-message")).toHaveDisplayValue("Plan three days.");

  await act(async () => gate.resolve());
  const transcript = within(await screen.findByTestId("chat-transcript"));
  expect(await transcript.findByText("Plan three days.")).toBeVisible();
  expect(creating).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  expect(await screen.findByTestId("t3-fresh-message")).toHaveDisplayValue("");
});

test("can return to New space after leaving during a pending start", async () => {
  const service = new FakeBottoService();
  const create = service.createSpace.bind(service);
  const gate = Promise.withResolvers<void>();
  jest.spyOn(service, "createSpace").mockImplementation(async (options) => {
    await gate.promise;
    return create(options);
  });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByTestId("t3-fresh-message"), "Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(service.createSpace).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByTestId("t3-away-thread-garden"));
  expect(await screen.findByTestId("space-title")).toHaveTextContent("Garden plan");
  await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  expect(await screen.findByTestId("t3-fresh-message")).toHaveDisplayValue("Plan three days.");
  await act(async () => gate.resolve());

  expect(await screen.findByRole("button", { name: "Open Space" })).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "send")).toEqual([]);
});

test("opens Settings from Spaces and resets only the demo’s fresh draft", async () => {
  const router = await renderRouter();
  async function openSettings() {
    await fireEvent.press(await screen.findByTestId("open-spaces"));
    const panel = within(await screen.findByTestId("spaces-panel"));
    await fireEvent.press(panel.getByRole("button", { name: "Settings" }));
    expect(await screen.findByRole("header", { name: "Settings" })).toBeVisible();
    expect(router.getPathname()).toBe("/settings");
    expect(screen.queryByTestId("spaces-panel")).toBeNull();
  }

  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Keep my original draft");
  await openSettings();
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Milo"), "Discard this demo draft");

  await openSettings();
  await fireEvent.press(screen.getByRole("button", { name: "Leave demo" }));
  expect(await screen.findByLabelText("Message Pip")).toHaveDisplayValue("Keep my original draft");
  await openSettings();
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  expect(await screen.findByLabelText("Message Milo")).toHaveDisplayValue("");
});

test("a standalone Space uses the same workspace and opens its Botto page", async () => {
  const service = new FakeBottoService();
  await service.renameBot("Workspace Pip");
  const selectSpace = jest.spyOn(service, "selectSpace");
  mockSavedConnection(service);
  const router = await renderRouter(undefined, { initialUrl: "/space/thread-lisbon" });

  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  const header = screen.getByTestId("t3-chat-header");
  expect(header.props.accessibilityHint).toBe("Open Workspace Pip’s page.");
  const original = (await service.snapshot()).conversation;
  expect(original?.spaceId).toBe("thread-lisbon");
  expect(original?.selection).toEqual(expect.any(String));
  await fireEvent.press(header);
  expect(await screen.findByRole("header", { name: "Botto’s page" })).toBeVisible();
  expect(screen.getByLabelText("Name")).toHaveDisplayValue("Workspace Pip");
  expect(router.getPathname()).toBe("/bot");

  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  expect(router.getPathname()).toBe("/space/thread-lisbon");
  expect((await service.snapshot()).conversation?.selection).toBe(original?.selection);
  expect(selectSpace.mock.calls).toEqual([["thread-lisbon"]]);
});

test("opens an archived Space from search with a transcript and no draft", async () => {
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  await fireEvent.changeText(panel.getByLabelText("Search Spaces and files"), "Old ideas");
  await fireEvent.press(await panel.findByTestId("space-row-thread-old"));
  expect(await screen.findByTestId("transcript-text-old-1")).toBeVisible();
  expect(screen.queryByLabelText("Message Pip")).toBeNull();
});
