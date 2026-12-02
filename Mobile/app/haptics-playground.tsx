import { BottomSheet, Button, Group, Host, Text as NativeText, VStack } from "@expo/ui/swift-ui";
import { accessibilityIdentifier, font, onAppear, padding, presentationDetents, presentationDragIndicator } from "@expo/ui/swift-ui/modifiers";
import { color, radius, space } from "@botto/core/tokens";
import { chooseLook } from "@botto/core/domain";
import { Redirect, Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BotAvatar, idleAvatar, type AvatarPresentation, type BotActivity } from "../src/avatar";
import { textStyle } from "../src/design/fonts";
import { internalHapticsToolsEnabled } from "../src/haptics/internalTools";
import { createHapticPresentation, haptics, type HapticEvent } from "../src/haptics";
import { TouchSettingsRows } from "../src/haptics/TouchSettingsRows";

const vocabulary: Record<HapticEvent, string> = {
  selection: "Selection",
  avatarSelection: "Avatar shape",
  accepted: "Action accepted",
  surface: "Sheet opening",
  attention: "Needs you",
  replyFinished: "Reply finished",
  celebration: "Celebration",
  stopped: "Work stopped",
  warning: "Needs care",
  error: "Action failed",
  streaming: "Streaming tick",
};
const events = Object.keys(vocabulary) as HapticEvent[];
const activities: Partial<Record<HapticEvent, BotActivity>> = {
  attention: "needsYou",
  replyFinished: "succeeded",
  celebration: "succeeded",
  error: "failed",
  streaming: "replying",
};
const milo = chooseLook(undefined, { shape: "bot", color: "#8b5cf6", texture: "flat" });

export default function HapticsPlaygroundRoute() {
  return internalHapticsToolsEnabled() ? <HapticsPlayground /> : <Redirect href="/" />;
}

function HapticsPlayground() {
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  const router = useRouter();
  const [audition, setAudition] = useState<{ event: HapticEvent; presentation: AvatarPresentation }>();

  useFocusEffect(useCallback(() => () => { haptics.cancel(); }, []));

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[textStyle("largeTitle"), { color: color.ink[tone] }]}>
            Haptics playground
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.button}
            onPress={() => { if (router.canGoBack()) router.back(); else router.replace("/"); }}
          >
            <Text style={[textStyle("body"), { color: color.action[tone] }]}>Done</Text>
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: color.surface[tone] }]}>
          <TouchSettingsRows />
          <Text style={[textStyle("footnote"), { color: color.inkSecondary[tone] }]}>
            Use a physical iPhone to compare the feel. These controls use your app preferences.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: color.surface[tone] }]}>
          <View style={styles.face}>
            <BotAvatar look={milo} size={88} motion="live" presentation={audition?.presentation ?? idleAvatar}
              accessibilityLabel={audition ? `Milo, ${vocabulary[audition.event]}` : "Milo, Ready"} />
          </View>
          <SampleSheet />
        </View>

        <View style={styles.vocabulary}>
          <Text accessibilityRole="header" style={[textStyle("headline"), { color: color.ink[tone] }]}>
            Vocabulary
          </Text>
          {events.map((event) => (
            <Pressable
              key={event}
              accessibilityRole="button"
              testID={`haptics.preview.${event}`}
              onPress={() => {
                setAudition({ event, presentation: { activity: activities[event] ?? "idle", enteredAt: Date.now() } });
                haptics.play(event);
              }}
              style={[styles.row, { backgroundColor: color.surface[tone] }]}
            >
              <Text style={[textStyle("body"), { color: color.ink[tone] }]}>{vocabulary[event]}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SampleSheet() {
  const [presentation, setPresentation] = useState<ReturnType<typeof createHapticPresentation> | null>(null);

  function dismiss() {
    presentation?.retire();
    setPresentation(null);
  }

  return (
    <Host matchContents>
      <BottomSheet
        anchor={
          <Button
            label="Open sample sheet"
            modifiers={[accessibilityIdentifier("haptics.openSheet")]}
            onPress={() => setPresentation(createHapticPresentation(() => haptics.play("surface")))}
          />
        }
        isPresented={presentation !== null}
        onIsPresentedChange={(shown) => { if (!shown) dismiss(); }}
      >
        {presentation && (
          <Group modifiers={[
            presentationDetents(["medium", "large"]),
            presentationDragIndicator("visible"),
            onAppear(() => presentation.appear(AppState.currentState === "active")),
          ]}>
            <VStack alignment="leading" spacing={space[4]} modifiers={[padding({ all: space[5] })]}>
              <NativeText modifiers={[font({ textStyle: "title2", weight: "semibold" })]}>Sample sheet</NativeText>
              <NativeText>Compare the opening in Subtle and Playful, then drag between the two heights.</NativeText>
              <Button label="Done" onPress={dismiss} />
            </VStack>
          </Group>
        )}
      </BottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: space[5], gap: space[4], width: "100%", maxWidth: 640, alignSelf: "center" },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: space[3] },
  button: { minHeight: 44, justifyContent: "center" },
  card: { padding: space[4], gap: space[2], borderRadius: radius.card },
  face: { minHeight: 128, alignItems: "center", justifyContent: "center" },
  vocabulary: { gap: space[2] },
  row: { minHeight: 44, justifyContent: "center", paddingHorizontal: space[4], borderRadius: radius.card },
});
