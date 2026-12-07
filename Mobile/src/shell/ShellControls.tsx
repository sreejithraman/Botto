import { color } from "@botto/core/tokens";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, useColorScheme } from "react-native";

export function useTone() {
  return useColorScheme() === "dark" ? "dark" : "light";
}

export function ShellButton({ label, name, onPress, testID, filled, quiet }: {
  label: string;
  name: SymbolViewProps["name"];
  onPress: () => void;
  testID?: string;
  /** A round, filled button, as in the panel's foot. */
  filled?: boolean;
  /** Drawn in the secondary ink rather than the action colour. */
  quiet?: boolean;
}) {
  const tone = useTone();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        filled && { backgroundColor: color.surface[tone] },
        pressed && { backgroundColor: color.surfaceStrong[tone] },
      ]}
    >
      <SymbolView name={name} size={21} tintColor={quiet ? color.inkSecondary[tone] : color.action[tone]} accessible={false} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
