import type { BotLook } from "@botto/core/contract";
import { catalogShape, chooseLook, encodeRecipe, palette, placeholderLook, rollLook, textures, shapes, type KeepParts } from "@botto/core/domain";
import { color, radius } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { textStyle } from "../design/fonts";
import { haptics } from "../haptics";
import { BotAvatar } from "./index";
import { drawnLook } from "./look";

const keepParts = { shape: "Shape", color: "Color", texture: "Texture" } as const;
const keepKeys = Object.keys(keepParts) as (keyof KeepParts)[];

function lookKey(look: BotLook) {
  const drawn = drawnLook(look);
  const shape = look.shape === "custom" ? encodeRecipe(drawn.definition) : look.shape;
  return JSON.stringify([shape, drawn.color, drawn.texture]);
}

export function lookSummary(look: BotLook) {
  const drawn = drawnLook(look);
  const shape = catalogShape(look.shape)?.name ?? drawn.definition.name;
  const swatch = palette.find(({ hex }) => hex === drawn.color);
  const texture = textures.find(({ id }) => id === drawn.texture)!;
  return [shape, swatch?.name ?? "Custom color", texture.name].join(" · ");
}

export function LookPicker({ look = placeholderLook, onChange, disabled = false, identifier = "avatar" }: {
  look?: BotLook;
  onChange: (look: BotLook) => void;
  disabled?: boolean;
  identifier?: string;
}) {
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  const largeText = useWindowDimensions().fontScale >= 1.6;
  const drawn = drawnLook(look);
  const shape = catalogShape(look.shape);
  const [keep, setKeep] = useState<KeepParts>({});
  const [rolls, setRolls] = useState<readonly { key: string; look: BotLook }[]>([]);
  const currentKey = lookKey(look);
  const earlier = rolls.filter((roll) => roll.key !== currentKey);

  function surprise() {
    const next = rollLook({ current: look, keep });
    const key = lookKey(next);
    setRolls((history) => {
      const previous = history.filter((roll) => roll.key !== key);
      if (currentKey !== key && !previous.some((roll) => roll.key === currentKey)) {
        previous.unshift({ key: currentKey, look });
      }
      return [{ key, look: next }, ...previous].slice(0, 8);
    });
    haptics.play("avatarSelection");
    onChange(next);
  }

  return (
    <View style={styles.picker}>
      <View style={styles.surprise}>
        <Text testID={`${identifier}-summary`} accessibilityLiveRegion="polite"
          style={[textStyle("subheadline"), { color: color.inkSecondary[tone] }]}>
          {lookSummary(look)}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Surprise me" accessibilityHint="Rolls a new random look"
          accessibilityState={{ disabled }} testID={`${identifier}-surprise`} disabled={disabled} onPress={surprise}
          style={({ pressed }) => [styles.surpriseButton, { backgroundColor: pressed ? color.surfaceStrong[tone] : color.selection[tone] }]}>
          <SymbolView name="dice" tintColor={color.onSelection[tone]} size={19} accessible={false} />
          <Text style={[textStyle("headline"), { color: color.onSelection[tone], flexShrink: 1 }]}>Surprise me</Text>
        </Pressable>
        <View style={styles.keeps}>
          <Text accessibilityElementsHidden style={[textStyle("footnote"), { color: color.inkSecondary[tone] }]}>Keep</Text>
          {keepKeys.map((part) => {
            const selected = keep[part] === true;
            const ink = selected ? color.onSelection[tone] : color.ink[tone];
            return (
              <Pressable key={part} accessibilityRole="button" accessibilityLabel={`Keep ${part}`}
                accessibilityState={{ selected, disabled }} accessibilityValue={{ text: selected ? "On" : "Off" }}
                testID={`${identifier}-keep-${part}`} disabled={disabled}
                style={styles.keepTarget} onPress={() => setKeep((parts) => ({ ...parts, [part]: !parts[part] }))}>
                <View style={[styles.keepChip, {
                  backgroundColor: selected ? color.selection[tone] : color.surface[tone],
                  borderColor: selected ? color.selectionLine[tone] : "transparent",
                }]}>
                  <SymbolView name={selected ? "lock.fill" : "lock.open"} tintColor={ink} size={12} accessible={false} />
                  <Text style={[textStyle("footnote"), { color: ink }]}>{keepParts[part]}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        {earlier.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            testID={`${identifier}-rolls`} accessibilityLabel="Earlier rolls" contentContainerStyle={styles.rolls}>
            {earlier.map(({ key, look: roll }) => (
              <Pressable key={key} accessibilityRole="button" accessibilityLabel={`Earlier roll: ${lookSummary(roll)}`}
                accessibilityState={{ disabled }} disabled={disabled}
                style={({ pressed }) => [styles.roll, { backgroundColor: pressed ? color.selection[tone] : color.surface[tone] }]}
                onPress={() => {
                  haptics.play("selection");
                  onChange(roll.origin === "migrated" ? chooseLook(roll, {}) : roll);
                }}>
                <BotAvatar look={roll} size={34} />
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
      <Section title="Shape" tone={tone}>
        {look.shape === "custom" && (
          <Text style={[textStyle("subheadline"), { color: color.inkSecondary[tone] }]}>
            {drawn.definition.name} · Choose a shape to replace this character.
          </Text>
        )}
        <Grid minimum={largeText ? 120 : 68} gap={8}>
          {shapes.map(({ id, name }) => {
            const next = chooseLook(look, { shape: id });
            return (
              <Choice key={id} label={`${name} shape`} testID={`${identifier}-shape-${id}`}
                selected={id === look.shape} disabled={disabled} title={name} tone={tone} largeText={largeText}
                onPress={() => {
                  if (id !== look.shape) haptics.play("avatarSelection");
                  onChange(next);
                }}>
                <BotAvatar look={next} size={44} />
              </Choice>
            );
          })}
        </Grid>
      </Section>
      <Section title="Color" tone={tone}>
        <Grid minimum={largeText ? 64 : 44} gap={4}>
          {palette.map(({ id, name, hex }) => {
            const selected = drawn.color === hex;
            const suited = shape?.colors.includes(id);
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected, disabled }}
                accessibilityLabel={suited ? `${name}, suits this shape` : name}
                testID={`${identifier}-color-${id}`} disabled={disabled} style={styles.swatchTarget}
                onPress={() => {
                  if (!selected) haptics.play("selection");
                  onChange(chooseLook(look, { color: hex }));
                }}>
                <View style={[styles.swatchRing, {
                  borderColor: selected ? color.ink[tone] : suited ? color.inkTertiary[tone] : "transparent",
                  borderWidth: selected ? 2.5 : 1.5,
                }]}>
                  <View style={[styles.swatch, { backgroundColor: hex }]}>
                    {selected && <SymbolView name="checkmark" weight="heavy" size={13} tintColor="#1F1F1C" accessible={false} />}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Grid>
        {!palette.some(({ hex }) => hex === drawn.color) && (
          <Text style={[textStyle("footnote"), { color: color.inkSecondary[tone] }]}>Custom color {drawn.color}</Text>
        )}
      </Section>
      <Section title="Texture" tone={tone}>
        <Grid minimum={largeText ? 120 : 56} gap={8}>
          {textures.map(({ id, name }) => {
            const next = chooseLook(look, { texture: id });
            return (
              <Choice key={id} label={`${name} texture`} testID={`${identifier}-texture-${id}`}
                selected={id === drawn.texture} disabled={disabled} title={name} tone={tone} largeText={largeText}
                onPress={() => {
                  if (id !== drawn.texture) haptics.play("selection");
                  onChange(next);
                }}>
                <BotAvatar look={next} size={40} />
              </Choice>
            );
          })}
        </Grid>
      </Section>
    </View>
  );
}

function Section({ title, children, tone }: { title: string; children: ReactNode; tone: "light" | "dark" }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[textStyle("title3"), { color: color.ink[tone] }]}>{title}</Text>
      {children}
    </View>
  );
}

function Grid({ minimum, gap, children }: { minimum: number; gap: number; children: ReactNode[] }) {
  const [width, setWidth] = useState(0);
  const columns = Math.max(1, Math.floor((width + gap) / (minimum + gap)));
  const cell = width ? Math.floor((width + gap) / columns) - gap : minimum;
  return (
    <View style={[styles.grid, { gap }]} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {children.map((child, index) => <View key={index} style={{ width: cell }}>{child}</View>)}
    </View>
  );
}

function Choice({ title, label, children, selected, disabled, testID, onPress, tone, largeText }: {
  title: string;
  label: string;
  children: ReactNode;
  selected: boolean;
  disabled: boolean;
  testID: string;
  onPress: () => void;
  tone: "light" | "dark";
  largeText: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
      testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.choice, (selected || pressed) && { backgroundColor: color.selection[tone] }]}>
      {children}
      <Text numberOfLines={largeText ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.8}
        style={[textStyle("caption"), { color: color.ink[tone], textAlign: "center" }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 26 },
  surprise: { gap: 12 },
  surpriseButton: {
    minHeight: 44, minWidth: 200, alignSelf: "flex-start", flexDirection: "row", justifyContent: "center",
    alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 8, borderRadius: radius.pill,
  },
  keeps: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  keepTarget: { minHeight: 44, justifyContent: "center" },
  keepChip: {
    minHeight: 34, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1,
  },
  rolls: { gap: 8 },
  roll: { padding: 6, borderRadius: radius.medium, borderCurve: "continuous" },
  section: { gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  choice: {
    minHeight: 44, paddingVertical: 8, paddingHorizontal: 2, borderRadius: radius.large,
    borderCurve: "continuous", justifyContent: "center", alignItems: "center", gap: 4,
  },
  swatchTarget: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
  swatchRing: { height: 39, width: 39, borderRadius: 20, justifyContent: "center", alignItems: "center" },
  swatch: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: "rgba(31, 31, 28, 0.25)",
    justifyContent: "center", alignItems: "center",
  },
});
