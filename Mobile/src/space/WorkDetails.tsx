import type { Message } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import * as Clipboard from "expo-clipboard";
import { SymbolView } from "expo-symbols";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { ReplyText, type SpaceTone } from "./ReplyText";
import { readWorkDetails, splitWorkDetails } from "./workDetailsPayload";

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
      testID={`${system ? "message-details" : "work-details"}-${messages[0].id}`} onPress={onOpen}
      style={[styles.row, { backgroundColor: color.surface[tone] }]}>
      <SymbolView name={system ? "info.circle" : "wrench.and.screwdriver"} tintColor={color.inkSecondary[tone]} size={15} accessible={false} />
      <Text style={[styles.caption, styles.grow, { color: color.ink[tone] }]}>{label}{!system && ` · ${tools}`}</Text>
      {working && <ActivityIndicator size="small" color={color.inkSecondary[tone]} accessible={false} />}
      <SymbolView name="chevron.right" tintColor={color.inkSecondary[tone]} size={12} accessible={false} />
    </Pressable>
  );
}

type DetailRow =
  | { readonly kind: "tool"; readonly key: string; readonly message: Message; readonly preview: string; readonly open: boolean }
  | { readonly kind: "copy"; readonly key: string; readonly message: Message }
  | { readonly kind: "heading"; readonly key: string; readonly title: string }
  | { readonly kind: "content"; readonly key: string; readonly outputId: string; readonly text: string; readonly markdown: boolean };

function detailRows(
  entries: readonly { message: Message; details: ReturnType<typeof readWorkDetails> }[],
  expanded: ReadonlySet<string>,
): DetailRow[] {
  const rows: DetailRow[] = [];
  for (const { message, details } of entries) {
    const { id, text } = message;
    const needsDisclosure = message.role === "tool";
    const open = !needsDisclosure || expanded.has(id);
    if (needsDisclosure) {
      rows.push({ kind: "tool", key: JSON.stringify([id, "tool"]), message, open, preview: details.preview });
    }
    if (!open || !text) continue;
    rows.push({ kind: "copy", key: JSON.stringify([id, "copy"]), message });
    let part = 0;
    for (const [sectionIndex, section] of details.sections.entries()) {
      if (section.title) {
        rows.push({ kind: "heading", key: JSON.stringify([id, "heading", sectionIndex]), title: section.title });
      }
      const markdown = section.format === "markdown" && section.text.length <= 2048;
      for (const text of markdown ? [section.text] : splitWorkDetails(section.text)) {
        const outputId = `work-details-payload-${id}${part ? `-part-${part}` : ""}`;
        rows.push({ kind: "content", key: JSON.stringify([id, "part", part]), outputId, text, markdown });
        part++;
      }
    }
  }
  return rows;
}

export function WorkDetailsSheet({ messages, tone, close }: {
  messages: readonly Message[];
  tone: SpaceTone;
  close: () => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [copied, setCopied] = useState<{ id: string; text: string }>();
  const [copyError, setCopyError] = useState(false);
  const currentMessages = useRef<readonly Message[]>(undefined);
  useLayoutEffect(() => {
    currentMessages.current = messages;
    return () => { currentMessages.current = undefined; };
  }, [messages]);
  const tools = messages.filter(({ role }) => role === "tool");
  const title = messages.length === 1 && messages[0].role === "system" ? workTitle(messages[0]) : "Work details";
  const allExpanded = tools.every(({ id }) => expanded.has(id));
  const entries = useMemo(() => messages.map((message) => ({ message, details: readWorkDetails(message.text) })), [messages]);
  const rows = useMemo(() => detailRows(entries, expanded), [entries, expanded]);
  const ink = { color: color.ink[tone] };
  const secondary = { color: color.inkSecondary[tone] };
  const action = { color: color.action[tone] };
  const line = { borderColor: color.lineSubtle[tone] };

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
      const didCopy = await Clipboard.setStringAsync(message.text);
      if (!currentMessages.current) return;
      setCopyError(!didCopy);
      if (didCopy) {
        setCopied({ id: message.id, text: message.text });
        AccessibilityInfo.announceForAccessibility("Copied work details.");
      }
    } catch {
      if (currentMessages.current) setCopyError(true);
    }
  }

  function renderDetail({ item }: { item: DetailRow }) {
    switch (item.kind) {
      case "tool": {
        const name = workTitle(item.message);
        return (
          <View style={[styles.item, line]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: item.open }}
              accessibilityLabel={`${item.open ? "Collapse" : "Expand"} ${name}`}
              onPress={() => toggle(item.message.id)} style={styles.itemButton}>
              <Text style={[styles.heading, styles.grow, ink]}>{name}</Text>
              <SymbolView name={item.open ? "chevron.down" : "chevron.right"}
                tintColor={color.inkSecondary[tone]} size={12} accessible={false} />
            </Pressable>
            {!item.open && item.preview !== "" && <Text numberOfLines={3} style={[styles.body, secondary]}>{item.preview}</Text>}
          </View>
        );
      }
      case "copy": {
        const label = copied?.id === item.message.id && copied.text === item.message.text ? "Copied" : "Copy original";
        return (
          <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${workTitle(item.message)}`}
            testID={`work-details-copy-${item.message.id}`}
            onPress={() => void copy(item.message)} style={styles.copy}>
            <SymbolView name="doc.on.doc" tintColor={color.action[tone]} size={15} accessible={false} />
            <Text style={[styles.caption, action]}>{label}</Text>
          </Pressable>
        );
      }
      case "heading":
        return <Text accessibilityRole="header" style={[styles.sectionHeading, secondary]}>{item.title}</Text>;
      case "content":
        return item.markdown ? (
          <View testID={item.outputId} style={styles.markdown}>
            <ReplyText message={{ id: item.outputId, text: item.text, role: "assistant", attachments: [] }}
              streaming={false} ambiguous={false} tone={tone} />
          </View>
        ) : (
          <Text selectable testID={item.outputId} style={[styles.raw, ink, { backgroundColor: color.surface[tone] }]}>
            {item.text.replace(/\r?\n$/u, "") || " "}
          </Text>
        );
    }
  }

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={close}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: color.paper[tone] }]} testID="work-details-sheet">
        <View style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={[styles.toolbar, line]}>
            <Text accessibilityRole="header" style={[styles.heading, styles.grow, ink]}>{title}</Text>
            <Pressable accessibilityRole="button" testID="work-details-done" onPress={close} style={styles.tap}>
              <Text style={[styles.caption, action]}>Done</Text>
            </Pressable>
          </View>
          <FlatList data={rows} renderItem={renderDetail} contentContainerStyle={styles.content}
            ListHeaderComponent={(
              <>
                {tools.length > 0 && (
                  <Pressable accessibilityRole="button" style={styles.tap}
                    onPress={() => setExpanded(new Set(allExpanded ? [] : tools.map(({ id }) => id)))}>
                    <Text style={[styles.caption, action]}>{allExpanded ? "Collapse all" : "Expand all"}</Text>
                  </Pressable>
                )}
                {copyError && <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>Couldn’t copy work details.</Text>}
              </>
            )} />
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
  raw: { ...textStyle("callout"), fontFamily: "Menlo", paddingHorizontal: space[3] },
  markdown: { paddingHorizontal: space[3] },
  sectionHeading: { ...textStyle("caption"), fontWeight: "600", marginVertical: space[2] },
  sheet: { flex: 1 },
  toolbar: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, alignItems: "center", paddingHorizontal: space[5], gap: space[3] },
  tap: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[5] },
  item: { paddingVertical: space[2], borderTopWidth: StyleSheet.hairlineWidth, marginTop: space[2] },
  itemButton: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
  copy: { minHeight: 44, flexDirection: "row", gap: space[2], alignItems: "center", alignSelf: "flex-start" },
});
