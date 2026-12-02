import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { setStringAsync } from "expo-clipboard";
import { Link, Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import { Text } from "react-native";
import BotRoute from "../../app/bot";
import LookRoute from "../../app/bot/look";
import { ShellProvider } from "../shell/Shell";

jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));

function WorkspaceLayout() {
  const [service] = useState(() => new FakeBottoService());
  return (
    <ShellProvider service={service} workspaceScope="bot-route-test">
      <Stack screenOptions={{ headerShown: false }} />
    </ShellProvider>
  );
}

const botRoutes = { _layout: WorkspaceLayout, "bot/index": BotRoute };

test("opens the Botto page, follows Change look and returns", async () => {
  await renderRouter({
    index: () => <Link href="/bot">Botto</Link>,
    ...botRoutes,
    "bot/look": LookRoute,
  });
  await fireEvent.press(screen.getByRole("link", { name: "Botto" }));
  expect(await screen.findByDisplayValue("Pip")).toBeVisible();
  await fireEvent.press(screen.getByRole("link", { name: "Change look" }));
  expect(await screen.findByRole("header", { name: "Change look" })).toBeVisible();
  await fireEvent.press(screen.getByRole("link", { name: "Back to Botto’s page" }));
  expect(await screen.findByDisplayValue("Pip")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByRole("link", { name: "Botto" })).toBeVisible();
});

test("copies the host folder and opens Pairing", async () => {
  await renderRouter({
    ...botRoutes,
    pairing: () => <Text accessibilityRole="header">Pairing destination</Text>,
  }, { initialUrl: "/bot" });

  await fireEvent.press(await screen.findByRole("button", { name: "Advanced" }));
  const copy = await screen.findByRole("button", { name: "Copy host folder path" });
  await fireEvent.press(copy);
  expect(setStringAsync).toHaveBeenCalledWith(fakeSeeds.default.brain.workspaceRoot);
  expect(await screen.findByText("Path copied.")).toBeVisible();

  await fireEvent.press(screen.getByRole("link", { name: "Pairing" }));
  expect(await screen.findByRole("header", { name: "Pairing destination" })).toBeVisible();
});

test("opens Settings from Advanced", async () => {
  await renderRouter({
    ...botRoutes,
    settings: () => <Text accessibilityRole="header">Settings destination</Text>,
  }, { initialUrl: "/bot" });
  await fireEvent.press(await screen.findByRole("button", { name: "Advanced" }));
  await fireEvent.press(screen.getByRole("link", { name: "Settings" }));
  expect(await screen.findByRole("header", { name: "Settings destination" })).toBeVisible();
});
