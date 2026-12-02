import { color } from "@botto/core/tokens";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { BotAvatar } from "../avatar";
import { welcomeFaces } from "./brand";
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
  const [japanese, setJapanese] = useState(false);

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
        <Pressable accessibilityRole="button" accessibilityLabel="Botto"
          accessibilityHint={japanese ? "Show the English name" : "Show the Japanese name"}
          accessibilityValue={{ text: japanese ? "ボット" : "Botto" }}
          style={{ gap: 22 }} onPress={() => setJapanese((value) => !value)}>
          <View style={styles.faces}>
            {welcomeFaces.map((face) => (
              <View key={face.shape} style={{ transform: [{ rotate: face.rotation }] }}>
                <BotAvatar size={face.size} look={face.look} motion="still" />
              </View>
            ))}
          </View>
          <SetupText kind="largeTitle">{japanese ? "ボット" : "Botto"}</SetupText>
        </Pressable>
        <SetupText kind="title3" tone="inkSecondary">Big ideas. Little sidekicks.</SetupText>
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
  faces: { minHeight: 132, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 17 },
  recovery: { borderRadius: 24, padding: 20, gap: 16 },
});
