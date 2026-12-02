import type { HapticMode, HapticPreferences } from "../BottoHaptics";

let preferences: HapticPreferences = { mode: "playful", streamingEnabled: false };

export function getPreferences(): HapticPreferences {
  return preferences;
}

export function setPreferences(mode: HapticMode, streamingEnabled: boolean) {
  preferences = { mode, streamingEnabled };
}

export async function play() {}
export async function cancel() {}
