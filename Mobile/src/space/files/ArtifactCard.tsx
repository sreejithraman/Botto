import type { Attachment } from "@botto/core/contract";
import { kindLabels, previewKind, safeArtifactFilename } from "@botto/core/presentation";
import { color, radius, space } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { textStyle } from "../../design/fonts";
import type { SpaceTone } from "../ReplyText";

export function ArtifactCard({ file, tone, outgoing, onOpen }: {
  file: Attachment;
  tone: SpaceTone;
  outgoing: boolean;
  onOpen?: () => void;
}) {
  const name = safeArtifactFilename(file.name);
  const kind = previewKind(name, file.mimeType);
  const ink = outgoing ? color.onOutgoing[tone] : color.ink[tone];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}`}
      accessibilityHint="Preview, save, or share this file."
      disabled={!onOpen} onPress={onOpen} style={({ pressed }) => [
        styles.card, { backgroundColor: outgoing ? "rgba(255,255,255,0.10)" : color.surface[tone] },
        pressed && styles.pressed,
      ]}>
      <SymbolView name={kind === "image" ? "photo" : "doc"} size={20} tintColor={ink} accessible={false} />
      <View style={styles.description}>
        <Text style={[styles.name, { color: ink }]}>{name}</Text>
        <Text style={[styles.kind, { color: outgoing ? ink : color.inkSecondary[tone] }]}>{kindLabels[kind]}</Text>
      </View>
      <SymbolView name="arrow.up.right" size={12} tintColor={ink} accessible={false} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row", alignItems: "flex-start", padding: space[3], gap: space[2],
    borderRadius: radius.medium, minHeight: 44,
  },
  description: { flex: 1, gap: 3 },
  name: textStyle("callout"),
  kind: textStyle("caption"),
  pressed: { opacity: 0.7 },
});
