import type { BotLook } from "@botto/core/contract";
import { chooseLook, palette, resolveLook, rollLook, shapes, textures, type KeepParts } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useState, type PropsWithChildren } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { BotAvatar } from "../avatar";
import { SetupButton, SetupText, useSetupTone } from "../pairing/setupUI";

const parts = ["shape", "color", "texture"] as const;

export function LookPicker({ look, onChange, disabled }: {
  look: BotLook;
  onChange: (look: BotLook) => void;
  disabled: boolean;
}) {
  const tone = useSetupTone();
  const [keep, setKeep] = useState<KeepParts>({});
  const [rolls, setRolls] = useState<readonly BotLook[]>([]);
  const shape = shapes.find(({ id }) => id === look.shape);
  const resolved = resolveLook(look);
  const summary = (value: BotLook) => [
    shapes.find(({ id }) => id === value.shape)?.name ?? value.definition?.name,
    palette.find(({ hex }) => hex === value.color)?.name,
    textures.find(({ id }) => id === value.texture)?.name,
  ].filter(Boolean).join(" · ");

  function surprise() {
    const next = rollLook({ current: look, keep });
    const currentSummary = summary(look);
    const nextSummary = summary(next);
    setRolls((earlier) => [look, ...earlier.filter((item) => ![currentSummary, nextSummary].includes(summary(item)))].slice(0, 8));
    onChange(next);
  }

  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 10 }}>
        <SetupText tone="inkSecondary" kind="subheadline" center={false}>{summary(look)}</SetupText>
        <View style={{ alignSelf: "flex-start" }}>
          <SetupButton kind="secondary" label="Surprise me" testID="t3-first-bot-surprise" disabled={disabled} onPress={surprise} />
        </View>
        <View style={styles.flow}>
          <SetupText kind="footnote" tone="inkSecondary">Keep</SetupText>
          {parts.map((part) => (
            <Choice key={part} label={`Keep ${part}`} selected={keep[part] === true} disabled={disabled}
              onPress={() => setKeep({ ...keep, [part]: !keep[part] })}>
              <SetupText kind="footnote">{part[0]!.toUpperCase() + part.slice(1)}</SetupText>
            </Choice>
          ))}
        </View>
        {rolls.length > 0 && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }} accessibilityLabel="Earlier rolls">
            {rolls.filter((item) => summary(item) !== summary(look)).map((item) => (
              <Choice key={summary(item)} label={`Earlier roll: ${summary(item)}`} disabled={disabled}
                selected={false} onPress={() => onChange(item)}>
                <BotAvatar size={34} look={item} motion="still" />
              </Choice>
            ))}
          </ScrollView>
        )}
      </View>
      <Section title="Shape">
        {shapes.map(({ id, name }) => (
          <Choice key={id} label={`${name} shape`} testID={`t3-first-bot-shape-${id}`} disabled={disabled}
            selected={id === look.shape} onPress={() => onChange(chooseLook(look, { shape: id }))}>
            <BotAvatar size={44} look={chooseLook(look, { shape: id, texture: "flat" })} motion="still" />
            <SetupText kind="caption">{name}</SetupText>
          </Choice>
        ))}
      </Section>
      <Section title="Color">
        {palette.map(({ id, name, hex }) => {
          const selected = hex === resolved.color;
          return (
            <Choice key={id} label={`${name} color`} disabled={disabled} selected={selected}
              onPress={() => onChange(chooseLook(look, { color: hex }))}>
              <View style={[styles.swatch, { backgroundColor: hex,
                borderColor: selected ? color.ink[tone] : shape?.colors.includes(id) ? color.inkTertiary[tone] : color.line[tone],
                borderWidth: selected ? 2 : 1,
              }]}>
                {selected && <SymbolView name="checkmark" tintColor={color.ink[tone]} size={14} accessible={false} />}
              </View>
            </Choice>
          );
        })}
      </Section>
      <Section title="Texture">
        {textures.map(({ id, name }) => (
          <Choice key={id} label={`${name} texture`} disabled={disabled} selected={id === resolved.texture}
            onPress={() => onChange(chooseLook(look, { texture: id }))}>
            <SetupText kind="callout">{name}</SetupText>
          </Choice>
        ))}
      </Section>
    </View>
  );
}

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <View style={{ gap: 8 }}>
      <SetupText kind="title3" center={false}>{title}</SetupText>
      <View style={styles.flow}>{children}</View>
    </View>
  );
}

function Choice({ children, label, testID, selected, disabled, onPress }: PropsWithChildren<{
  label: string;
  testID?: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}>) {
  const tone = useSetupTone();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
      testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.choice, (selected || pressed) && { backgroundColor: color.selection[tone] }]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  choice: { minWidth: 44, minHeight: 44, padding: 7, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 4 },
  swatch: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
