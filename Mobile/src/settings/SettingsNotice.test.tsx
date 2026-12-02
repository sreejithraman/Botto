import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";
import { SettingsScreen } from "./SettingsScreen";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("../haptics/TouchSettingsRows", () => ({ TouchSettingsRows: () => null }));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View };
});

jest.mock("@expo/ui/swift-ui", () => {
  const actual = jest.requireActual("@expo/ui/swift-ui");
  const { Children, isValidElement } = jest.requireActual("react");
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const Slot = ({ children }: { children: React.ReactNode }) => children;
  const Trigger = (props: { children: React.ReactNode }) => <Slot {...props} />;
  const ConfirmationDialog = ({ children, isPresented }: { children: React.ReactNode; isPresented: boolean }) => (
    <View>{Children.toArray(children).filter((child: React.ReactNode) =>
      isPresented || (isValidElement(child) && (child as React.ReactElement).type === Trigger))}</View>
  );
  Object.assign(ConfirmationDialog, { Trigger, Actions: Slot, Message: Slot });
  return {
    ...actual, ConfirmationDialog, Host: View, HStack: View, Text, Spacer: () => null,
    Button: ({ label, role, children, onPress, modifiers }: {
      label?: string; role: string; children?: React.ReactNode; onPress?: () => void;
      modifiers?: { disabled?: boolean }[];
    }) => {
      const disabled = modifiers?.some((modifier) => modifier.disabled === true);
      return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
        accessibilityHint={role} onPress={onPress}>{label ? <Text>{label}</Text> : children}</Pressable>;
    },
  };
});

const connection = {
  saved: { id: "settings-notice", serverURL: "https://settings-notice.invalid" },
  state: "connected" as const,
  reconnect: async () => {},
  openDetails: () => {},
};
const screenActions = { onChangeDemo: () => {}, onOpen: () => {}, onDone: () => {}, onForgotten: () => {} };
const notificationActions = {
  hasOtherMacs: false, busy: false, notice: undefined,
  turnOffOtherMacs: async () => false, forgetConnection: async () => false,
};

afterEach(() => jest.restoreAllMocks());

test.each([1, 3.12])("retains the saved connection and keeps its Forget failure below the form at font scale %s", async (fontScale) => {
  const reactNative = require("react-native");
  jest.spyOn(reactNative, "useWindowDimensions").mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
  const message = "Secure storage could not remove the saved setup.";
  const forget = jest.fn(async () => { throw new Error(message); });
  const onForgotten = jest.fn();
  await render(<SettingsScreen
    isDemo={false}
    {...screenActions}
    onForgotten={onForgotten}
    connection={connection}
    notifications={{ ...notificationActions, forgetConnection: forget }}
  />);
  await fireEvent.scroll(screen.getByTestId("settings.form"), { nativeEvent: { contentOffset: { x: 0, y: 1200 } } });
  await fireEvent.press(screen.getByRole("button", { name: "Forget this connection" }));

  expect(forget).not.toHaveBeenCalled();
  const confirm = screen.getByRole("button", { name: "Forget on this device" });
  expect(confirm).toHaveProp("accessibilityHint", "destructive");
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveProp("accessibilityHint", "cancel");
  await fireEvent.press(confirm);
  expect(forget).toHaveBeenCalledTimes(1);
  expect(onForgotten).not.toHaveBeenCalled();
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

test("a pending Forget blocks Try demo and does not dismiss again after Settings unmounts", async () => {
  const removal = Promise.withResolvers<boolean>();
  const forget = jest.fn(() => removal.promise);
  const onDone = jest.fn();
  const onForgotten = jest.fn();
  const view = await render(<SettingsScreen
    {...screenActions}
    isDemo={false}
    onDone={onDone}
    onForgotten={onForgotten}
    connection={connection}
    notifications={{ ...notificationActions, forgetConnection: forget }}
  />);
  await fireEvent.press(screen.getByRole("button", { name: "Forget this connection" }));
  const confirm = screen.getByRole("button", { name: "Forget on this device" });
  await fireEvent.press(confirm);
  await fireEvent.press(confirm);
  expect(forget).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Try demo" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  await view.unmount();
  await act(async () => { removal.resolve(true); });
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onForgotten).not.toHaveBeenCalled();
});

test("uses the notification owner for actions and keeps Settings open if Forget fails", async () => {
  const onForgotten = jest.fn();
  const turnOffOtherMacs = jest.fn(async () => true);
  const forgetConnection = jest.fn(async () => false);
  const notifications = { ...notificationActions, hasOtherMacs: true, turnOffOtherMacs, forgetConnection };
  const props = { ...screenActions, isDemo: false, onForgotten, connection };
  const view = await render(<SettingsScreen {...props} notifications={notifications} />);
  await fireEvent.press(screen.getByRole("button", { name: "Turn Off Notifications from Other Macs" }));
  await fireEvent.press(screen.getByRole("button", { name: "Forget this connection" }));
  await fireEvent.press(screen.getByRole("button", { name: "Forget on this device" }));
  const notice = "Secure storage could not remove the saved setup.";
  await view.rerender(<SettingsScreen {...props} notifications={{ ...notifications, notice }} />);
  expect(turnOffOtherMacs).toHaveBeenCalledTimes(1);
  expect(forgetConnection).toHaveBeenCalledTimes(1);
  expect(onForgotten).not.toHaveBeenCalled();
  expect(screen.getByRole("alert", { name: notice })).toBeVisible();
});
