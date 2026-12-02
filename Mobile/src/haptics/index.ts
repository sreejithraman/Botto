import { AppState } from "react-native";
import nativeHaptics from "../../modules/botto-haptics";
import { createHaptics } from "./policy";

export type { HapticMode, HapticPreferences } from "../../modules/botto-haptics";
export type { HapticEvent, Haptics } from "./policy";

export const haptics = createHaptics({
  output: {
    play(command) {
      void nativeHaptics.play(
        command.kind,
        "style" in command ? command.style : null,
        command.kind === "impact" ? command.intensity : null,
      ).catch(() => {});
    },
    cancel() { void nativeHaptics.cancel().catch(() => {}); },
  },
  readPreferences: () => nativeHaptics.getPreferences(),
  writePreferences: ({ mode, streamingEnabled }) => nativeHaptics.setPreferences(mode, streamingEnabled),
  now: () => performance.now(),
  isActive: () => AppState.currentState === "active",
});

AppState.addEventListener("change", (state) => {
  if (state !== "active") haptics.cancel();
});

export { createConversationHaptics } from "./conversation";
export { createHapticPresentation } from "./presentation";
