import { space } from "@botto/core/tokens";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/**
 * Fades a scrolling list into its ground where something cuts it off, so no sliced row shows at that line. Mount it in
 * the view at that line: `top` fades the top of that view, `bottom` fades the strip just above it. React Native on iOS
 * doesn't draw CSS gradients, so this is an SVG one.
 *
 * Its band uses fixed insets: React Native resolves an absolute child's percentages against its parent's padded inner
 * size, which would shift and narrow the band inside a padded parent.
 */
export function EdgeFade({ edge, ground }: { edge: "top" | "bottom"; ground: string }) {
  return (
    <View pointerEvents="none" style={[styles.band, edge === "top" ? styles.top : styles.bottom]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="edge-fade" x1="0" y1={edge === "top" ? 0 : 1} x2="0" y2={edge === "top" ? 1 : 0}>
            <Stop offset="0" stopColor={ground} stopOpacity={1} />
            <Stop offset="1" stopColor={ground} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#edge-fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute", left: 0, right: 0, height: space[4] },
  top: { top: 0 },
  bottom: { top: -space[4] },
});
