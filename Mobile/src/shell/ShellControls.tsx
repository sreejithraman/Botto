import { color, space } from "@botto/core/tokens";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, TextInput, useColorScheme } from "react-native";

import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";

export function useTone() {
  return useColorScheme() === "dark" ? "dark" : "light";
}

export function ShellButton({ label, name, onPress, testID }: {
  label: string;
  name: SymbolViewProps["name"];
  onPress: () => void;
  testID?: string;
}) {
  const tone = useTone();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: color.surfaceStrong[tone] }]}
    >
      <SymbolView name={name} size={21} tintColor={color.action[tone]} accessible={false} />
    </Pressable>
  );
}

export function DraftPill() {
  const shell = useShell();
  const tone = useTone();
  const hint = `Message ${shell.workspace.bot?.name ?? "Botto"}`;
  return (
    <TextInput
      accessibilityLabel={hint}
      placeholder={hint}
      placeholderTextColor={color.inkTertiary[tone]}
      style={[styles.messagePill, {
        color: color.ink[tone], backgroundColor: color.raised[tone], borderColor: color.line[tone],
      }]}
      value={shell.draft}
      onChangeText={shell.setDraft}
      multiline
    />
  );
}

const styles = StyleSheet.create({
  messagePill: {
    ...textStyle("body"), marginHorizontal: space[4], marginBottom: space[2],
    paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth, minHeight: 48, maxHeight: 112,
  },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
