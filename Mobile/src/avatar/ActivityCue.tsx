import { color } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { StyleSheet, Text, View } from "react-native";
import type { BotActivity } from "./presentation";

export function hasOverlay(activity: BotActivity) {
  return activity === "tools" || activity === "offline" || activity === "unavailable" || activity === "failed";
}

export function ActivityCue({
  activity, anchor, size, appearance, elapsed, live, minimumTop,
}: {
  activity: BotActivity;
  anchor: { x: number; y: number };
  size: number;
  appearance: "light" | "dark";
  elapsed: number;
  live: boolean;
  minimumTop?: number;
}) {
  const side = Math.max(48, size);
  const ink = color.ink[appearance];
  const paper = color.paper[appearance];
  const x = anchor.x * size / 100;
  const y = anchor.y * size / 100;
  const cueX = x + (side - size) * 0.36;
  const cueY = minimumTop === undefined ? y : Math.max(y, minimumTop + side * (activity === "unavailable" ? 0.33 : 0.23));
  if (activity === "tools") {
    const angle = live ? 18 * Math.sin(elapsed * 2 * Math.PI / 1.9) : 0;
    return (
      <View style={[styles.anchor, { left: x - side * 0.27 + (side - size) * 0.18, top: y - side * 0.13 }]}>
        <SymbolView name="wrench.fill" size={side * 0.28} weight="semibold" tintColor={color.inkSecondary[appearance]}
          style={{ transform: [{ rotate: `${-20 + angle}deg` }] }} />
      </View>
    );
  }
  if (activity === "offline") {
    return (
      <View style={[styles.anchor, { left: cueX - side * 0.16, top: cueY - side * 0.14 }]}>
        <SymbolView name="wifi.slash" size={side * 0.28} weight="semibold" tintColor={ink} />
      </View>
    );
  }
  if (activity === "failed") {
    const diameter = side * 0.30;
    return (
      <View style={[styles.anchor, styles.error, {
        left: cueX - diameter / 2, top: cueY - diameter / 2, width: diameter, height: diameter,
        borderRadius: diameter / 2, borderColor: paper, backgroundColor: color.error[appearance],
      }]}>
        <SymbolView name="exclamationmark" size={side * 0.18} weight="heavy" tintColor="#ffffff" />
      </View>
    );
  }
  if (activity === "unavailable") {
    const phase = live ? (elapsed % 3.6) / 3.6 : 0.17;
    return (
      <View style={[styles.anchor, { left: cueX, top: Math.max(cueY, size * 0.15) }]}>
        {[0, 1, 2].map((index) => {
          const progress = (phase + index / 3) % 1;
          const fontSize = Math.max(9, size * (0.095 + 0.045 * progress));
          const opacity = Math.min(1, progress / 0.12) * Math.min(1, (1 - progress) / 0.38);
          return (
            <Text key={index} allowFontScaling={false} style={[styles.anchor, {
              color: ink, fontSize, opacity, width: fontSize * 1.4, textAlign: "center",
              left: size * (-0.10 + 0.18 * progress) - fontSize / 2,
              top: size * (0.14 - 0.39 * progress) - fontSize / 2,
            }]}>z</Text>
          );
        })}
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  anchor: { position: "absolute" },
  error: { alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
});
