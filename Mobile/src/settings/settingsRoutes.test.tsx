import { FakeBottoService } from "@botto/core/fake";
import { Link, Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import { Text, TextInput } from "react-native";
import SettingsRoute from "../../app/settings";
import DeveloperRoute from "../../app/settings/developer";
import LicensesRoute from "../../app/settings/licenses";
import { ShellProvider, useShell } from "../shell/Shell";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: null } }));

function WorkspaceLayout() {
  const [service] = useState(() => new FakeBottoService());
  return (
    <ShellProvider service={service} workspaceScope="settings-test">
      <Stack screenOptions={{ headerShown: false }} />
    </ShellProvider>
  );
}

function Home() {
  const shell = useShell();
  return (
    <>
      <Text>{shell.workspace.bot?.name}</Text>
      <TextInput accessibilityLabel="Draft" value={shell.draft} onChangeText={shell.setDraft} />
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
};

afterEach(() => jest.restoreAllMocks());

test("opens Settings, tries Milo, and restores the original workspace and draft on leaving", async () => {
  await renderRouter(routes);
  expect(await screen.findByText("Pip")).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText("Draft"), "Save this for my Mac");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  expect(screen.getByRole("link", { name: "Notifications" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  expect(await screen.findByText("Milo")).toBeVisible();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("");
  await fireEvent.changeText(screen.getByLabelText("Draft"), "Disposable demo draft");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  expect(screen.getByText("Demo workspace")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Notifications" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Leave demo" }));
  expect(await screen.findByText("Pip")).toBeVisible();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("Save this for my Mac");

  await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  await fireEvent.press(screen.getByRole("button", { name: "Try demo" }));
  expect(await screen.findByText("Milo")).toBeVisible();
  expect(screen.getByLabelText("Draft")).toHaveDisplayValue("");
});

test.each(["notifications/index", "(prefs)/notifications/index"])("opens the notification route at %s", async (route) => {
  await renderRouter({ ...routes, [route]: () => <Text>Notification destination</Text> },
    { initialUrl: "/settings" });
  await fireEvent.press(screen.getByRole("link", { name: "Notifications" }));
  expect(await screen.findByText("Notification destination")).toBeVisible();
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
