import { useEffect, useRef } from "react";
import { Keyboard, type KeyboardMetrics, useWindowDimensions } from "react-native";
import { Easing, type SharedValue, useSharedValue, withTiming } from "react-native-reanimated";

/**
 * How far a docked keyboard covers the window from its bottom edge, following the keyboard as it moves. A floating
 * or undocked keyboard ends above that edge and covers nothing the sidebar needs to clear, so it counts as none.
 *
 * It keeps the keyboard's last frame (`Keyboard.metrics()` doesn't follow frame-only changes) and measures it against
 * the window as it is now, so a rotation or resize with the keyboard up stays right whichever is reported first.
 */
export function useDockedKeyboard(): SharedValue<number> {
  const { height: windowHeight } = useWindowDimensions();
  const overlap = useSharedValue(0);
  const frame = useRef<KeyboardMetrics | null>(Keyboard.isVisible() ? Keyboard.metrics() ?? null : null);

  useEffect(() => {
    function follow(next: KeyboardMetrics | null, duration = 0) {
      frame.current = next;
      const value = covered(next, windowHeight);
      overlap.value = duration ? withTiming(value, { duration, easing: Easing.out(Easing.cubic) }) : value;
    }
    follow(frame.current);
    const subscriptions = [
      Keyboard.addListener("keyboardWillChangeFrame", ({ endCoordinates, duration }) => follow(endCoordinates, duration)),
      Keyboard.addListener("keyboardDidChangeFrame", ({ endCoordinates }) => follow(endCoordinates)),
      Keyboard.addListener("keyboardWillHide", ({ duration }) => follow(null, duration)),
      Keyboard.addListener("keyboardDidHide", () => follow(null)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [overlap, windowHeight]);

  return overlap;
}

/** React Native reports the keyboard's frame in the window's coordinates. */
function covered(frame: KeyboardMetrics | null, windowHeight: number) {
  const docked = frame && frame.height > 0 && frame.screenY + frame.height >= windowHeight - 1;
  return docked ? Math.max(0, windowHeight - frame.screenY) : 0;
}
