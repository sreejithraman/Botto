import type { Space } from "@botto/core/contract";
import type { SpaceTileColor } from "@botto/core/domain";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation, Easing, FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { selectedSpaceIconSVG, spaceIconPresentation } from "./spaceIconPresentation";

export function SpaceIcon({ space, size, selected = false, drawing = space.isDrawingIcon === true, letterColor }: {
  readonly space: Space;
  readonly size: number;
  readonly selected?: boolean;
  readonly drawing?: boolean;
  readonly letterColor?: SpaceTileColor["hex"];
}) {
  const { icon, letter, tile } = spaceIconPresentation(space, letterColor);
  const mark = Math.round(size * 0.6);
  return (
    <View accessible={false} accessibilityElementsHidden style={[styles.tile, {
      width: size, height: size, borderRadius: size * 0.3, backgroundColor: tile,
    }]}>
      {icon ? (
        <SvgXml xml={selected ? selectedSpaceIconSVG(icon.svg) : icon.svg} color="#FFFFFF" width={mark} height={mark} />
      ) : (
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
          style={[styles.letter, { fontSize: size * 0.5 }]}>{letter}</Text>
      )}
      {drawing && <SpaceIconShimmer size={size} />}
    </View>
  );
}

function SpaceIconShimmer({ size }: { size: number }) {
  const position = useSharedValue(-size);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: position.value }] }));
  useEffect(() => {
    position.value = -size;
    position.value = withRepeat(withTiming(size, { duration: 1100, easing: Easing.linear }), -1, false,
      undefined, ReduceMotion.System);
    return () => cancelAnimation(position);
  }, [position, size]);
  return (
    <Animated.View pointerEvents="none" exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)} style={styles.shimmer}>
      <Animated.View style={style}>
        <Svg width={size} height={size}>
          <Defs>
            <LinearGradient id="space-icon-shimmer" x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="white" stopOpacity={0} />
              <Stop offset="50%" stopColor="white" stopOpacity={0.44} />
              <Stop offset="100%" stopColor="white" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={size} height={size} fill="url(#space-icon-shimmer)" />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: "center", justifyContent: "center", borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#0000001F", overflow: "hidden",
  },
  letter: { ...textStyle("headline"), color: "#FFFFFF", textAlign: "center", width: "100%" },
  shimmer: { ...StyleSheet.absoluteFill, backgroundColor: "#FFFFFF14" },
});
