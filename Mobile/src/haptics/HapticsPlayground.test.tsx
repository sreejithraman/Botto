import Constants from "expo-constants";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";
import HapticsPlaygroundRoute from "../../app/haptics-playground";
import nativeHaptics from "../../modules/botto-haptics";
import { DeveloperMenuHapticsLink } from "./DeveloperMenuHapticsLink";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: null },
}));
jest.mock("../avatar", () => {
  const { View } = jest.requireActual("react-native");
  return {
    idleAvatar: { activity: "idle", enteredAt: 0 },
    BotAvatar: ({ accessibilityLabel, presentation }: {
      accessibilityLabel: string;
      presentation: { activity: string };
    }) => <View accessible accessibilityLabel={accessibilityLabel} accessibilityValue={{ text: presentation.activity }} />,
  };
});
jest.mock("react-native/Libraries/AppState/AppState", () => ({
  __esModule: true,
  default: { currentState: "active", addEventListener: jest.fn() },
}));

const devGlobal = globalThis as typeof globalThis & { __DEV__: boolean };

function renderPlayground(initialUrl: string) {
  return renderRouter({
    index: () => <><Text>Settings</Text><DeveloperMenuHapticsLink /></>,
    "haptics-playground": HapticsPlaygroundRoute,
  }, { initialUrl });
}

afterEach(() => jest.restoreAllMocks());

test("the developer link opens the playground and auditions a reply outcome", async () => {
  const play = jest.spyOn(nativeHaptics, "play");
  await renderPlayground("/");
  await fireEvent.press(screen.getByRole("link", { name: "Haptics playground" }));
  expect(screen.getByRole("header", { name: "Haptics playground" })).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Reply finished" }));
  expect(screen.getByLabelText("Milo, Reply finished")).toHaveAccessibilityValue({ text: "succeeded" });
  expect(play).toHaveBeenCalledWith("impact", "soft", 0.45);
});

test("a production deep link redirects and the developer link stays hidden", async () => {
  jest.replaceProperty(devGlobal, "__DEV__", false);
  await renderPlayground("/haptics-playground");
  expect(screen.getByText("Settings")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Haptics playground" })).toBeNull();
});

test("an explicitly internal release can open the playground", async () => {
  jest.replaceProperty(devGlobal, "__DEV__", false);
  jest.replaceProperty(Constants, "expoConfig", {
    name: "Botto", slug: "botto", extra: { internalTools: true },
  });
  await renderPlayground("/haptics-playground");
  expect(screen.getByRole("header", { name: "Haptics playground" })).toBeVisible();
});
