import { color } from "@botto/core/tokens";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, useColorScheme } from "react-native";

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

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
