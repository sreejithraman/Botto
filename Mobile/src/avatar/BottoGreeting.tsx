import type { BotLook } from "@botto/core/contract";
import { chooseLook, palette } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { textStyle } from "../design/fonts";
import { BotAvatar } from "./index";
import { FestivalAttire } from "./FestivalAttire";
import { useAvatarMotionPolicy } from "./motionPolicy";

export const bottoTagline = "Big ideas. Little sidekicks.";

const brandFaces = [
  { shape: "bot", swatch: "orange", size: 76, roll: "-6deg" },
  { shape: "egg", swatch: "blue", size: 60, roll: "6deg" },
  { shape: "flame", swatch: "purple", size: 50, roll: "-3deg" },
].map(({ shape, swatch, size, roll }) => ({
  look: chooseLook(undefined, { shape, color: palette.find(({ id }) => id === swatch)!.hex, texture: "flat" }),
  size,
  roll,
}));

export function BottoGreeting({ variant }: { variant: "welcome" | "settings" }) {
  const [japanese, setJapanese] = useState(false);
  const motion = useAvatarMotionPolicy() === "live";
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  const welcome = variant === "welcome";
  const name = japanese ? "ボット" : "Botto";

  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Botto" accessibilityValue={{ text: name }}
      accessibilityHint={japanese ? "Show the English name" : "Show the Japanese name and celebrate"}
      testID="botto-greeting" onPress={() => setJapanese((current) => !current)}
      style={[styles.greeting, { gap: welcome ? 22 : 12 }]}>
      <View accessibilityElementsHidden style={[styles.faces, { minHeight: welcome ? 132 : 72, gap: welcome ? 17 : 12 }]}>
        {brandFaces.map(({ look, size, roll }, index) => (
          <FestivalDancer key={look.shape} look={look} size={size * (welcome ? 1.1 : 0.7)}
            roll={roll} index={index} japanese={japanese} motion={motion} />
        ))}
      </View>
      <Text style={[textStyle(welcome ? "largeTitle" : "title2"), styles.wordmark, { color: color.ink[tone] }]}>{name}</Text>
      {!welcome && (
        <Text style={[textStyle("callout"), styles.wordmark, { color: color.inkSecondary[tone] }]}>{bottoTagline}</Text>
      )}
    </Pressable>
  );
}

function FestivalDancer({ look, size, roll, index, japanese, motion }: {
  look: BotLook;
  size: number;
  roll: string;
  index: number;
  japanese: boolean;
  motion: boolean;
}) {
  const [dressed, setDressed] = useState(japanese);
  const [turning, setTurning] = useState(false);
  const [turn] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
  const last = useRef(japanese);

  useEffect(() => {
    const changed = last.current !== japanese;
    last.current = japanese;
    turn.setValue(0);
    hop.setValue(0);
    if (!motion || !changed) {
      setDressed(japanese);
      setTurning(false);
      return;
    }

    setTurning(true);
    let current = true;
    const halfTurn = (toValue: number) => Animated.timing(turn, {
      toValue, duration: 260, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false,
    });
    const first = Animated.sequence([Animated.delay(20 + index * 70), halfTurn(0.5)]);
    const second = Animated.sequence([Animated.delay(60), halfTurn(1)]);
    const celebrate = Animated.timing(hop, {
      toValue: 1, duration: 500, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    first.start(({ finished }) => {
      if (!finished || !current) return;
      setDressed(japanese);
      second.start(({ finished: returned }) => {
        if (!returned || !current) return;
        setTurning(false);
        if (japanese) celebrate.start();
      });
    });
    return () => {
      current = false;
      first.stop();
      second.stop();
      celebrate.stop();
    };
  }, [hop, index, japanese, motion, turn]);

  const wearingAttire = motion ? dressed : japanese;
  const front = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const back = turn.interpolate({ inputRange: [0, 1], outputRange: ["-180deg", "180deg"] });
  const translateY = hop.interpolate({ inputRange: [0, 0.33, 0.75, 1], outputRange: [0, -size * 0.22, 0, 0] });
  const scaleY = hop.interpolate({ inputRange: [0, 0.12, 0.33, 0.75, 1], outputRange: [1, 0.94, 1.05, 0.96, 1] });
  const sparkles = hop.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 0] });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ translateY }, { rotate: roll }, { scaleY }] }}>
      <Animated.View style={[styles.side, { transform: [{ perspective: size * 4 }, { rotateY: front }] }]}>
        <BotAvatar size={size} look={look} />
        {wearingAttire && <FestivalAttire look={look} size={size} dressed />}
      </Animated.View>
      {turning && (
        <Animated.View style={[styles.side, { transform: [{ perspective: size * 4 }, { rotateY: back }] }]}>
          <FestivalAttire look={look} size={size} dressed={wearingAttire} back />
        </Animated.View>
      )}
      {motion && japanese && (
        <Animated.View style={[styles.sparkles, { opacity: sparkles }]} pointerEvents="none">
          <SymbolView name="sparkle" tintColor={color.action.light} size={size * 0.16} />
          <SymbolView name="sparkle" tintColor={look.color} size={size * 0.11} />
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  greeting: { alignItems: "center", width: "100%" },
  faces: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center" },
  wordmark: { textAlign: "center" },
  side: { ...StyleSheet.absoluteFill, backfaceVisibility: "hidden" },
  sparkles: { position: "absolute", top: 1, left: 0, right: 0, flexDirection: "row", justifyContent: "space-between" },
});
