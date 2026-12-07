import { useEffect } from "react";
import { Keyboard, type KeyboardMetrics, useWindowDimensions } from "react-native";
import { Easing, type SharedValue, useSharedValue, withTiming } from "react-native-reanimated";

/**
 * How far a docked keyboard covers the window from its bottom edge, following the keyboard as it moves. A floating
 * or undocked keyboard ends above that edge and covers nothing the sidebar needs to clear, so it counts as none.
 */
export function useDockedKeyboard(): SharedValue<number> {
  const { height: windowHeight } = useWindowDimensions();
  const overlap = useSharedValue(0);
  useEffect(() => {
    function follow(frame: KeyboardMetrics | null | undefined, duration = 0) {
      // React Native reports the frame in the window's coordinates.
      const docked = frame && frame.height > 0 && frame.screenY + frame.height >= windowHeight - 1;
      const next = docked ? Math.max(0, windowHeight - frame.screenY) : 0;
      overlap.value = duration ? withTiming(next, { duration, easing: Easing.out(Easing.cubic) }) : next;
    }
    follow(Keyboard.isVisible() ? Keyboard.metrics() : undefined);
    const subscriptions = [
      Keyboard.addListener("keyboardWillChangeFrame", ({ endCoordinates, duration }) => follow(endCoordinates, duration)),
      Keyboard.addListener("keyboardWillHide", ({ duration }) => follow(undefined, duration)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [overlap, windowHeight]);
  return overlap;
}
