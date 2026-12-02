import { BottoServiceError, type BottoService, type Space, type SpaceIcon as Icon } from "@botto/core/contract";
import { displayTitle, spaceGlyphs, spaceTileColors, type SpaceTileColor } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { useTone } from "./ShellControls";
import { SpaceIcon } from "./SpaceIcon";
import { spaceIconPresentation } from "./spaceIconPresentation";

const swatchGroups = [spaceTileColors.slice(0, 4), spaceTileColors.slice(4)];

interface PickerProps {
  readonly item: Space;
  readonly service: BottoService;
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

export function SpaceIconPicker({ item, service, botName, onClose }: PickerProps) {
  const tone = useTone();
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [letterColor, setLetterColor] = useState<SpaceTileColor["hex"]>();
  const { icon, tile } = spaceIconPresentation(item, letterColor);
  const savedSVG = icon?.svg;
  const savedColor = icon?.color;
  useEffect(() => setLetterColor(undefined), [savedSVG, savedColor, icon?.origin]);

  async function save(choice: Icon | null) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setError(undefined);
    try {
      await service.setSpaceIcon(item.id, choice);
    } catch (problem) {
      setError(problem instanceof BottoServiceError ? problem.message : "Couldn’t save this Space icon.");
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  function pickColor(hex: SpaceTileColor["hex"]) {
    if (active.current) return;
    if (!icon) setLetterColor(hex);
    else if (icon.color.toUpperCase() !== hex) void save({ svg: icon.svg, color: hex, origin: "chosen" });
  }

  const ink = { color: color.ink[tone] };
  const secondary = { color: color.inkSecondary[tone] };
  const action = { color: color.action[tone] };
  const selectedStyle = { borderColor: color.action[tone], backgroundColor: color.selection[tone] };
  const iconStatus = icon?.origin === "chosen" ? "Chosen by you" :
    icon?.origin === "auto" ? `Drawn by ${botName}` : "Shows its first letter";
  return (
    <View testID="space-icon-picker" accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.sheet}>
      <View style={[styles.toolbar, { borderColor: color.lineSubtle[tone] }]}>
        <Text accessibilityRole="header" style={[styles.heading, ink]}>Change icon</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.tap}>
          <Text style={[styles.heading, action]}>Done</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.preview}>
          <SpaceIcon space={item} size={48} letterColor={letterColor} />
          <View style={styles.previewWords}>
            <Text style={[styles.heading, ink]}>{displayTitle(item)}</Text>
            <Text style={[styles.caption, secondary]}>{iconStatus}</Text>
          </View>
          {pending && <ActivityIndicator accessibilityLabel="Saving icon" color={color.action[tone]} />}
        </View>
        {error && <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>{error}</Text>}
        <Pressable accessibilityRole="button" disabled={pending} onPress={() => void save(null)} style={styles.letterAction}>
          <Text style={[styles.heading, action]}>Use first letter</Text>
        </Pressable>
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
                onPress={() => { if (!selected) void save({ svg, color: tile, origin: "chosen" }); }}>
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
  letterAction: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  swatchGroup: { flexDirection: "row" },
  tap: {
    minWidth: 44, minHeight: 44, paddingHorizontal: space[1], alignItems: "center", justifyContent: "center",
    borderRadius: radius.small, borderWidth: 1, borderColor: "transparent",
  },
  swatchRing: { borderWidth: 2, borderColor: "transparent", borderRadius: 12, borderCurve: "continuous", padding: 2 },
  swatch: { width: 28, height: 28, borderRadius: 9, borderCurve: "continuous" },
});
