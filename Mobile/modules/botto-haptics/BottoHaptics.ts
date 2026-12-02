import { requireNativeModule } from "expo";

export type HapticMode = "off" | "subtle" | "playful";

export interface HapticPreferences {
  readonly mode: HapticMode;
  readonly streamingEnabled: boolean;
}

export type HapticPlayback =
  | { kind: "selection" }
  | { kind: "impact"; style: "light" | "soft" | "medium"; intensity: number }
  | { kind: "notification"; style: "success" | "warning" | "error" }
  | { kind: "knock" }
  | { kind: "celebration" };

interface BottoHapticsModule {
  getPreferences(): HapticPreferences;
  setPreferences(mode: HapticMode, streamingEnabled: boolean): void;
  play(
    kind: HapticPlayback["kind"],
    style: Extract<HapticPlayback, { style: string }>["style"] | null,
    intensity: number | null,
  ): Promise<void>;
  cancel(): Promise<void>;
}

export default requireNativeModule<BottoHapticsModule>("BottoHaptics");
