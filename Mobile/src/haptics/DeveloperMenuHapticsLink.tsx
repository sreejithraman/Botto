import { color } from "@botto/core/tokens";
import { Link } from "expo-router";
import { Pressable, Text, useColorScheme } from "react-native";
import { textStyle } from "../design/fonts";
import { internalHapticsToolsEnabled } from "./internalTools";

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
