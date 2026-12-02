import type { Bot, BotLook, BottoService } from "@botto/core/contract";
import { placeholderLook } from "@botto/core/domain";
import { color, radius } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Action } from "../bot/ui";
import { textStyle } from "../design/fonts";
import { BotAvatar } from "./index";
import { demoSampleCharacter } from "./demoSampleCharacter";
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
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.8}
          style={[styles.title, { color: color.ink[tone] }]}>Change look</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="avatar-editor-scroll">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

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
  const [reconnecting, setReconnecting] = useState(false);
  const operation = useRef<{ active: boolean; connected: boolean; saving: boolean; reconnecting: boolean; next?: BotLook }>(undefined);
  const look = preview ?? bot.look ?? placeholderLook;

  useLayoutEffect(() => {
    const current = { active: true, connected, saving: false, reconnecting: false, next: undefined as BotLook | undefined };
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

  async function reconnect() {
    const current = operation.current;
    if (!current?.active || current.connected || current.reconnecting) return;
    current.reconnecting = true;
    setReconnecting(true);
    setProblem(undefined);
    try {
      await service.connect();
    } catch (error) {
      if (current.active) setProblem(error instanceof Error ? error.message : "Couldn’t reconnect.");
    } finally {
      current.reconnecting = false;
      if (current.active) setReconnecting(false);
    }
  }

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
        <View style={styles.notice}>
          <Text accessibilityRole="alert" style={[textStyle("callout"), { color: color.inkSecondary[tone] }]}>
            Reconnect to change this look.
          </Text>
          <Action label={reconnecting ? "Connecting…" : "Reconnect"} disabled={reconnecting}
            onPress={() => { void reconnect(); }} />
        </View>
      )}
      {problem && (
        <View style={styles.notice}>
          <Text accessibilityRole="alert" style={[textStyle("callout"), { color: color.error[tone] }]}>{problem}</Text>
          <Action label="Dismiss message" onPress={() => setProblem(undefined)} />
        </View>
      )}
      <LookPicker look={look} onChange={(choice) => { void choose(choice); }} />
      {isDemo && <Action label="Try the sample character" onPress={() => {
        void choose({ ...look, shape: "custom", definition: demoSampleCharacter, origin: "chosen" });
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
  notice: { gap: 8 },
  preview: { height: 120, alignItems: "center", justifyContent: "center" },
  saving: { position: "absolute", top: 0, right: 0 },
});
