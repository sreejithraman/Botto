import { Appearance, Settings, TurboModuleRegistry } from "react-native";

const appearanceKey = "botto.appearance";
export const appearanceLabels = { system: "System", light: "Light", dark: "Dark" } as const;
export type AppAppearance = keyof typeof appearanceLabels;

export function readAppearance(): AppAppearance {
  const value = TurboModuleRegistry.get("SettingsManager") ? Settings.get(appearanceKey) : undefined;
  return value === "light" || value === "dark" ? value : "system";
}

export function applyAppearance(value: AppAppearance) {
  Appearance.setColorScheme(value === "system" ? "auto" : value);
}

export function saveAppearance(value: AppAppearance) {
  Settings.set({ [appearanceKey]: value });
  applyAppearance(value);
}
