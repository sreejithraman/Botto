import type { Bot, BotLook, BottoService } from "@botto/core/contract";
import { placeholderLook } from "@botto/core/domain";
import { color, radius } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import type { AvatarDefinition } from "open-bot-avatar";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Action } from "../bot/ui";
import { textStyle } from "../design/fonts";
import { BotAvatar } from "./index";
import { LookPicker, lookSummary } from "./LookPicker";

export function LookEditorPage({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]} onAccessibilityEscape={onBack}>
      <View style={styles.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="avatar-back" onPress={onBack}
          style={({ pressed }) => [styles.back, { backgroundColor: pressed ? color.surfaceStrong[tone] : color.surface[tone] }]}>
          <SymbolView name="chevron.left" tintColor={color.ink[tone]} size={18} accessible={false} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.title, { color: color.ink[tone] }]}>Change look</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="avatar-editor-scroll">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

// The custom Cat from the SwiftUI demo. It deliberately differs from the catalog Cat.
const sampleCharacter: AvatarDefinition = {
  version: 1, id: "cat", name: "Cat",
  body: { path: "M18 30 L18 14 Q18 10 24 14 L34 24 L66 24 L76 14 Q82 10 82 18 L82 72 Q82 86 68 86 L32 86 Q18 86 18 72 Z" },
  eyes: { x: 50, y: 48, spacing: 16, scale: 1 },
};

export function LookEditor({ service, bot, connected, isDemo }: {
  service: BottoService;
  bot: Bot;
  connected: boolean;
  isDemo: boolean;
}) {
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  const [preview, setPreview] = useState<BotLook>();
  const [problem, setProblem] = useState<string>();
  const [requestedConnection, setRequestedConnection] = useState(false);
  const operation = useRef<{ active: boolean; connected: boolean; saving: boolean; next?: BotLook }>(undefined);
  const look = preview ?? bot.look ?? placeholderLook;

  useLayoutEffect(() => {
    const current = { active: true, connected, saving: false, next: undefined as BotLook | undefined };
    operation.current = current;
    const stop = service.subscribe((event) => {
      if (event.type === "connection") {
        current.connected = event.connection.state === "connected";
        if (current.connected) setRequestedConnection(false);
        else current.next = undefined;
      }
      if (event.type === "bot" && event.bot?.id !== bot.id) {
        current.active = false;
        current.next = undefined;
      }
    });
    return () => {
      current.active = false;
      stop();
    };
  }, [service, bot.id]);

  useLayoutEffect(() => {
    if (operation.current) operation.current.connected = connected;
    if (connected) setRequestedConnection(false);
  }, [connected]);

  async function choose(next: BotLook) {
    const current = operation.current;
    if (!current?.active) return;
    setProblem(undefined);
    if (!current.connected) {
      setRequestedConnection(true);
      return;
    }
    setPreview(next);
    if (current.saving) {
      current.next = next;
      return;
    }
    current.saving = true;
    try {
      let choice: BotLook | undefined = next;
      while (choice && current.active && current.connected) {
        await service.setLook(choice);
        choice = current.next;
        current.next = undefined;
      }
    } catch (error) {
      if (current.active) {
        setProblem(error instanceof Error ? error.message : "Couldn’t save this look.");
        if (!current.connected) setRequestedConnection(true);
      }
    } finally {
      current.saving = false;
      current.next = undefined;
      if (current.active) setPreview(undefined);
    }
  }

  return (
    <>
      <View style={styles.preview} testID="botto-look-preview">
        <BotAvatar look={look} size={110} motion="live" accessibilityLabel={`Preview of ${bot.name}’s look: ${lookSummary(look)}`} />
        {preview && <ActivityIndicator style={styles.saving} accessibilityLabel="Saving look" color={color.action[tone]} />}
      </View>
      {requestedConnection && !connected && (
        <Text accessibilityRole="alert" style={[textStyle("callout"), { color: color.inkSecondary[tone] }]}>
          Reconnect to change this look.
        </Text>
      )}
      {problem && (
        <Text accessibilityRole="alert" style={[textStyle("callout"), { color: color.error[tone] }]}>{problem}</Text>
      )}
      <LookPicker look={look} onChange={(choice) => { void choose(choice); }} />
      {isDemo && <Action label="Try the sample character" onPress={() => {
        void choose({ ...look, shape: "custom", definition: sampleCharacter, origin: "chosen" });
      }} />}
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  navigation: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: 16 },
  back: { width: 44, height: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  title: { ...textStyle("title3"), flex: 1, marginRight: 44, paddingVertical: 8, textAlign: "center" },
  content: { alignSelf: "center", width: "100%", maxWidth: 560, padding: 24, gap: 20 },
  preview: { height: 120, alignItems: "center", justifyContent: "center" },
  saving: { position: "absolute", top: 0, right: 0 },
});
