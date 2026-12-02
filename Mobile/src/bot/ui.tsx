import type { Space } from "@botto/core/contract";
import { displayTitle } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, useColorScheme, View } from "react-native";
import { textStyle } from "../design/fonts";

export function useBotColors() {
  const theme = useColorScheme() === "dark" ? "dark" : "light";
  return {
    paper: color.paper[theme],
    surface: color.surface[theme],
    raised: color.raised[theme],
    line: color.line[theme],
    ink: color.ink[theme],
    secondary: color.inkSecondary[theme],
    action: color.action[theme],
    onAction: color.onAction[theme],
    selection: color.selection[theme],
    error: color.error[theme],
  };
}

export function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const colors = useBotColors();
  return (
    <View style={[styles.section, { borderColor: colors.line }]}>
      <Text accessibilityRole="header" style={[textStyle("title2"), { color: colors.ink }]}>{title}</Text>
      {children}
    </View>
  );
}

export function Detail({ children, error = false }: { readonly children: ReactNode; readonly error?: boolean }) {
  const colors = useBotColors();
  return (
    <Text
      accessibilityRole={error ? "alert" : undefined}
      accessibilityLiveRegion={error ? "polite" : undefined}
      style={[textStyle("callout"), { color: error ? colors.error : colors.secondary }]}
    >
      {children}
    </Text>
  );
}

export function Action({
  label, accessibilityLabel, onPress, disabled, selected, expanded, destructive,
}: {
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly selected?: boolean;
  readonly expanded?: boolean;
  readonly destructive?: boolean;
}) {
  const colors = useBotColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: selected ? colors.action : pressed ? colors.selection : colors.surface, opacity: disabled ? 0.55 : 1 },
      ]}
    >
      <Text style={[textStyle("headline"), { color: selected ? colors.onAction : destructive ? colors.error : colors.action }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const colors = useBotColors();
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors.secondary}
      style={[
        textStyle("body"),
        styles.field,
        props.multiline && styles.multiline,
        { color: colors.ink, backgroundColor: colors.raised, borderColor: colors.line },
        props.style,
      ]}
    />
  );
}

export const row = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
}).actions;

export function routineSpaceTitle(space: Space) {
  return space.isMain ? "Main Space" : displayTitle(space);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
  section: { gap: space[3], paddingTop: space[5], borderTopWidth: StyleSheet.hairlineWidth },
  action: { alignSelf: "flex-start", justifyContent: "center", minHeight: 44, paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.pill },
  field: { minHeight: 44, padding: space[3], borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.medium },
  multiline: { minHeight: 104, textAlignVertical: "top" },
});
