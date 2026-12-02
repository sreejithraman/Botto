import { color } from "@botto/core/tokens";
import Constants from "expo-constants";
import { Link } from "expo-router";
import { Pressable, Text, useColorScheme } from "react-native";
import { textStyle } from "../design/fonts";

export function internalHapticsToolsEnabled(): boolean {
  return __DEV__ || Constants.expoConfig?.extra?.internalTools === true;
}

/** Mount under Developer menu in Settings. */
export function DeveloperMenuHapticsLink() {
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  if (!internalHapticsToolsEnabled()) return null;

  return (
    <Link href="/haptics-playground" asChild>
      <Pressable accessibilityRole="link" testID="developer.hapticsPlayground" style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={[textStyle("body"), { color: color.action[tone] }]}>Haptics playground</Text>
      </Pressable>
    </Link>
  );
}
