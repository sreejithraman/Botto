import { color, space } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { textStyle } from "../../design/fonts";
import type { PendingAttachment, StagedAttachment } from "./AttachmentImports";

type Tone = "light" | "dark";

export function AttachmentTiles({ ready, pending, locked, tone, needsReattachment, onRemove, onCancel, onCancelAll }: {
  ready: readonly StagedAttachment[];
  pending: readonly PendingAttachment[];
  locked: boolean;
  tone: Tone;
  needsReattachment: (attachment: StagedAttachment) => boolean;
  onRemove: (path: string) => void;
  onCancel: (id: number) => void;
  onCancelAll: () => void;
}) {
  if (!ready.length && !pending.length) return null;
  return (
    <View style={styles.row}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.tiles}>
        {ready.map((item) => (
          <Tile key={item.file.path} name={item.file.name} mimeType={item.file.mimeType} thumbnail={item.thumbnail} tone={tone}
            unavailable={needsReattachment(item)} onAction={locked ? undefined : () => onRemove(item.file.path)} />
        ))}
        {pending.map(({ id, name, thumbnail, phase, mimeType }) => (
          <Tile key={id} name={name} thumbnail={thumbnail} mimeType={mimeType} phase={phase} tone={tone}
            onAction={phase === "Cancelling" ? undefined : () => onCancel(id)} />
        ))}
      </ScrollView>
      {pending.length > 1 && (
        <Pressable testID="composer-cancel-attachment" accessibilityRole="button" onPress={onCancelAll} style={styles.cancelAll}>
          <Text style={[styles.caption, { color: color.action[tone] }]}>Cancel All</Text>
        </Pressable>
      )}
    </View>
  );
}

function Tile({ name, mimeType, thumbnail, phase, unavailable, tone, onAction }: {
  name: string;
  mimeType: string;
  thumbnail?: string;
  phase?: PendingAttachment["phase"];
  unavailable?: boolean;
  tone: Tone;
  onAction?: () => void;
}) {
  return (
    <View style={styles.tile}>
      <View accessible accessibilityLabel={name} accessibilityState={{ busy: Boolean(phase) }}
        accessibilityValue={{ text: phase ?? (unavailable ? "Attach again" : "Attached") }}
        testID={phase ? "composer-pending-attachment" : "composer-attachment"}
        style={[styles.face, { backgroundColor: color.surface[tone] }, unavailable && styles.unavailable]}>
        {thumbnail ? <Image accessible={false} source={{ uri: thumbnail }} style={StyleSheet.absoluteFill} /> : (
          <View style={[styles.named, phase && styles.pendingName]}>
            {!phase && <SymbolView accessible={false} name={mimeType.startsWith("image/") ? "photo" : "doc"}
              size={18} tintColor={color.inkSecondary[tone]} />}
            <Text numberOfLines={phase ? 1 : 2} ellipsizeMode="middle"
              style={[styles.filename, { color: color.inkSecondary[tone] }]}>{name}</Text>
          </View>
        )}
        {phase && (
          <View accessible={false} style={[styles.progress, thumbnail && styles.scrim]}>
            <ActivityIndicator color={thumbnail ? "white" : color.action[tone]} />
          </View>
        )}
      </View>
      {onAction && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${phase ? "Cancel" : "Remove"} ${name}`}
          onPress={onAction} style={styles.remove}>
          <View style={styles.removeGlyph}><SymbolView accessible={false} name="xmark" size={10} tintColor="white" /></View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[1], marginBottom: space[2] },
  tiles: { gap: space[2] },
  tile: { width: 76, height: 76 },
  face: { flex: 1, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  unavailable: { opacity: 0.6 },
  named: { alignItems: "center", gap: space[1], paddingHorizontal: space[1], paddingTop: space[2] },
  pendingName: { marginTop: "auto", paddingBottom: space[1] },
  caption: textStyle("footnote"),
  filename: { ...textStyle("caption"), textAlign: "center" },
  cancelAll: { minHeight: 44, justifyContent: "center", paddingHorizontal: space[2] },
  progress: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  scrim: { backgroundColor: "#0005" },
  remove: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "flex-end", padding: 3 },
  removeGlyph: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#000a", alignItems: "center", justifyContent: "center" },
});
