import { color, radius, space } from "@botto/core/tokens";
import { SymbolView, type SFSymbol } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";

export function useSettingsTone() {
  return useColorScheme() === "dark" ? "dark" : "light";
}

export function SettingsPage({ title, closeLabel = "Done", onClose, footer, children }: {
  title: string;
  closeLabel?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const tone = useSettingsTone();
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]} onAccessibilityEscape={onClose}>
      <View style={[styles.navigation, { borderBottomColor: color.lineSubtle[tone] }]}>
        <View style={styles.navigationSide} />
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.8} style={[styles.navigationTitle, { color: color.ink[tone] }]}>{title}</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.navigationAction}>
          <Text maxFontSizeMultiplier={1.8} style={[textStyle("body"), { color: color.action[tone] }]}>{closeLabel}</Text>
        </Pressable>
      </View>
      <ScrollView testID="settings.form" style={styles.scroll} contentContainerStyle={styles.content}>
        {children}
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}

export function SettingsGroup({ title, note, plain = false, children }: {
  title?: string;
  note?: string;
  plain?: boolean;
  children: ReactNode;
}) {
  const tone = useSettingsTone();
  return (
    <View style={styles.group}>
      {title && <Text accessibilityRole="header" style={[styles.caption, { color: color.inkSecondary[tone] }]}>{title}</Text>}
      <View style={[styles.rows, !plain && { backgroundColor: color.raised[tone] }]}>{children}</View>
      {note && <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>{note}</Text>}
    </View>
  );
}

export function SettingsRow({ label, accessibilityLabel, value, icon, accessory, onPress, disabled, destructive, secondary, testID }: {
  label: string;
  accessibilityLabel?: string;
  value?: string;
  icon?: SFSymbol;
  accessory?: "chevron.right";
  onPress?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  secondary?: boolean;
  testID?: string;
}) {
  const tone = useSettingsTone();
  const { fontScale } = useWindowDimensions();
  const stacked = Boolean(value) && fontScale >= 1.8;
  const row = [styles.row, stacked && styles.stacked, disabled && styles.disabled];
  const ink = destructive ? color.error[tone] : secondary ? color.inkSecondary[tone] :
    onPress && !accessory ? color.action[tone] : color.ink[tone];
  const content = (
    <>
      {icon && <SymbolView name={icon} size={18} tintColor={ink} accessible={false} />}
      <Text style={[styles.label, !stacked && styles.fill, { color: ink }]}>{label}</Text>
      {value && <Text style={[styles.value, stacked && styles.stackedValue, { color: color.inkSecondary[tone] }]}>{value}</Text>}
      {accessory && <SymbolView name={accessory} size={11} tintColor={color.inkTertiary[tone]} accessible={false} />}
    </>
  );
  if (!onPress) return <View accessible accessibilityLabel={accessibilityLabel ?? label} accessibilityValue={value ? { text: value } : undefined} style={row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole={accessory === "chevron.right" ? "link" : "button"}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityValue={value ? { text: value } : undefined}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [row, pressed && { backgroundColor: color.surface[tone] }]}
    >
      {content}
    </Pressable>
  );
}

export function SettingsDivider() {
  const tone = useSettingsTone();
  return <View style={[styles.rule, { backgroundColor: color.lineSubtle[tone] }]} />;
}

export function SettingsNotice({ notice, dismiss }: { notice: string; dismiss: () => void }) {
  const tone = useSettingsTone();
  return (
    <View style={styles.noticeRegion} testID="settings.notice">
      <View style={[styles.notice, { backgroundColor: color.surface[tone], borderColor: color.line[tone] }]}>
        <SymbolView name="exclamationmark.circle" size={18} tintColor={color.action[tone]} accessible={false} style={styles.noticeIcon} />
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.noticeText, { color: color.ink[tone] }]}>
          {notice}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={dismiss} style={styles.noticeAction}>
          <SymbolView name="xmark" size={13} tintColor={color.inkSecondary[tone]} accessible={false} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { flex: 1 },
  navigation: {
    flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: space[4],
    gap: space[3], borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navigationTitle: { ...textStyle("headline"), flex: 3, textAlign: "center", paddingVertical: space[2] },
  navigationSide: { width: 56 },
  navigationAction: { minWidth: 56, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
  content: {
    width: "100%", maxWidth: 680, alignSelf: "center", gap: space[5],
    paddingTop: space[4], paddingHorizontal: space[4], paddingBottom: space[5],
  },
  group: { gap: space[2] },
  caption: { ...textStyle("footnote"), marginHorizontal: space[3] },
  rows: { borderRadius: radius.card, borderCurve: "continuous", overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 46, paddingHorizontal: space[3], paddingVertical: space[2], gap: space[2] },
  label: textStyle("body"),
  fill: { flex: 1 },
  value: { ...textStyle("body"), maxWidth: "55%", textAlign: "right" },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  stackedValue: { maxWidth: "100%", textAlign: "left" },
  disabled: { opacity: 0.5 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: space[3] },
  noticeRegion: { width: "100%", maxWidth: 680, alignSelf: "center", padding: space[4] },
  notice: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "flex-start" },
  noticeIcon: { marginTop: space[3], marginHorizontal: space[3] },
  noticeText: { ...textStyle("callout"), flex: 1, paddingVertical: space[3] },
  noticeAction: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
