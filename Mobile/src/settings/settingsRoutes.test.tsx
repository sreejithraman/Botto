import { FakeBottoService } from "@botto/core/fake";
import { Link, Stack } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as Notifications from "expo-notifications";
import { useState } from "react";
import { Text, TextInput } from "react-native";
import NotificationsRoute from "../../app/notifications";
import SettingsRoute from "../../app/settings";
import DeveloperRoute from "../../app/settings/developer";
import LicensesRoute from "../../app/settings/licenses";
import BottoPush, { type PushPairing } from "../../modules/botto-push";
import { type NotificationConnection, useNotifications } from "../notifications";
import { ShellProvider, useShell } from "../shell/Shell";
import { useSpaceDraft } from "../space/drafts";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-sqlite/kv-store");
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: null } }));
jest.mock("react-native/Libraries/AppState/AppState", () => ({
  __esModule: true,
  default: { currentState: "active", addEventListener: () => ({ remove: jest.fn() }) },
}));
jest.mock("../../modules/botto-push");
jest.mock("./SettingsNativeRows", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ...jest.requireActual("./SettingsNativeRows"),
    ForgetConnectionRow: ({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) => (
      <Pressable accessibilityRole="button" disabled={busy} onPress={onConfirm}><Text>Forget on this device</Text></Pressable>
    ),
  };
});

function WorkspaceLayout({ notificationConnection }: { notificationConnection?: NotificationConnection }) {
  const [service] = useState(() => new FakeBottoService());
  return (
    <ShellProvider service={service} workspaceScope="settings-test" notificationConnection={notificationConnection}
      settingsConnection={notificationConnection ? { saved: notificationConnection.configuration, openDetails: () => {} } : undefined}>
      <Stack screenOptions={{ headerShown: false }} />
    </ShellProvider>
  );
}

function Home() {
  const shell = useShell();
  const { draft, edit } = useSpaceDraft(shell.workspaceScope, shell.selected?.id ?? "home");
  const notifications = useNotifications();
  return (
    <>
      <Text>{shell.workspace.bot?.name}</Text>
      {notifications.scope && <Text>{notifications.scope.environmentID}</Text>}
      <TextInput accessibilityLabel="Draft" value={draft.text} onChangeText={edit} />
      <Link href="/settings">Open Settings</Link>
    </>
  );
}

const routes = {
  _layout: WorkspaceLayout,
  index: Home,
  "settings/index": SettingsRoute,
  "settings/developer": DeveloperRoute,
  "settings/licenses": LicensesRoute,
  notifications: NotificationsRoute,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(BottoPush.loadPairings).mockReturnValue([]);
});
afterEach(() => jest.restoreAllMocks());

const scope = { environmentID: "settings-mac", projectID: "settings-project" };
function savedConnection(): NotificationConnection {
  return {
    configuration: {
      id: "9e1d7647-8d3f-4038-adf0-5720bf4f99fb", serverURL: "https://settings-notice.invalid",
      username: "", password: "", connectionHeaders: {},
      t3: { ...scope, accessToken: "fixture-only" },
    },
    credentials: { load: jest.fn(async () => undefined), save: jest.fn(), clear: jest.fn() },
    onForget: jest.fn(),
  };
}

test("opens Settings, tries Milo, and restores the original workspace and draft on leaving", async () => {
  const connection = savedConnection();
  await renderRouter({ ...routes, _layout: () => <WorkspaceLayout notificationConnection={connection} /> });
  expect(await screen.findByText("Pip")).toBeVisible();
  expect(screen.getByText("settings-mac")).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Draft"), "Save this for my Mac");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  expect(screen.getByRole("link", { name: "Notifications" })).toBeEnabled();
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  expect(await screen.findByText("Milo")).toBeVisible();
  expect(screen.queryByText("settings-mac")).toBeNull();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("");
  await fireEvent.changeText(screen.getByLabelText("Draft"), "Disposable demo draft");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  expect(screen.getByText("Demo workspace")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Notifications" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Leave demo" }));
  expect(await screen.findByText("Pip")).toBeVisible();
  expect(screen.getByText("settings-mac")).toBeVisible();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("Save this for my Mac");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  expect(await screen.findByText("Milo")).toBeVisible();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("");
});

test("opens the real Notifications screen from Settings", async () => {
  await renderRouter(routes, { initialUrl: "/settings" });
  await fireEvent.press(screen.getByRole("link", { name: "Notifications" }));
  expect(await screen.findByRole("switch", { name: "Space notifications" })).toBeDisabled();
});

test("Settings retires the other Mac first and then forgets through the notification coordinator", async () => {
  const connection = savedConnection();
  const target = { token: "ab".repeat(16), bundleID: "com.sree.botto", environment: "sandbox" as const };
  const otherScope = { ...scope, environmentID: "other-mac" };
  let pairings: PushPairing[] = [scope, otherScope].map((mac, index) => ({
    invitation: { scope: mac, host: "192.0.2.5", port: 24680, deviceID: String(index).repeat(32), expiresAt: 2_000_000_000, secret: "fixture-only" },
    registration: { scope: mac, generation: 1, target },
    installationID: "f".repeat(64), confirmed: true,
  }));
  jest.mocked(BottoPush.loadPairings).mockImplementation(() => pairings);
  jest.mocked(BottoPush.savePairings).mockImplementation((items) => { pairings = items; });
  jest.mocked(BottoPush.registrationTarget).mockReturnValue(target);
  jest.mocked(BottoPush.sendRegistration).mockImplementation(async ({ target }) => ({
    status: target ? "registered" : "removed", installationID: "f".repeat(64),
  }));
  jest.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({ type: "ios", data: target.token });

  await renderRouter({ ...routes, _layout: () => <WorkspaceLayout notificationConnection={connection} /> },
    { initialUrl: "/settings" });
  const turnOff = await screen.findByRole("button", { name: "Turn Off Notifications from Other Macs" });
  await waitFor(() => expect(turnOff).toBeEnabled());
  await fireEvent.press(turnOff);
  await waitFor(() => expect(pairings.map(({ invitation }) => invitation.scope)).toEqual([scope]));
  expect(connection.credentials.clear).not.toHaveBeenCalled();

  const forget = screen.getByRole("button", { name: "Forget on this device" });
  await waitFor(() => expect(forget).toBeEnabled());
  await fireEvent.press(forget);
  await waitFor(() => expect(connection.onForget).toHaveBeenCalledTimes(1));
  expect(connection.credentials.clear).toHaveBeenCalledTimes(1);
  expect(pairings).toEqual([]);
  expect(await screen.findByRole("link", { name: "Open Settings" })).toBeVisible();
});

test("About opens the offline licenses, including React Native", async () => {
  await renderRouter(routes, { initialUrl: "/settings" });
  await fireEvent.press(screen.getByRole("link", { name: "Open-source licenses" }));
  expect(await screen.findByRole("header", { name: "React Native · MIT License" })).toBeVisible();
  expect(screen.getByRole("header", { name: "Hermes · MIT License" })).toBeVisible();
  expect(screen.getByRole("header", { name: "Skia · BSD License" })).toBeVisible();
  expect(screen.getByRole("header", { name: "Folly · Apache License 2.0" })).toBeVisible();
  expect(screen.getAllByText(/Meta Platforms, Inc. and affiliates/).length).toBeGreaterThan(0);
});

test("a public build returns to Settings when Developer is opened directly", async () => {
  jest.replaceProperty(globalThis as typeof globalThis & { __DEV__: boolean }, "__DEV__", false);
  await renderRouter(routes, { initialUrl: "/settings/developer" });
  expect(await screen.findByRole("header", { name: "Settings" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Developer menu" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Haptics playground" })).toBeNull();
});
