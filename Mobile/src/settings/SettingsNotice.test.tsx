import { fireEvent, render, screen } from "@testing-library/react-native";
import { ActionSheetIOS, ScrollView, StyleSheet } from "react-native";
import { SettingsScreen } from "./SettingsScreen";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("../haptics/TouchSettingsRows", () => ({ TouchSettingsRows: () => null }));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View };
});

afterEach(() => jest.restoreAllMocks());

test.each([1, 3.12])("retains the saved connection and keeps its Forget failure below the form at font scale %s", async (fontScale) => {
  const reactNative = require("react-native");
  jest.spyOn(reactNative, "useWindowDimensions").mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
  const message = "Secure storage could not remove the saved setup.";
  const forget = jest.fn(async () => { throw new Error(message); });
  const onDone = jest.fn();
  const confirm = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation((_options, select) => select(1));
  await render(<SettingsScreen
    isDemo={false}
    onChangeDemo={() => {}}
    onDone={onDone}
    onOpen={() => {}}
    connection={{
      saved: { id: "settings-notice", serverURL: "https://settings-notice.invalid" },
      state: "connected",
      reconnect: async () => {},
      openDetails: () => {},
      forget,
    }}
  />);
  await fireEvent.scroll(screen.getByTestId("settings.form"), { nativeEvent: { contentOffset: { x: 0, y: 1200 } } });
  await fireEvent.press(screen.getByRole("button", { name: "Forget this connection" }));

  expect(confirm.mock.calls[0]?.[0]).toMatchObject({ destructiveButtonIndex: 1, cancelButtonIndex: 0 });
  expect(forget).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
  expect(screen.getByText("settings-notice.invalid")).toBeOnTheScreen();
  expect(screen.getByText("Connected")).toBeOnTheScreen();

  const notice = await screen.findByRole("alert", { name: message });
  expect(notice).toBeVisible();
  const noticeText = screen.getByText(message);
  expect(noticeText.props.numberOfLines).toBeUndefined();
  expect(StyleSheet.flatten(noticeText.props.style).fontSize).toBeGreaterThan(0);
  for (let ancestor = notice.parent; ancestor; ancestor = ancestor.parent) {
    expect(ancestor.type).not.toEqual(ScrollView);
    expect(ancestor.props.testID).not.toBe("settings.form");
  }
});
