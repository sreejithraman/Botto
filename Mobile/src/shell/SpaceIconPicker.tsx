import type { Space, SpaceIcon as Icon } from "@botto/core/contract";
import { displayTitle, maxSpaceIconPromptLength, spaceGlyphs, spaceTileColors, type SpaceTileColor } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";
import { useTone } from "./ShellControls";
import { SpaceIcon } from "./SpaceIcon";
import type { IconChange } from "./spaceIconChanges";
import { spaceIconPresentation } from "./spaceIconPresentation";

const swatchGroups = [spaceTileColors.slice(0, 4), spaceTileColors.slice(4)];

interface PickerProps {
  readonly item: Space;
  readonly botName: string;
  readonly onClose: () => void;
}

export function SpaceIconSheet(props: PickerProps) {
  const tone = useTone();
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: color.paper[tone] }]}>
        <SpaceIconPicker {...props} />
      </SafeAreaView>
    </Modal>
  );
}

export function SpaceIconPicker({ item, botName, onClose }: PickerProps) {
  const tone = useTone();
  const { iconChanges } = useShell();
  const operation = useSyncExternalStore(iconChanges.subscribe, () => iconChanges.current(item.id));
  const pending = operation?.state === "pending";
  const drawing = pending && operation.change.kind === "draw";
  const pendingDraw = operation?.change.kind === "draw" ? operation.change : undefined;
  const [letterColor, setLetterColor] = useState<SpaceTileColor["hex"]>();
  const [descriptionOpen, setDescriptionOpen] = useState<boolean>();
  const [descriptionDraft, setDescriptionDraft] = useState<string>();
  const describing = descriptionOpen ?? (pendingDraw?.description !== undefined);
  const description = descriptionDraft ?? pendingDraw?.description ?? "";
  const drawDisabled = pending || item.isDrawingIcon === true;
  const stagedColor = letterColor ?? pendingDraw?.stagedColor;
  const { icon, tile } = spaceIconPresentation(item, stagedColor);
  const savedSVG = icon?.svg;
  const savedColor = icon?.color;
  useEffect(() => setLetterColor(undefined), [savedSVG, savedColor, icon?.origin]);

  function save(choice: Icon | null) {
    run({ kind: "save", icon: choice });
  }

  function run(change: IconChange) {
    if (pending) return;
    if (change.kind === "draw") {
      if (drawDisabled) return;
      setDescriptionOpen(undefined);
      setDescriptionDraft(undefined);
    }
    void iconChanges.run(item.id, change);
  }

  function submitDescription() {
    run({ kind: "draw", description: description.trim(), stagedColor });
  }

  function retry(change: IconChange) {
    if (change.kind === "save") run(change);
    else if (change.description !== undefined) submitDescription();
    else run({ kind: "draw", stagedColor });
  }

  function dismissProblem() {
    if (pendingDraw?.description !== undefined) {
      setDescriptionOpen(describing);
      setDescriptionDraft(description);
    }
    iconChanges.dismiss(item.id);
  }

  function pickColor(hex: SpaceTileColor["hex"]) {
    if (pending) return;
    if (!icon) setLetterColor(hex);
    else if (icon.color.toUpperCase() !== hex) save({ svg: icon.svg, color: hex, origin: "chosen" });
  }

  const ink = { color: color.ink[tone] };
  const secondary = { color: color.inkSecondary[tone] };
  const action = { color: color.action[tone] };
  const selectedStyle = { borderColor: color.action[tone], backgroundColor: color.selection[tone] };
  const iconStatus = drawing ? `${botName} is drawing a new icon…` :
    pending ? "Saving…" : item.isDrawingIcon ? `${botName} is drawing an icon…` :
    icon?.origin === "chosen" ? "Chosen by you" :
    icon?.origin === "auto" ? `Drawn by ${botName}` : "Shows its first letter";
  return (
    <View testID="space-icon-picker" accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.sheet}>
      <View style={[styles.toolbar, { borderColor: color.lineSubtle[tone] }]}>
        <Text accessibilityRole="header" style={[styles.heading, ink]}>Change icon</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.tap}>
          <Text style={[styles.heading, action]}>Done</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.preview}>
          <SpaceIcon space={item} size={48} drawing={drawing || item.isDrawingIcon === true} letterColor={stagedColor} />
          <View style={styles.previewWords}>
            <Text style={[styles.heading, ink]}>{displayTitle(item)}</Text>
            <Text style={[styles.caption, secondary]}>{iconStatus}</Text>
          </View>
          {pending && !drawing && <ActivityIndicator accessibilityLabel="Saving icon" color={color.action[tone]} />}
        </View>
        <View style={styles.grid}>
          <Pressable accessibilityRole="button" disabled={drawDisabled}
            onPress={() => run({ kind: "draw", stagedColor })} style={styles.tap}>
            <Text style={[styles.heading, action]}>Redraw</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: describing }} disabled={drawDisabled}
            onPress={() => setDescriptionOpen(!describing)} style={styles.tap}>
            <Text style={[styles.heading, action]}>Describe it…</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={pending} onPress={() => save(null)} style={styles.tap}>
            <Text style={[styles.heading, action]}>Use first letter</Text>
          </Pressable>
        </View>
        {describing && (
          <View style={styles.description}>
            <TextInput accessibilityLabel="Describe the icon" placeholder="A few words, like “a red bicycle”"
              placeholderTextColor={color.inkTertiary[tone]} autoFocus={descriptionOpen === true}
              value={description} onChangeText={setDescriptionDraft} editable={!drawDisabled}
              maxLength={maxSpaceIconPromptLength} returnKeyType="done" onSubmitEditing={submitDescription}
              style={[styles.descriptionInput, ink, { backgroundColor: color.surface[tone] }]} />
            <Pressable accessibilityRole="button" disabled={drawDisabled} onPress={submitDescription} style={styles.tap}>
              <Text style={[styles.heading, action]}>Draw</Text>
            </Pressable>
          </View>
        )}
        {operation?.state === "failed" && (
          <View>
            <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>{operation.message}</Text>
            <View style={styles.grid}>
              {operation.retryable && (
                <Pressable accessibilityRole="button" disabled={operation.change.kind === "draw" && drawDisabled}
                  onPress={() => retry(operation.change)} style={styles.tap}>
                  <Text style={[styles.caption, action]}>Try again</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={dismissProblem} style={styles.tap}>
                <Text style={[styles.caption, action]}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        )}
        <View style={styles.grid}>
          {swatchGroups.map((group, index) => (
            <View key={index} style={styles.swatchGroup}>
              {group.map(({ id, name, hex }) => {
                const selected = tile.toUpperCase() === hex;
                return (
                  <Pressable key={id} testID={`space-icon-color-${id}`} accessibilityRole="button" accessibilityLabel={name}
                    accessibilityState={{ selected }} disabled={pending} onPress={() => pickColor(hex)} style={styles.tap}>
                    <View style={[styles.swatchRing, selected && { borderColor: hex }]}>
                      <View style={[styles.swatch, { backgroundColor: hex }]} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <Text accessibilityRole="header" style={[styles.caption, secondary]}>Pick a glyph</Text>
        <View style={styles.grid}>
          {spaceGlyphs.map(({ id, label, svg }) => {
            const selected = icon?.origin === "chosen" && icon.svg === svg;
            return (
              <Pressable key={id} testID={`space-icon-glyph-${id}`} accessibilityRole="button" accessibilityLabel={label}
                accessibilityState={{ selected }} disabled={pending} style={[styles.tap, selected && selectedStyle]}
                onPress={() => { if (!selected) save({ svg, color: tile, origin: "chosen" }); }}>
                <SvgXml xml={svg} width={22} height={22} color={selected ? color.ink[tone] : color.inkSecondary[tone]} />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  toolbar: {
    minHeight: 48, paddingHorizontal: space[4], borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2],
  },
  content: { padding: space[4], gap: space[3] },
  preview: { flexDirection: "row", alignItems: "center", gap: space[3] },
  previewWords: { flex: 1, gap: space[1] },
  heading: textStyle("headline"),
  caption: textStyle("caption"),
  grid: { flexDirection: "row", flexWrap: "wrap" },
  description: { flexDirection: "row", alignItems: "center", gap: space[2] },
  descriptionInput: { ...textStyle("body"), flex: 1, minHeight: 44, borderRadius: radius.small, paddingHorizontal: space[2] },
  swatchGroup: { flexDirection: "row" },
  tap: {
    minWidth: 44, minHeight: 44, paddingHorizontal: space[1], alignItems: "center", justifyContent: "center",
    borderRadius: radius.small, borderWidth: 1, borderColor: "transparent",
  },
  swatchRing: { borderWidth: 2, borderColor: "transparent", borderRadius: 12, borderCurve: "continuous", padding: 2 },
  swatch: { width: 28, height: 28, borderRadius: 9, borderCurve: "continuous" },
});
