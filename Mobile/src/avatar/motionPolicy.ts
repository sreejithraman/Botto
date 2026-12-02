import { addLowPowerModeListener, isLowPowerModeEnabledAsync } from "expo-battery";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState } from "react-native";

type MotionPolicy = "suspended" | "still" | "live";
let policy: MotionPolicy = "suspended";
let stopWatching: (() => void) | undefined;
const preferences = new Set<() => void>();

function watchPreferences() {
  let watching = true;
  let reduced: boolean | undefined;
  let lowPower: boolean | undefined;
  let active = AppState.currentState === "active";
  const update = () => {
    const next = !active ? "suspended" : reduced === false && lowPower === false ? "live" : "still";
    if (next === policy) return;
    policy = next;
    for (const notify of preferences) notify();
  };
  const app = AppState.addEventListener("change", (state) => { active = state === "active"; update(); });
  const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => { reduced = value; update(); });
  const battery = addLowPowerModeListener(({ lowPowerMode }) => { lowPower = lowPowerMode; update(); });
  void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
    if (watching && reduced === undefined) { reduced = value; update(); }
  }).catch(() => undefined);
  void isLowPowerModeEnabledAsync().then((value) => {
    if (watching && lowPower === undefined) { lowPower = value; update(); }
  }).catch(() => undefined);
  update();
  return () => {
    watching = false;
    policy = "suspended";
    app.remove();
    motion.remove();
    battery.remove();
  };
}

function subscribePreferences(listener: () => void) {
  preferences.add(listener);
  stopWatching ??= watchPreferences();
  return () => {
    preferences.delete(listener);
    if (preferences.size) return;
    stopWatching?.();
    stopWatching = undefined;
  };
}

export function useAvatarMotionPolicy(): MotionPolicy {
  return useSyncExternalStore(subscribePreferences, () => policy);
}

const claims = new Set<symbol>();
const slotListeners = new Set<() => void>();

function changeSlots() {
  for (const notify of slotListeners) notify();
}

function subscribeSlots(listener: () => void) {
  slotListeners.add(listener);
  return () => slotListeners.delete(listener);
}

/** List and picker surfaces stay still by default; up to two large faces can opt into motion. */
export function useAvatarLiveSlot(requested: boolean) {
  const [token] = useState(() => Symbol());
  useLayoutEffect(() => {
    if (!requested) return;
    claims.add(token);
    changeSlots();
    return () => {
      claims.delete(token);
      changeSlots();
    };
  }, [requested, token]);
  const granted = useSyncExternalStore(subscribeSlots, () => {
    const position = Array.from(claims).indexOf(token);
    return position >= 0 && position < 2;
  });
  return requested && granted;
}
