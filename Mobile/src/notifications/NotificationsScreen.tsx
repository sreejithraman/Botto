import { color, radius, space } from "@botto/core/tokens";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { useTone } from "../shell/ShellControls";
import { useNotifications } from "./index";

export function NotificationsScreen() {
  const notifications = useNotifications();
  const { scope } = notifications;
  const tone = useTone();
  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <Stack.Screen options={{ title: "Notifications", headerShown: true }} />
      <NotificationForm key={JSON.stringify(scope)} notifications={notifications} />
    </SafeAreaView>
  );
}

function NotificationForm({ notifications }: { notifications: ReturnType<typeof useNotifications> }) {
  const tone = useTone();
  const [purpose, setPurpose] = useState<"enable" | "update">();
  const [code, setCode] = useState("");
  const [settingsError, setSettingsError] = useState<string>();
  const { scope, pairing, busy, hasPendingRemoval } = notifications;
  const unconfirmed = pairing?.confirmed === false;
  const toggleTitle = "Space notifications";
  const codeLabel = "Notification code from your Mac";

  useEffect(() => {
    if (purpose === "enable" && pairing) setPurpose(undefined);
  }, [pairing, purpose]);

  function cancel() {
    setPurpose(undefined);
    setCode("");
  }

  async function submit() {
    const entered = code;
    setCode("");
    const updated = await (purpose === "update" ? notifications.updateMacAddress(entered) : notifications.enable(entered));
    if (updated) setPurpose(undefined);
  }

  async function openSettings() {
    setSettingsError(undefined);
    try {
      await Linking.openSettings();
    } catch {
      setSettingsError("Botto couldn’t open iOS Settings.");
    }
  }

  const footer = !scope ? "Connect to your Mac to set up notifications."
    : pairing ? "Get alerts when Botto finishes work or needs a response in a Space."
    : "Copy a notification code from Botto’s settings on your Mac to get alerts for completions and requests.";

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.content}>
        <View style={[styles.group, { backgroundColor: color.surface[tone] }]}>
          <View style={styles.toggle}>
            <Text style={[styles.label, { color: color.ink[tone] }]}>{toggleTitle}</Text>
            <Switch
              accessibilityLabel={toggleTitle}
              disabled={!scope || busy || unconfirmed || purpose !== undefined}
              value={pairing?.confirmed === true}
              onValueChange={(enabled) => {
                if (enabled) setPurpose("enable");
                else void notifications.disable();
              }}
              testID="t3-push-toggle"
            />
          </View>
          {(pairing || hasPendingRemoval) && (
            <Action title="Update Mac Address" disabled={busy || purpose !== undefined} onPress={() => setPurpose("update")} />
          )}
          {purpose && (
            <>
              <TextInput
                accessibilityLabel={codeLabel}
                placeholder={codeLabel}
                placeholderTextColor={color.inkSecondary[tone]}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="none"
                secureTextEntry
                editable={!busy}
                value={code}
                onChangeText={setCode}
                style={[styles.input, { color: color.ink[tone], borderColor: color.lineSubtle[tone] }]}
              />
              <Action
                title={purpose === "enable" ? "Enable Notifications" : "Update Address"}
                disabled={busy || !code.trim()}
                onPress={() => void submit()}
              />
              <Action title="Cancel" disabled={busy} onPress={cancel} />
            </>
          )}
          {(unconfirmed || hasPendingRemoval) && (
            <Action title={unconfirmed ? "Retry Setup" : "Retry Removal"} disabled={busy} onPress={() => void notifications.retry()} />
          )}
          {unconfirmed && <Action title="Turn Off" destructive disabled={busy} onPress={() => void notifications.disable()} />}
        </View>
        <Text style={[styles.footer, { color: color.inkSecondary[tone] }]}>{footer}</Text>
        {(notifications.notice || settingsError) && (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.footer, { color: color.ink[tone] }]}>
            {settingsError ?? notifications.notice}
          </Text>
        )}
        <View style={[styles.group, { backgroundColor: color.surface[tone] }]}>
          <Action title="Open iOS Settings" onPress={() => void openSettings()} />
        </View>
      </View>
    </ScrollView>
  );
}

function Action({ title, disabled, destructive, onPress }: {
  title: string;
  disabled?: boolean;
  destructive?: boolean;
  onPress: () => void;
}) {
  const tone = useTone();
  const ink = disabled ? color.inkSecondary[tone] : destructive ? color.error[tone] : color.action[tone];
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [
      styles.action, { borderColor: color.lineSubtle[tone] }, pressed && { backgroundColor: color.surfaceStrong[tone] },
    ]}>
      <Text style={[textStyle("body"), { color: ink }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { alignItems: "center", padding: space[4] },
  content: { width: "100%", maxWidth: 600, gap: space[3] },
  group: { borderRadius: radius.card, overflow: "hidden" },
  toggle: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3] },
  label: { ...textStyle("body"), flex: 1 },
  footer: { ...textStyle("footnote"), paddingHorizontal: space[3] },
  action: { minHeight: 48, justifyContent: "center", borderTopWidth: StyleSheet.hairlineWidth, padding: space[3] },
  input: { ...textStyle("body"), minHeight: 48, padding: space[3], borderTopWidth: StyleSheet.hairlineWidth },
});
