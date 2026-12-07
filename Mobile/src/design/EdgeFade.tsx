import { space } from "@botto/core/tokens";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/**
 * Fades a scrolling list into its ground where something cuts it off, so no sliced row shows at that line. It
 * sits just inside the list's top edge (`top`) or just above whatever follows the list's bottom edge (`bottom`).
 * React Native on iOS doesn't draw CSS gradients, so this is an SVG one.
 */
export function EdgeFade({ edge, ground }: { edge: "top" | "bottom"; ground: string }) {
  return (
    <Svg pointerEvents="none" width="100%" height={space[4]} style={styles[edge]}>
      <Defs>
        <LinearGradient id="edge-fade" x1="0" y1={edge === "top" ? 0 : 1} x2="0" y2={edge === "top" ? 1 : 0}>
          <Stop offset="0" stopColor={ground} stopOpacity={1} />
          <Stop offset="1" stopColor={ground} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#edge-fade)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0 },
  bottom: { position: "absolute", bottom: "100%", left: 0 },
});
