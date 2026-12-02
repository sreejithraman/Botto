import type { QueuedMessage } from "@botto/core/contract";
import { repeatedIds } from "@botto/core/presentation";
import { color, radius, space } from "@botto/core/tokens";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { textStyle } from "../design/fonts";

export interface QueuedEdit {
  readonly message: QueuedMessage;
  readonly text: string;
  readonly uncertain?: boolean;
}

interface Props {
  readonly messages: readonly QueuedMessage[];
  readonly editing?: QueuedEdit;
  readonly connected: boolean;
  readonly busy: boolean;
  readonly tone: "light" | "dark";
  readonly onEdit: (message: QueuedMessage) => void;
  readonly onChange: (text: string) => void;
  readonly onCancel: () => void;
  readonly onKeep: () => void;
  readonly onSave: () => void;
}

export function QueuedMessages({ messages, editing, connected, busy, tone, onEdit, onChange, onCancel, onKeep, onSave }: Props) {
  const [showAll, setShowAll] = useState(false);
  const ink = { color: color.ink[tone] };
  const secondary = { color: color.inkSecondary[tone] };
  const action = { color: color.action[tone] };
  const repeated = repeatedIds(messages);
  const editable = (message: QueuedMessage) => message.canEdit && !message.isSteering && !repeated.has(message.id);
  const current = editing && messages.find(({ id }) => id === editing.message.id);
  const canSave = current && editable(current) && current.text === editing?.message.text;
  const title = !connected || canSave ? "Edit queued message" : current ? "Queue changed" : "Message has left the queue";
  const editingID = editing?.message.id;
  useEffect(() => {
    if (editingID && connected && !busy && !canSave) AccessibilityInfo.announceForAccessibility(title);
  }, [editingID, connected, busy, canSave, title]);
  if (!editing && !messages.length) return null;

  if (editing) {
    const text = editing.text.trim();
    return (
      <View style={[styles.card, { backgroundColor: color.surface[tone] }]}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.title, ink]}>{title}</Text>
        <TextInput accessibilityLabel="Queued message text" multiline editable={!busy} value={editing.text}
          onChangeText={onChange} style={[styles.editor, ink, { backgroundColor: color.raised[tone] }]} />
        <View style={styles.actions}>
          <Action label="Cancel" style={action} onPress={onCancel} disabled={busy} />
          <Action label="Keep as draft" style={action} onPress={onKeep} disabled={busy || !text} />
          <Action label="Save" style={action} onPress={onSave}
            disabled={busy || editing.uncertain || !text || text === editing.message.text || (connected && !canSave)} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: color.surface[tone] }]}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.title, ink]}>Queued · {messages.length}</Text>
        {messages.length > 2 && <Action label={showAll ? "Show less" : "Show all"} style={action} onPress={() => setShowAll(!showAll)} />}
      </View>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {(showAll ? messages : messages.slice(0, 2)).map((message, index) => (
          <View key={repeated.has(message.id) ? `${message.id}:${index}` : message.id} style={styles.row}>
            <View style={styles.summary}>
              <Text style={[styles.body, ink]} numberOfLines={3}>{message.text}</Text>
              {message.isSteering && <Text style={[styles.caption, secondary]}>Joining the current reply</Text>}
            </View>
            {editable(message) && <Action label="Edit" accessibilityLabel={`Edit queued message ${index + 1}`}
              style={action} disabled={busy} onPress={() => onEdit(message)} />}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Action({ label, style, onPress, disabled, accessibilityLabel = label }: {
  readonly label: string;
  readonly style: { readonly color: string };
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={onPress}
      style={[styles.action, disabled && styles.disabled]}>
      <Text style={[styles.caption, style]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, marginBottom: space[2], paddingHorizontal: space[3], paddingVertical: space[2] },
  list: { maxHeight: 168 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  summary: { flex: 1, paddingVertical: space[1] },
  title: textStyle("headline"),
  body: textStyle("body"),
  caption: textStyle("callout"),
  editor: { ...textStyle("body"), borderRadius: radius.card, minHeight: 44, maxHeight: 120, marginTop: space[2], padding: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: space[1] },
  disabled: { opacity: 0.5 },
});
