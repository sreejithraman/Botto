import Constants from "expo-constants";

export function internalHapticsToolsEnabled(): boolean {
  return __DEV__ || Constants.expoConfig?.extra?.internalTools === true;
}
