import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { FakeBottoService } from "@botto/core/fake";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import BottoPush, { type PushPairing } from "../../modules/botto-push";
import { mockSavedConnection } from "../pairing/testConnection";
import type { ConnectionConfiguration } from "@botto/core/pairing";

jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@shopify/react-native-skia", () => ({ Skia: { Surface: { Make: () => null } } }));
jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-sqlite/kv-store");
jest.mock("../pairing/connection", () => ({
  ...jest.requireActual("../pairing/connection"), createPairingRuntime: jest.fn(),
}));
jest.mock("../../modules/botto-continuity", () => ({
  credentialStore: { load: jest.fn(), save: jest.fn(), clear: jest.fn() }, importLegacyData: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../modules/botto-push");

Object.assign(jest.requireMock("react-native-reanimated"), { isSharedValue: () => false });

const scope = { environmentID: "studio-id", projectID: "bot-project" };
const firstDevice = "a".repeat(32);
const nextDevice = "b".repeat(32);
const installationID = "f".repeat(64);
const rawToken = "01ab".repeat(16);
const configuration: ConnectionConfiguration = {
  id: "9e1d7647-8d3f-4038-adf0-5720bf4f99fb",
  serverURL: "https://example.test",
  username: "", password: "", connectionHeaders: {},
  installID: scope.environmentID,
  t3: { ...scope, accessToken: "test-credential", workspaceRoot: "/work" },
};

let saved: PushPairing[];
let service: FakeBottoService;

beforeEach(() => {
  jest.clearAllMocks();
  AppState.currentState = "active";
  saved = [];
  service = new FakeBottoService();
  const snapshot = service.snapshot.bind(service);
  jest.spyOn(service, "snapshot").mockImplementation(async () => {
    const current = await snapshot();
    return { ...current, bot: { ...current.bot!, id: scope.projectID } };
  });
  mockSavedConnection(service, configuration);
  jest.mocked(BottoPush.loadPairings).mockImplementation(() => saved);
  jest.mocked(BottoPush.savePairings).mockImplementation((pairings) => { saved = JSON.parse(JSON.stringify(pairings)); });
  jest.mocked(BottoPush.parseInvitation).mockImplementation((code) => ({
    host: "192.0.2.5", port: 24680, scope,
    deviceID: code === "first code" ? firstDevice : nextDevice,
    expiresAt: 2000000000, secret: "test-secret",
  }));
  jest.mocked(BottoPush.registrationTarget).mockImplementation((token) => ({ token, bundleID: "com.sree.botto", environment: "sandbox" }));
  jest.mocked(BottoPush.sendRegistration).mockImplementation(async ({ target }) => ({
    installationID, status: target ? "registered" : "removed",
  }));
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true } as Notifications.NotificationPermissionsStatus);
  jest.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({ type: "ios", data: rawToken });
});

afterEach(() => jest.restoreAllMocks());

async function enterCode(code: string) {
  await fireEvent(screen.getByTestId("t3-push-toggle"), "valueChange", true);
  await fireEvent.changeText(screen.getByLabelText("Notification code from your Mac"), code);
  await fireEvent.press(screen.getByRole("button", { name: "Enable Notifications" }));
}

test("the Notifications route turns on, off, and back on with a new code", async () => {
  await renderRouter(undefined, { initialUrl: "/notifications" });
  await waitFor(() => expect(screen.getByTestId("t3-push-toggle")).toBeEnabled());
  await enterCode("first code");
  await waitFor(() => expect(screen.getByTestId("t3-push-toggle")).toBeChecked());
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.getDevicePushTokenAsync).toHaveBeenCalledTimes(1);
  expect(saved[0]?.registration).toMatchObject({ generation: 1, target: { token: rawToken } });

  await fireEvent(screen.getByTestId("t3-push-toggle"), "valueChange", false);
  await waitFor(() => expect(screen.getByTestId("t3-push-toggle")).not.toBeChecked());
  expect(saved).toEqual([]);

  await enterCode("fresh code");
  await waitFor(() => expect(screen.getByTestId("t3-push-toggle")).toBeChecked());
  expect(saved[0]?.invitation.deviceID).toBe(nextDevice);
  expect(jest.mocked(BottoPush.sendRegistration).mock.calls.map(([registration]) => registration.generation)).toEqual([1, 2, 1]);
});

test("denied permission keeps notifications off and never fetches or sends a token", async () => {
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValueOnce({ granted: false } as Notifications.NotificationPermissionsStatus);
  await renderRouter(undefined, { initialUrl: "/notifications" });
  await waitFor(() => expect(screen.getByTestId("t3-push-toggle")).toBeEnabled());
  await enterCode("first code");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Allow notifications/);
  expect(screen.getByTestId("t3-push-toggle")).not.toBeChecked();
  expect(Notifications.getDevicePushTokenAsync).not.toHaveBeenCalled();
  expect(BottoPush.sendRegistration).not.toHaveBeenCalled();
});

function response(id: string, spaceId: string, valid = true): Notifications.NotificationResponse {
  return {
    actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
    notification: {
      date: 0,
      request: {
        identifier: id,
        trigger: { type: "push", payload: { botto: { spaceId, valid }, aps: {} } },
        content: {
          title: null, subtitle: null, body: null, sound: null,
          categoryIdentifier: null, threadIdentifier: null, data: { bodyOnly: true },
        },
      },
    },
  };
}

function mockAuthenticatedAlerts() {
  jest.mocked(BottoPush.decryptNotification).mockImplementation((payload, requestedScope) => {
    const envelope = payload.botto as { spaceId: string; valid: boolean } | undefined;
    if (!envelope?.valid || requestedScope.environmentID !== scope.environmentID) return null;
    return {
      installationID, deviceID: firstDevice,
      destination: { profile_id: scope.projectID, root_id: envelope.spaceId, stored_id: envelope.spaceId },
    };
  });
}

test("the foreground handler authenticates the trigger payload and suppresses only the visible Space", async () => {
  mockAuthenticatedAlerts();
  await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  const handler = jest.mocked(Notifications.setNotificationHandler).mock.lastCall?.[0]!;
  const visible = response("visible", "thread-garden").notification;
  expect(await handler.handleNotification(visible)).toEqual({
    shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
  });
  expect(BottoPush.decryptNotification).toHaveBeenLastCalledWith(
    { botto: { spaceId: "thread-garden", valid: true }, aps: {} }, scope, false,
  );
  expect(await handler.handleNotification(response("different", "thread-lisbon").notification))
    .toMatchObject({ shouldShowBanner: true, shouldPlaySound: true });
  expect(await handler.handleNotification(response("tampered", "thread-garden", false).notification))
    .toMatchObject({ shouldShowBanner: false });
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  expect(await handler.handleNotification(visible)).toMatchObject({ shouldShowBanner: true });
});

test.each(["cold", "warm"])("%s Expo response authenticates the trigger payload before opening a Space", async (launch) => {
  mockAuthenticatedAlerts();
  const tap = response("tap", "thread-lisbon");
  if (launch === "cold") jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(tap);
  await renderRouter();
  if (launch === "warm") {
    expect(await screen.findByText("Garden plan")).toBeVisible();
    const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
    await act(async () => receive({ ...response("action", "thread-lisbon"), actionIdentifier: "approve" }));
    await act(async () => receive(response("tampered", "thread-lisbon", false)));
    expect(screen.getByText("Garden plan")).toBeVisible();
    await act(async () => receive(tap));
  }
  expect(await screen.findByText("Lisbon trip")).toBeVisible();
  expect(BottoPush.decryptNotification).toHaveBeenCalledWith(
    { botto: { spaceId: "thread-lisbon", valid: true }, aps: {} }, scope, true,
  );
  expect(await screen.findByText("Plan three days in Lisbon.")).toBeVisible();
  const actions = service.mutationLog();
  expect(actions.filter(({ method, args }) => method === "selectSpace" && args[0] === "thread-lisbon")).toHaveLength(1);
  expect(actions[0]?.method).toBe("connect");
  expect(actions.slice(1).every(({ method }) => method === "selectSpace")).toBe(true);
});

test("a notification that opens during a fresh start keeps its Space selected", async () => {
  mockAuthenticatedAlerts();
  const create = service.createSpace.bind(service);
  const select = service.selectSpace.bind(service);
  const creating = Promise.withResolvers<void>();
  const opening = Promise.withResolvers<void>();
  jest.spyOn(service, "createSpace").mockImplementation(async (options) => {
    await creating.promise;
    return create(options);
  });
  const open = jest.spyOn(service, "selectSpace").mockImplementation(async (id) => {
    if (id === "thread-lisbon") await opening.promise;
    return select(id);
  });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Name this space (optional)"), "Kyoto trip");
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(service.createSpace).toHaveBeenCalledTimes(1);

  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("during-fresh-start", "thread-lisbon")));
  await waitFor(() => expect(open).toHaveBeenCalledWith("thread-lisbon"));
  await act(async () => creating.resolve());
  const createdSpaceId = (await service.snapshot()).spaces.find(({ title }) => title === "Kyoto trip")?.id;
  expect(createdSpaceId).toBeDefined();
  await act(async () => opening.resolve());

  expect(open).not.toHaveBeenCalledWith(createdSpaceId);
  expect(await screen.findByTestId("space-title")).toHaveTextContent("Lisbon trip");
  expect((await service.snapshot()).selectedSpaceId).toBe("thread-lisbon");
  expect(service.mutationLog().filter(({ method }) => method === "send")).toEqual([]);

  await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  expect(await screen.findByRole("button", { name: "Open Space" })).toBeVisible();
  expect(screen.getByLabelText("Message Pip")).toHaveDisplayValue("Plan three days.");
});

test("a repeat New space tap keeps the start ahead of an earlier notification", async () => {
  mockAuthenticatedAlerts();
  const create = service.createSpace.bind(service);
  const creating = Promise.withResolvers<void>();
  jest.spyOn(service, "createSpace").mockImplementation(async (options) => {
    await creating.promise;
    return create(options);
  });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Message Pip"), "Plan three days.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  expect(service.createSpace).toHaveBeenCalledTimes(1);

  const snapshot = await service.snapshot();
  const directory = Promise.withResolvers<typeof snapshot>();
  const read = jest.mocked(service.snapshot).mockReturnValueOnce(directory.promise);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("before-repeat-new-space", "thread-lisbon")));
  expect(read.mock.results.at(-1)?.value).toBe(directory.promise);

  await fireEvent.press(screen.getByRole("button", { name: "New space" }));
  await act(async () => directory.resolve(snapshot));
  await act(async () => creating.resolve());

  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-lisbon"] });
  const transcript = within(await screen.findByTestId("chat-transcript"));
  expect(await transcript.findByText("Plan three days.")).toBeVisible();
}, 20_000);

test("a Space chosen through the panel wins over a tap waiting on its host directory", async () => {
  mockAuthenticatedAlerts();
  await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();

  const snapshot = await service.snapshot();
  let releaseRead!: (value: typeof snapshot) => void;
  const directory = new Promise<typeof snapshot>((resolve) => { releaseRead = resolve; });
  jest.mocked(service.snapshot).mockReturnValueOnce(directory);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("queued", "thread-lisbon")));

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(screen.getByRole("button", { name: "Pip, Main Space" }));
  expect(await screen.findByText("Good morning!")).toBeVisible();
  await act(async () => { releaseRead(snapshot); await directory; });

  expect(screen.getByText("Good morning!")).toBeVisible();
  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-lisbon"] });
});

test("a cold tap waits for the saved Mac when it is offline at launch", async () => {
  mockAuthenticatedAlerts();
  service.setConnection({ state: "disconnected" });
  service.failNext("connect", { code: "disconnected", message: "Mac is asleep" });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(response("cold-offline", "thread-lisbon"));
  await renderRouter();
  expect(await screen.findByRole("button", { name: "Spaces" })).toBeVisible();
  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-lisbon"] });
  await act(async () => { await service.connect(); });
  expect(await screen.findByText("Lisbon trip")).toBeVisible();
});

test("opens the newest notification tap after a fresh Space's first send settles", async () => {
  mockAuthenticatedAlerts();
  const dispatch = service.send.bind(service);
  const firstSend = Promise.withResolvers<void>();
  const send = jest.spyOn(service, "send").mockImplementation(async (input) => {
    await firstSend.promise;
    await dispatch(input);
  });
  await renderRouter();
  await fireEvent.press(await screen.findByRole("button", { name: "New space" }));
  await fireEvent.changeText(await screen.findByLabelText("Name this space (optional)"), "Kyoto trip");
  await fireEvent.changeText(screen.getByLabelText("Message Pip"), "Find a quiet garden.");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const created = send.mock.calls[0]![0].spaceId;
  expect((await service.snapshot()).selectedSpaceId).toBe(created);

  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("during-send", "thread-lisbon")));
  await act(async () => receive(response("newest-during-send", "thread-taxes")));
  expect((await service.snapshot()).selectedSpaceId).toBe(created);
  await act(async () => firstSend.resolve());

  await waitFor(() => expect(screen.getByTestId("space-title")).toHaveTextContent("Tax documents"));
  expect((await service.snapshot()).selectedSpaceId).toBe("thread-taxes");
  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-lisbon"] });
  expect(send).toHaveBeenCalledTimes(1);
}, 20_000);

test.each([
  { title: "Garden plan", row: "Garden plan, Needs you", id: "thread-garden" },
  { title: "Pip", row: "Pip, Main Space", id: "thread-main" },
])("choosing $title during a tap's attachment keeps the service on that Space", async ({ title, row, id }) => {
  mockAuthenticatedAlerts();
  await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();
  await waitFor(() => expect(service.mutationLog()).toContainEqual({ method: "selectSpace", args: ["thread-garden"] }));

  const select = service.selectSpace.bind(service);
  let releaseOpen!: () => void;
  const attachment = new Promise<void>((resolve) => { releaseOpen = resolve; });
  const open = jest.spyOn(service, "selectSpace").mockImplementationOnce(async (id) => {
    await attachment;
    return select(id);
  });
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("opening", "thread-lisbon")));
  await waitFor(() => expect(open).toHaveBeenCalledWith("thread-lisbon"));

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  const panel = within(await screen.findByTestId("spaces-panel"));
  await fireEvent.press(panel.getByRole("button", { name: row }));
  await act(async () => { releaseOpen(); await attachment; });

  await waitFor(() => expect(service.mutationLog().at(-1)).toEqual({ method: "selectSpace", args: [id] }));
  expect((await service.snapshot()).selectedSpaceId).toBe(id);
  expect(await screen.findByTestId("space-title")).toHaveTextContent(title);
});

test("a tap during Milo leaves the paired Space selected when leaving demo", async () => {
  mockAuthenticatedAlerts();
  await renderRouter();
  expect(await screen.findByText("Garden plan")).toBeVisible();

  // Choosing the visible Space once gives the paired workspace the same
  // navigation count as Milo, which selects its Main Space on entry.
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(screen.getByRole("button", { name: "Garden plan, Needs you" }));
  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Try demo" }));
  expect(await screen.findByText("Help me get a handle on tomorrow.")).toBeVisible();

  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall?.[0]!;
  await act(async () => receive(response("during-demo", "thread-lisbon")));

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Leave demo" }));
  await waitFor(async () => expect((await service.snapshot()).connection.state).toBe("connected"));
  expect(service.mutationLog()).not.toContainEqual({ method: "selectSpace", args: ["thread-lisbon"] });
  expect(await screen.findByText("Garden plan")).toBeVisible();

  await act(async () => receive(response("after-demo", "thread-lisbon")));
  expect(await screen.findByText("Lisbon trip")).toBeVisible();
});
