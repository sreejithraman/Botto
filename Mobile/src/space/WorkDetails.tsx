import type { Message } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import * as Clipboard from "expo-clipboard";
import { SymbolView } from "expo-symbols";
import { useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import type { SpaceTone } from "./ReplyText";

const workTitle = (message: Message) => message.toolName ?? "Work details";

export function WorkDetailsRow({ messages, working, tone, onOpen }: {
  messages: readonly Message[];
  working: boolean;
  tone: SpaceTone;
  onOpen: () => void;
}) {
  const tools = `${messages.length} ${messages.length === 1 ? "tool" : "tools"}`;
  const system = messages[0].role === "system";
  const label = system ? workTitle(messages[0]) : "Work details";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={system ? label : `${label}, ${tools}${working ? ", Working" : ""}`}
      testID={`work-details-${messages[0].id}`} onPress={onOpen}
      style={[styles.row, { backgroundColor: color.surface[tone] }]}>
      <SymbolView name="wrench.and.screwdriver" tintColor={color.inkSecondary[tone]} size={15} accessible={false} />
      <Text style={[styles.caption, styles.grow, { color: color.ink[tone] }]}>{label}{!system && ` · ${tools}`}</Text>
      {working && <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>Working…</Text>}
      <SymbolView name="chevron.right" tintColor={color.inkSecondary[tone]} size={12} accessible={false} />
    </Pressable>
  );
}

export function WorkDetailsSheet({ messages, tone, close }: {
  messages: readonly Message[];
  tone: SpaceTone;
  close: () => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [copyError, setCopyError] = useState(false);
  const currentMessages = useRef<readonly Message[]>(undefined);
  useLayoutEffect(() => {
    currentMessages.current = messages;
    return () => { currentMessages.current = undefined; };
  }, [messages]);
  const tools = messages.filter(({ role }) => role === "tool");
  const title = messages.length === 1 && messages[0].role === "system" ? workTitle(messages[0]) : "Work details";
  const allExpanded = tools.every(({ id }) => expanded.has(id));

  function toggle(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copy(message: Message) {
    if (!currentMessages.current?.some(({ id, text }) => id === message.id && text === message.text)) return;
    try {
      const copied = await Clipboard.setStringAsync(message.text);
      if (!currentMessages.current) return;
      setCopyError(!copied);
      if (copied) AccessibilityInfo.announceForAccessibility("Copied work details.");
    } catch {
      if (currentMessages.current) setCopyError(true);
    }
  }

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={close}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: color.paper[tone] }]} testID="work-details-sheet">
        <View style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={[styles.toolbar, { borderColor: color.lineSubtle[tone] }]}>
            <Text accessibilityRole="header" style={[styles.heading, styles.grow, { color: color.ink[tone] }]}>{title}</Text>
            <Pressable accessibilityRole="button" testID="work-details-done" onPress={close} style={styles.tap}>
              <Text style={[styles.caption, { color: color.action[tone] }]}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {tools.length > 0 && (
              <Pressable accessibilityRole="button" style={styles.tap}
                onPress={() => setExpanded(new Set(allExpanded ? [] : tools.map(({ id }) => id)))}>
                <Text style={[styles.caption, { color: color.action[tone] }]}>{allExpanded ? "Collapse all" : "Expand all"}</Text>
              </Pressable>
            )}
            {copyError && <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>Couldn’t copy work details.</Text>}
            {messages.map((message) => {
              const isTool = message.role === "tool";
              const isOpen = !isTool || expanded.has(message.id);
              return (
                <View key={message.id} style={[styles.item, { borderColor: color.lineSubtle[tone] }]}>
                  {isTool && (
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={`${isOpen ? "Collapse" : "Expand"} ${workTitle(message)}`}
                      onPress={() => toggle(message.id)} style={styles.itemButton}>
                      <Text style={[styles.heading, styles.grow, { color: color.ink[tone] }]}>{workTitle(message)}</Text>
                      <SymbolView name={isOpen ? "chevron.down" : "chevron.right"} tintColor={color.inkSecondary[tone]} size={12} accessible={false} />
                    </Pressable>
                  )}
                  {message.text !== "" && (isOpen ? (
                    <View style={[styles.payload, { backgroundColor: color.surface[tone] }]}>
                      <Text selectable testID={`work-details-payload-${message.id}`}
                        style={[styles.raw, { color: color.ink[tone] }]}>{message.text}</Text>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Copy ${workTitle(message)}`}
                        testID={`work-details-copy-${message.id}`} onPress={() => void copy(message)} style={styles.tap}>
                        <Text style={[styles.caption, { color: color.action[tone] }]}>Copy original</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text numberOfLines={3} style={[styles.body, { color: color.inkSecondary[tone] }]}>{message.text.trimStart().slice(0, 240)}</Text>
                  ))}
                </View>
              );
            })}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44, borderRadius: radius.small, paddingHorizontal: space[3] },
  grow: { flex: 1 },
  caption: textStyle("caption"),
  heading: textStyle("headline"),
  body: textStyle("body"),
  raw: { ...textStyle("callout"), fontFamily: "Menlo" },
  sheet: { flex: 1 },
  toolbar: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, alignItems: "center", paddingHorizontal: space[5], gap: space[3] },
  tap: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[5] },
  item: { paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth },
  itemButton: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
  payload: { borderRadius: radius.small, padding: space[3] },
});
