// Expo Router's test harness can't load Reanimated's own mock (it throws under JSReanimated) and falls back
// to an empty module. The iPad shell needs a working one: values change at once and styles follow on render.
import { type ReactNode, useReducer, useRef } from "react";
import { ScrollView, View } from "react-native";

const identity = <T,>(value: T) => value;
const Easing = {
  bezier: () => identity, inOut: () => identity, in: () => identity, out: () => identity,
  ease: identity, linear: identity,
};

export = {
  __esModule: true,
  default: { View, ScrollView, createAnimatedComponent: identity },
  Easing,
  ReduceMotion: { System: "system", Always: "always", Never: "never" },
  isSharedValue: () => false,
  useSharedValue<T>(initial: T) {
    const [, render] = useReducer((count: number) => count + 1, 0);
    const shared = useRef<{ value: T }>(undefined);
    if (!shared.current) {
      let current = initial;
      shared.current = {
        get value() { return current; },
        set value(next: T) { current = next; render(); },
      };
    }
    return shared.current;
  },
  useDerivedValue<T>(compute: () => T) {
    return { value: compute() };
  },
  // No keyboard is up.
  useAnimatedKeyboard() {
    return { height: { value: 0 }, state: { value: 0 } };
  },
  useAnimatedStyle<T>(compute: () => T) {
    return compute();
  },
  withTiming<T>(target: T, _config?: unknown, done?: (finished: boolean) => void) {
    done?.(true);
    return target;
  },
  withSpring<T>(target: T, _config?: unknown, done?: (finished: boolean) => void) {
    done?.(true);
    return target;
  },
  // SpaceIcon's drawing shimmer stays still.
  withRepeat: identity,
  cancelAnimation() {},
  LayoutAnimationConfig: ({ children }: { children?: ReactNode }) => children,
  FadeOut: { duration: () => ({ reduceMotion: () => undefined }) },
};
