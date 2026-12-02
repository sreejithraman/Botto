import { color, type TypeName } from "@botto/core/tokens";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { PropsWithChildren, ReactNode } from "react";
import {
  KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View,
  type StyleProp, type TextStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";

export function useSetupTone() {
  return useColorScheme() === "dark" ? "dark" : "light";
}

export function SetupText({ children, kind = "body", tone = "ink", center = true, style }: PropsWithChildren<{
  kind?: TypeName;
  tone?: keyof typeof color;
  center?: boolean;
  style?: StyleProp<TextStyle>;
}>) {
  const appearance = useSetupTone();
  return (
    <Text accessibilityRole={kind.startsWith("title") || kind === "largeTitle" ? "header" : undefined}
      style={[textStyle(kind), { color: color[tone][appearance], textAlign: center ? "center" : "left" }, style]}>
      {children}
    </Text>
  );
}

export function SetupButton({ label, onPress, kind = "primary", disabled, testID, icon }: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "destructive" | "recovery";
  disabled?: boolean;
  testID?: string;
  icon?: SymbolViewProps["name"];
}) {
  const tone = useSetupTone();
  const filled = kind === "primary" || kind === "recovery";
  const foreground = filled ? "onAction" : kind === "destructive" ? "error" : "action";
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} testID={testID}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, filled && {
        backgroundColor: color[kind === "recovery" ? "error" : pressed ? "actionPressed" : "action"][tone],
      }, { opacity: disabled ? 0.45 : pressed && !filled ? 0.65 : 1 }]}>
      {icon && <SymbolView name={icon} size={18} tintColor={color[foreground][tone]} accessible={false} />}
      <SetupText kind="headline" tone={foreground} style={{ flexShrink: 1 }}>{label}</SetupText>
    </Pressable>
  );
}

export function SetupNotice({ message }: { message: string }) {
  const tone = useSetupTone();
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={[textStyle("callout"), styles.notice, { color: color.ink[tone], backgroundColor: color.selection[tone] }]}>
      {message}
    </Text>
  );
}

export function SetupPage({ children, navigation, fill = false, footer }: PropsWithChildren<{
  navigation?: boolean;
  fill?: boolean;
  footer?: ReactNode;
}>) {
  const tone = useSetupTone();
  return (
    <SafeAreaView edges={navigation ? ["bottom"] : ["top", "bottom"]} style={{ flex: 1, backgroundColor: color.paper[tone] }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={footer ? "padding" : undefined}>
        <ScrollView keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={!footer} contentContainerStyle={styles.scroll}>
          <View style={[styles.column, fill && { flexGrow: 1 }]}>{children}</View>
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: "center" },
  column: { width: "100%", maxWidth: 528, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 24 },
  footer: { width: "100%", alignSelf: "center", maxWidth: 528, paddingHorizontal: 24, paddingTop: 10, paddingBottom: 8 },
  button: {
    minHeight: 48, borderRadius: 28, paddingHorizontal: 18, paddingVertical: 12,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
  },
  notice: { borderRadius: 16, padding: 14, textAlign: "center" },
});
