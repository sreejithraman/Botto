import { chooseLook, palette } from "@botto/core/domain";
import { color, space } from "@botto/core/tokens";
import Constants from "expo-constants";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { BotAvatar } from "../avatar";
import { textStyle } from "../design/fonts";
import { internalHapticsToolsEnabled } from "../haptics/internalTools";
import { TouchSettingsRows } from "../haptics/TouchSettingsRows";
import { AppearancePicker, ForgetConnectionRow } from "./SettingsNativeRows";
import type { SettingsConnection, SettingsNotificationActions } from "./connection";
import { SettingsDivider, SettingsGroup, SettingsNotice, SettingsPage, SettingsRow, useSettingsTone } from "./SettingsForm";

export type SettingsDestination = "/settings/developer" | "/settings/licenses" | "/notifications";

const status = { connected: "Connected", disconnected: "Offline", connecting: "Connecting…" };
const touchNote = "Subtle keeps feedback quiet. Playful adds a gentle knock and small celebrations. Streaming pulses are optional.";

export function SettingsScreen({
  isDemo, onChangeDemo, onDone, onOpen, connection, notifications, notificationsAvailable = false,
}: {
  isDemo: boolean;
  onChangeDemo: (enabled: boolean) => void;
  onDone: () => void;
  onOpen: (destination: SettingsDestination) => void;
  connection?: SettingsConnection;
  notifications?: SettingsNotificationActions;
  notificationsAvailable?: boolean;
}) {
  const tone = useSettingsTone();
  const [localNotice, setLocalNotice] = useState<string>();
  const [dismissedNotice, setDismissedNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const saved = connection?.saved;
  const forget = notifications?.forgetConnection ?? connection?.forget;
  const notice = localNotice ?? (!isDemo ? notifications?.notice : undefined);
  const shownNotice = notice !== dismissedNotice ? notice : undefined;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (shownNotice) AccessibilityInfo.announceForAccessibility(shownNotice);
  }, [shownNotice]);

  async function run(action: () => Promise<void | boolean>, error: string, onSuccess?: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setLocalNotice(undefined);
    setDismissedNotice(undefined);
    try {
      const result = await action();
      if (result !== false && mounted.current) onSuccess?.();
    } catch (failure) {
      if (mounted.current) setLocalNotice(failure instanceof Error && failure.message ? failure.message : error);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <SettingsPage title="Settings" onClose={onDone} footer={shownNotice &&
      <SettingsNotice notice={shownNotice} dismiss={() => setDismissedNotice(shownNotice)} />
    }>
      {isDemo ? (
        <SettingsGroup plain>
          <SettingsRow label="Demo workspace" accessibilityLabel="Demo workspace. Sample spaces only." icon="sparkles" secondary />
        </SettingsGroup>
      ) : (
        <SettingsGroup title="Your connection">
          {saved && connection ? (
            <>
              <SettingsRow label="Server" value={serverName(saved.lastReachedRoute ?? saved.serverURL)} />
              <SettingsDivider />
              <SettingsRow label="Status" value={status[connection.state]} />
              {connection.version && <>
                <SettingsDivider />
                <SettingsRow label="T3 Code" value={connection.version} />
              </>}
              <SettingsDivider />
              <SettingsRow label="Reconnect" icon="arrow.clockwise" disabled={busy || connection.state === "connecting"}
                onPress={() => { void run(connection.reconnect, "Couldn’t reconnect."); }} />
              <SettingsDivider />
              <SettingsRow label="Connection details" icon="network" onPress={connection.openDetails} />
            </>
          ) : connection ? (
            <SettingsRow label="Pair with your Mac" icon="network" onPress={connection.openDetails} />
          ) : (
            <SettingsRow label="No saved connection" secondary />
          )}
        </SettingsGroup>
      )}
      {!isDemo && connection?.reason && connection.state !== "connected" && (
        <Text style={[textStyle("callout"), { color: color.error[tone] }]}>{connection.reason}</Text>
      )}
      <SettingsGroup title="Appearance">
        <AppearancePicker />
      </SettingsGroup>
      <SettingsGroup title="Touch" note={touchNote}>
        <View style={styles.touch}><TouchSettingsRows /></View>
      </SettingsGroup>
      {!isDemo && (
        <SettingsGroup>
          <SettingsRow label="Notifications" icon="bell.badge" accessory="chevron.right" disabled={!notificationsAvailable}
            onPress={() => onOpen("/notifications")} testID="settings.notifications" />
          {notifications?.hasOtherMacs && <>
            <SettingsDivider />
            <SettingsRow label="Turn Off Notifications from Other Macs" destructive disabled={busy || notifications.busy}
              onPress={() => { void run(notifications.turnOffOtherMacs, "Couldn’t turn off notifications from other Macs."); }} />
          </>}
        </SettingsGroup>
      )}
      {internalHapticsToolsEnabled() && (
        <SettingsGroup title="Developer">
          <SettingsRow label="Developer menu" icon="hammer" accessory="chevron.right"
            onPress={() => onOpen("/settings/developer")} testID="settings.developerMenu" />
        </SettingsGroup>
      )}
      {!isDemo && (
        <SettingsGroup note="Explore sample spaces. Your saved connection and chats stay on this device.">
          <SettingsRow label="Try demo" icon="play.rectangle" disabled={busy || notifications?.busy} onPress={() => onChangeDemo(true)} testID="settings.tryDemo" />
        </SettingsGroup>
      )}
      <SettingsGroup title="About Botto" plain>
        <AboutBotto />
        <SettingsDivider />
        <SettingsRow label="Open-source licenses" accessory="chevron.right" onPress={() => onOpen("/settings/licenses")} />
      </SettingsGroup>
      {isDemo ? (
        <SettingsGroup note="Return to your own workspace.">
          <SettingsRow label="Leave demo" onPress={() => onChangeDemo(false)} testID="settings.leaveDemo" />
        </SettingsGroup>
      ) : saved && forget ? (
        <SettingsGroup note="Removes saved pairing details, drafts, cached spaces, and notification pairings from this device. Botto’s memory and spaces stay on the Mac.">
          <ForgetConnectionRow busy={busy || notifications?.busy === true}
            onConfirm={() => { void run(forget, "Couldn’t forget this connection.", onDone); }} />
        </SettingsGroup>
      ) : null}
    </SettingsPage>
  );
}

function serverName(address: string): string {
  try {
    return new URL(address).host || "Mac";
  } catch {
    return "Mac";
  }
}

const brandFaces = [
  { shape: "bot", swatch: "orange", size: 54, roll: -6 },
  { shape: "egg", swatch: "blue", size: 42, roll: 6 },
  { shape: "flame", swatch: "purple", size: 35, roll: -3 },
].map(({ shape, swatch, size, roll }) => ({
  look: chooseLook(undefined, { shape, texture: "flat", color: palette.find(({ id }) => id === swatch)!.hex }),
  size,
  roll,
}));

function AboutBotto() {
  const tone = useSettingsTone();
  const version = Constants.expoConfig?.version;
  return (
    <View style={styles.about}>
      <View style={styles.faces} accessible={false} accessibilityElementsHidden>
        {brandFaces.map(({ look, size, roll }) => (
          <View key={look.shape} style={{ transform: [{ rotate: `${roll}deg` }] }}>
            <BotAvatar look={look} size={size} />
          </View>
        ))}
      </View>
      <Text style={[textStyle("title2"), { color: color.ink[tone], textAlign: "center" }]}>Botto</Text>
      <Text style={[textStyle("callout"), { color: color.inkSecondary[tone], textAlign: "center" }]}>Big ideas. Little sidekicks.</Text>
      {version && <Text style={[textStyle("footnote"), { color: color.inkSecondary[tone] }]}>Version {version}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { paddingHorizontal: space[3] },
  about: { alignItems: "center", gap: space[2], padding: space[3] },
  faces: { flexDirection: "row", alignItems: "flex-end", gap: space[3] },
});
