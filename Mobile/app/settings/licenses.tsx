import { color, space } from "@botto/core/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { textStyle } from "../../src/design/fonts";
import licenses from "../../src/settings/licenseNotices.json";
import { SettingsPage, useSettingsTone } from "../../src/settings/SettingsForm";

export default function LicensesRoute() {
  const router = useRouter();
  const tone = useSettingsTone();
  return (
    <SettingsPage title="Open-source licenses" onClose={() => router.dismissTo("/settings")}>
      {licenses.map(({ title, text }) => (
        <View key={title} style={styles.entry}>
          <Text accessibilityRole="header" style={[textStyle("title2"), { color: color.ink[tone] }]}>{title}</Text>
          <Text selectable style={[textStyle("callout"), { color: color.ink[tone] }]}>{text}</Text>
        </View>
      ))}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  entry: { paddingBottom: space[3], gap: space[3] },
});
