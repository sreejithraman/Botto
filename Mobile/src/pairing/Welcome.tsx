import { color } from "@botto/core/tokens";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { BottoGreeting, bottoTagline } from "../avatar/BottoGreeting";
import { SetupButton, SetupNotice, SetupPage, SetupText, useSetupTone } from "./setupUI";

export function Welcome({ retryMessage, olderSetup, onPair, onDemo, onRetry, onForget }: {
  retryMessage?: string;
  olderSetup: boolean;
  onPair: () => void;
  onDemo: () => void;
  onRetry: () => void;
  onForget: () => Promise<void>;
}) {
  const tone = useSetupTone();
  const [forgetting, setForgetting] = useState(false);
  const [forgetError, setForgetError] = useState(false);

  function confirmForget() {
    Alert.alert("Forget this connection?",
      "Saved pairing details and notifications will be removed from this device. Botto’s memory and spaces stay on the Mac.", [
        { text: "Cancel", style: "cancel" },
        { text: "Forget on this device", style: "destructive", onPress: async () => {
          setForgetting(true);
          setForgetError(false);
          try { await onForget(); }
          catch { setForgetError(true); }
          finally { setForgetting(false); }
        } },
      ]);
  }

  const forget = <SetupButton kind="destructive" label="Forget saved setup" disabled={forgetting} onPress={confirmForget} />;
  return (
    <SetupPage fill>
      <View style={styles.intro}>
        <BottoGreeting variant="welcome" />
        <SetupText kind="title3" tone="inkSecondary">{bottoTagline}</SetupText>
        <SetupText kind="callout" tone="inkSecondary" style={{ maxWidth: 300 }}>
          A companion that lives on your Mac and comes along in your pocket.
        </SetupText>
      </View>
      <View style={{ gap: 8 }}>
        {forgetError && <SetupNotice message="Couldn’t forget this setup. Try again." />}
        {retryMessage ? (
          <View style={[styles.recovery, { backgroundColor: color.surface[tone] }]} testID="saved-setup-recovery">
            <View style={{ flexDirection: "row", gap: 12 }}>
              <SymbolView name="lock.trianglebadge.exclamationmark" size={24} tintColor={color.error[tone]} />
              <View style={{ flex: 1, gap: 6 }}>
                <SetupText kind="headline" center={false}>Can’t open saved setup</SetupText>
                <SetupText kind="callout" center={false}>{retryMessage}</SetupText>
              </View>
            </View>
            <SetupButton kind="recovery" label="Retry saved setup" disabled={forgetting} onPress={onRetry} />
            {forget}
          </View>
        ) : (
          <>
            <SetupButton label="Pair with your Mac" disabled={forgetting} onPress={onPair} />
            {olderSetup && forget}
          </>
        )}
        <SetupButton kind="secondary" label="Explore the demo" disabled={forgetting} onPress={onDemo} />
      </View>
    </SetupPage>
  );
}

const styles = StyleSheet.create({
  intro: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 20, paddingTop: 32, paddingBottom: 48 },
  recovery: { borderRadius: 24, padding: 20, gap: 16 },
});
