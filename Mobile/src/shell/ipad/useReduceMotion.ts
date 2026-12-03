import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether Reduce Motion is on, following the setting while the app runs. */
export function useReduceMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active) setReduced(value); }, () => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}
