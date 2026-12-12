import { emptySnapshot } from "@botto/core/contract";
import { decodeConnectionConfiguration, encodeConnectionConfiguration } from "@botto/core/pairing";
import { FakeBottoService } from "@botto/core/fake";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Storage } from "expo-sqlite/kv-store";
import { Alert, AppState, Dimensions } from "react-native";
import { redirectSystemPath } from "../../app/+native-intent";
import { credentialStore, importLegacyData } from "../../modules/botto-continuity";
import { historyDatabase } from "../../tests/historyDatabase";
import { setSpaceDraft } from "../space/drafts";
import { artifactCaptures } from "../space/files/artifactCaptures";
import { spaceCache } from "../space/spaceCache";
import { workspaceDirectory } from "../space/workspaceDirectory";
import { createPairingRuntime } from "./connection";
import { pairingFixture } from "./fixture";
import { testConnection as configuration, mockSavedConnection } from "./testConnection";

jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@shopify/react-native-skia", () => ({ Skia: { Surface: { Make: () => null } } }));
jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-sqlite/kv-store");
const mockHistory = historyDatabase();
afterAll(() => mockHistory.db.close());
jest.mock("expo-sqlite", () => ({ openDatabaseAsync: () => mockHistory.open() }));
jest.mock("./connection", () => ({ ...jest.requireActual("./connection"), createPairingRuntime: jest.fn() }));
jest.mock("../../modules/botto-continuity", () => ({
  credentialStore: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
  importLegacyData: jest.fn(),
}));
jest.mock("../settings/SettingsNativeRows", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ...jest.requireActual("../settings/SettingsNativeRows"),
    ForgetConnectionRow: ({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) => (
      <Pressable accessibilityRole="button" disabled={busy} onPress={onConfirm}><Text>Forget on this device</Text></Pressable>
    ),
  };
});
Object.assign(jest.requireMock("react-native-reanimated"), { isSharedValue: () => false });

const window = Dimensions.get("window");
const appState = AppState.currentState;

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Storage.getAllKeysSync()) Storage.removeItemSync(key);
  jest.spyOn(Dimensions, "get").mockReturnValue({ ...window, width: 390 });
  jest.mocked(credentialStore.load).mockResolvedValue(undefined);
  jest.mocked(importLegacyData).mockResolvedValue({ settings: {}, drafts: [] });
  jest.mocked(createPairingRuntime).mockImplementation(pairingFixture);
});

afterEach(() => {
  AppState.currentState = appState;
  jest.restoreAllMocks();
});

test("Welcome toggles the festival greeting and still offers pairing", async () => {
  await renderRouter();
  const greeting = await screen.findByTestId("botto-greeting");
  expect(greeting).toHaveAccessibilityValue({ text: "Botto" });
  await fireEvent.press(greeting);
  expect(greeting).toHaveAccessibilityValue({ text: "ボット" });
  expect(screen.getAllByTestId("festival-attire", { includeHiddenElements: true })).toHaveLength(3);
  await fireEvent.press(greeting);
  expect(greeting).toHaveAccessibilityValue({ text: "Botto" });
  expect(screen.queryByTestId("festival-attire", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByRole("button", { name: "Pair with your Mac" })).toBeEnabled();
}, 15_000);

test("the Expo native intent opens review before pairing and Cancel returns to Welcome", async () => {
  const runtime = pairingFixture();
  jest.spyOn(runtime, "exchange");
  jest.mocked(createPairingRuntime).mockReturnValue(runtime);
  // renderRouter takes a navigation location and strips its scheme and host.
  // Native Expo Router calls this adapter before setting that location.
  const path = redirectSystemPath({
    path: "t3code://pair?url=http%3A%2F%2F192.168.1.10%3A24680&token=sample",
    initial: true,
  });
  const router = await renderRouter(undefined, { initialUrl: path });
  expect(await screen.findByText("Is this your Mac?")).toBeVisible();
  expect(router.getPathname()).toBe("/pair");
  expect(screen.getByTestId("t3-pair-destination")).toHaveTextContent("http://192.168.1.10:24680");
  expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
  const consent = screen.getByRole("switch", { name: "Allow an HTTP connection" });
  await fireEvent(consent, "valueChange", true);
  expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
  expect(runtime.exchange).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  expect(await screen.findByRole("button", { name: "Explore the demo" })).toBeVisible();
  expect(credentialStore.save).not.toHaveBeenCalled();
});

// D14: a retried link reaches review while the app runs. This covers the route after
// redirectSystemPath; Expo Router's own delivery of a running link is covered by the upgrade Maestro flow.
test("a pairing link received while a paired workspace is open opens review and Cancel keeps the workspace", async () => {
  mockSavedConnection(new FakeBottoService());
  const router = await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  const path = redirectSystemPath({
    path: "t3code://pair?url=https%3A%2F%2Fsecond.example&token=sample",
    initial: false,
  });
  await act(async () => navigation.push(path));
  expect(await screen.findByText("Is this your Mac?")).toBeVisible();
  expect(router.getPathname()).toBe("/pair");
  expect(screen.getByTestId("t3-pair-destination")).toHaveTextContent("https://second.example");
  await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(router.getPathname()).toBe("/main");
  expect(credentialStore.save).not.toHaveBeenCalled();
});

test("mounts the verified service and seed drafts for that project at launch", async () => {
  const service = new FakeBottoService();
  const runtime = mockSavedConnection(service);
  jest.spyOn(runtime, "service");
  jest.mocked(importLegacyData).mockResolvedValue({
    settings: {},
    drafts: [
      { profileID: "other", spaceID: "thread-garden", text: "Other workspace" },
      { profileID: "bot-project", candidateSpaceID: "thread-garden", text: "Unconfirmed" },
      { profileID: "bot-project", spaceID: "thread-garden", text: "Restored draft" },
    ],
  });
  await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(await screen.findByDisplayValue("Restored draft")).toBeVisible();
  expect(runtime.service).toHaveBeenCalledWith(configuration);
  expect(importLegacyData).toHaveBeenCalledWith(configuration.id);
  expect(credentialStore.save).not.toHaveBeenCalled();
});

test("retry after an unreadable setup restores the saved pairing despite failed draft import", async () => {
  mockSavedConnection(new FakeBottoService());
  jest.mocked(credentialStore.load).mockRejectedValueOnce(new Error("locked"));
  jest.mocked(importLegacyData).mockRejectedValue(new Error("corrupt history"));
  await renderRouter();
  const retry = await screen.findByRole("button", { name: "Retry saved setup" });
  expect(screen.getByRole("button", { name: "Forget saved setup" })).toBeVisible();
  await fireEvent.press(retry);
  expect(await screen.findByText("Garden plan")).toBeVisible();
  expect(credentialStore.clear).not.toHaveBeenCalled();
});

test("a reviewed link mounts the new paired service and opens first run", async () => {
  const router = await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Pair with your Mac" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Type it instead" }));
  await fireEvent.changeText(screen.getByLabelText("Pairing link or address"), "https://studio.example/pair#token=sample");
  await fireEvent.press(screen.getByRole("button", { name: "Review address" }));
  expect(screen.getByText("Is this your Mac?")).toBeVisible();
  expect(credentialStore.save).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Connect" }));
  expect(await screen.findByText("Meet your new bot")).toBeVisible();
  expect(router.getPathname()).toBe("/");
  expect(credentialStore.save).toHaveBeenCalledTimes(1);
});


test.each(["older", "unreadable", "missing directory", "failed directory read"])("Forget clears credentials and only identifiable caches (%s)", async (kind) => {
  const known = kind === "older" || kind === "unreadable";
  const forgetCaptures = jest.spyOn(artifactCaptures, "forget").mockResolvedValue(undefined);
  const runtime = pairingFixture();
  jest.spyOn(runtime, "service");
  jest.mocked(createPairingRuntime).mockReturnValue(runtime);
  jest.mocked(credentialStore.load).mockResolvedValue(kind === "older"
    ? encodeConnectionConfiguration({ ...configuration, t3: undefined }) : "corrupt");
  const history = { messages: [], status: "idle", hasEarlierMessages: false } as const;
  workspaceDirectory.setActiveScope("other");
  await spaceCache.save("other", "room", history);
  workspaceDirectory.setActiveScope(configuration.id);
  if (known) workspaceDirectory.save(configuration.id, await new FakeBottoService().snapshot());
  await spaceCache.save(configuration.id, "room", history);
  workspaceDirectory.setActiveScope(undefined);
  const draftKey = JSON.stringify(["space-draft", configuration.id, "thread-garden"]);
  setSpaceDraft(configuration.id, "thread-garden", "Saved with the setup");
  expect(Storage.getItemSync(draftKey)).not.toBeNull();
  jest.mocked(credentialStore.clear).mockImplementationOnce(async () => {
    jest.mocked(credentialStore.load).mockResolvedValue(undefined);
  });
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Forget saved setup" }));
  const confirm = alert.mock.lastCall?.[2]?.find(({ style }) => style === "destructive")?.onPress;
  expect(confirm).toBeDefined();
  if (kind === "failed directory read") {
    jest.spyOn(Storage, "getItemSync").mockImplementationOnce(() => { throw new Error("Database unavailable"); });
  }
  await act(async () => { await confirm?.(); });
  expect(screen.queryByRole("button", { name: "Forget saved setup" })).toBeNull();
  expect(credentialStore.clear).toHaveBeenCalledTimes(1);
  expect(forgetCaptures.mock.calls).toEqual(known ? [[configuration.id]] : []);
  expect(Storage.getItemSync(draftKey) === null).toBe(known);
  expect(await spaceCache.load(configuration.id, "room")).toEqual(known ? undefined : history);
  expect(await spaceCache.load("other", "room")).toEqual(history);
  expect(runtime.service).not.toHaveBeenCalled();
});

test("Explore the demo opens Milo without changing the phone pairing", async () => {
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Explore the demo" }));
  expect(await screen.findByText("Help me get a handle on tomorrow.")).toBeVisible();
  expect(credentialStore.save).not.toHaveBeenCalled();
});


test("Settings presents the saved Mac from the mounted workspace", async () => {
  mockSavedConnection(new FakeBottoService());
  await renderRouter(undefined, { initialUrl: "/settings" });
  expect(await screen.findByText("studio.example")).toBeVisible();
  expect(await screen.findByText("Connected")).toBeVisible();
  expect(screen.getByRole("button", { name: "Connection details" })).toBeVisible();
});

test("an unreachable saved Mac still opens the workspace and offers Connection details", async () => {
  const service = new FakeBottoService();
  service.setConnection({ state: "disconnected" });
  service.failNext("connect", { code: "disconnected", message: "Mac is asleep" });
  mockSavedConnection(service);
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  expect(await screen.findByText("studio.example")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Forget saved setup" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Connection details" }));
  expect(await screen.findByText("Find Botto on your Mac")).toBeVisible();
  expect(credentialStore.clear).not.toHaveBeenCalled();
});

test("a cold launch with an unreachable Mac opens the cached conversation and draft", async () => {
  AppState.currentState = "active";
  const setup = { ...configuration, id: "adb1a9f1-a2f7-4269-ba29-7208877f5b50" };
  mockSavedConnection(new FakeBottoService(), setup);
  const online = await renderRouter();
  expect(await screen.findByText("May I order the seed trays?")).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Keep the garden draft");
  await online.unmount();

  const offline = new FakeBottoService({ connected: false });
  const snapshot = jest.spyOn(offline, "snapshot").mockResolvedValue(emptySnapshot);
  offline.failNext("connect", { code: "disconnected", message: "Mac is asleep" });
  const select = jest.spyOn(offline, "selectSpace");
  const send = jest.spyOn(offline, "send");
  mockSavedConnection(offline, setup);
  await renderRouter();

  expect(await screen.findByText("May I order the seed trays?")).toBeVisible();
  expect(screen.getByLabelText("Message Pip")).toBeVisible();
  expect(screen.getByDisplayValue("Keep the garden draft")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(screen.getByText("Reconnect to send. Your message is kept.")).toBeVisible();
  expect(select).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();

  snapshot.mockRestore();
  await act(async () => {
    await offline.connect();
    await offline.renameSpace("thread-garden", "Reconnected garden");
  });
  expect(await screen.findByText("Reconnected garden")).toBeVisible();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Keep the garden draft");
  expect(send).not.toHaveBeenCalled();
}, 15_000);

test("a late legacy import preserves an explicit edit made in the mounted workspace", async () => {
  mockSavedConnection(new FakeBottoService());
  let finishImport!: (data: Awaited<ReturnType<typeof importLegacyData>>) => void;
  jest.mocked(importLegacyData).mockReturnValueOnce(new Promise((resolve) => { finishImport = resolve; }));
  await renderRouter();
  const draft = await screen.findByLabelText("Message Pip");
  await fireEvent.changeText(draft, "Keep my current edit");
  await act(async () => finishImport({
    settings: {},
    drafts: [{ profileID: "bot-project", spaceID: "thread-garden", text: "Old imported draft" }],
  }));
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Keep my current edit");
});

test("preserves the fresh Space draft when the same project is re-paired", async () => {
  const runtime = mockSavedConnection(new FakeBottoService());
  const original = runtime.service(configuration);
  const replacement = Object.assign(new FakeBottoService(), {
    pairingConfirmation: original.pairingConfirmation,
  });
  jest.spyOn(runtime, "service").mockReturnValueOnce(original).mockReturnValueOnce(replacement);
  jest.mocked(runtime.exchange).mockResolvedValue({
    ...configuration, id: "b25ef171-a870-4b26-a040-6e1b35d9248b",
    t3: { ...configuration.t3!, accessToken: "new-pairing-token" },
  });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByTestId("t3-space-name"), "Kyoto");
  await fireEvent.changeText(screen.getByTestId("t3-fresh-message"), "Find a quiet garden.");
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Settings" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Connection details" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Type it instead" }));
  await fireEvent.changeText(screen.getByLabelText("Pairing link or address"), "https://studio.example/pair#token=sample");
  await fireEvent.press(screen.getByRole("button", { name: "Review address" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Connect" }));

  const saved = jest.mocked(credentialStore.save).mock.lastCall?.[0];
  expect(saved && decodeConnectionConfiguration(saved)?.id).toBe(configuration.id);
  if (!screen.queryByTestId("t3-fresh-message")) {
    await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  }
  expect(await screen.findByTestId("t3-fresh-message")).toHaveDisplayValue("Find a quiet garden.");
  expect(screen.getByTestId("t3-space-name")).toHaveDisplayValue("Kyoto");
});


test("retrying the workspace read keeps the Space opened from the offline directory", async () => {
  const service = new FakeBottoService();
  mockSavedConnection(service);
  workspaceDirectory.setActiveScope(configuration.id);
  workspaceDirectory.save(configuration.id, await service.snapshot());
  jest.spyOn(service, "snapshot").mockRejectedValueOnce(new Error("Unavailable"));
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "Spaces" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Lisbon trip" }));
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  await fireEvent.press(screen.getByTestId("t3-chat-header"));
  await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByLabelText("Name")).toHaveDisplayValue("Pip");
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
});

test.each(["clear", "readback"])("a failed %s keeps the offline transcript and permits new writes", async (step) => {
  mockSavedConnection(new FakeBottoService());
  if (step === "clear") jest.mocked(credentialStore.clear).mockRejectedValueOnce(new Error("Keychain locked"));
  await renderRouter(undefined, { initialUrl: "/settings" });
  const button = await screen.findByRole("button", { name: "Forget on this device" });
  const history = { messages: [], status: "idle", hasEarlierMessages: false } as const;
  await spaceCache.save(configuration.id, "room", history);
  await fireEvent.press(button);
  expect(await screen.findByText(step === "clear" ? "Keychain locked" : /couldn’t confirm that saved setup was removed/)).toBeVisible();
  expect(await spaceCache.load(configuration.id, "room")).toEqual(history);
  await spaceCache.save(configuration.id, "room", { ...history, status: "working" });
  expect((await spaceCache.load(configuration.id, "room"))?.status).toBe("working");
});

test("Forget from Settings retires the paired service and returns to Welcome", async () => {
  const service = new FakeBottoService();
  const disconnect = jest.spyOn(service, "disconnect");
  mockSavedConnection(service);
  jest.mocked(credentialStore.load).mockResolvedValue(encodeConnectionConfiguration({
    ...configuration, t3: { ...configuration.t3!, projectID: undefined },
  }));
  const legacy = Promise.withResolvers<Awaited<ReturnType<typeof importLegacyData>>>();
  jest.mocked(importLegacyData).mockReturnValueOnce(legacy.promise);
  const clearing = Promise.withResolvers<void>();
  jest.mocked(credentialStore.clear).mockImplementationOnce(async () => {
    await clearing.promise;
    jest.mocked(credentialStore.load).mockResolvedValue(undefined);
  });
  await renderRouter(undefined, { initialUrl: "/settings" });
  expect(await screen.findByText("studio.example")).toBeVisible();
  const directory = workspaceDirectory.load(configuration.id);
  expect(directory?.spaces.length).toBeGreaterThan(0);
  const history = { messages: [], status: "working", hasEarlierMessages: false } as const;
  await spaceCache.save(configuration.id, "thread-garden", history);
  expect(await spaceCache.load(configuration.id, "thread-garden")).toEqual(history);
  mockHistory.db.exec("CREATE TRIGGER busy BEFORE DELETE ON space_history BEGIN SELECT RAISE(ABORT, 'busy'); END");
  const forget = () => fireEvent.press(screen.getByRole("button", { name: "Forget on this device" }));
  try {
    await forget();
    expect(await screen.findByText("Couldn’t remove cached messages. Try again.")).toBeVisible();
  } finally {
    mockHistory.db.exec("DROP TRIGGER busy");
  }
  expect(credentialStore.clear).not.toHaveBeenCalled();
  expect(disconnect).not.toHaveBeenCalled();
  expect(await spaceCache.load(configuration.id, "thread-garden")).toEqual(history);
  await forget();
  expect(credentialStore.clear).toHaveBeenCalledTimes(1);
  // The project ID arrives during removal, without changing the mounted pairing.
  await act(async () => legacy.resolve({ settings: {}, drafts: [] }));
  expect(screen.getByText("studio.example")).toBeVisible();
  await act(async () => clearing.resolve());
  expect(await screen.findByRole("button", { name: "Pair with your Mac" })).toBeVisible();
  expect(credentialStore.clear).toHaveBeenCalledTimes(1);
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(mockHistory.db.prepare("SELECT 1 FROM space_history WHERE scope = ?").get(configuration.id)).toBeUndefined();
  workspaceDirectory.save(configuration.id, directory!);
  expect(workspaceDirectory.load(configuration.id)).toBeUndefined();
});
