import { color } from "@botto/core/tokens";
import { Host, RoundedRectangle } from "@expo/ui/swift-ui";
import { glassEffect, opacity, strokeBorder } from "@expo/ui/swift-ui/modifiers";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { ipad } from "./geometry";

type Tone = "light" | "dark";

const liquidGlass = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * The open sidebar's ground: warm paper with a little of the surface tone, as in W6 A·5. Opaque, so rows read
 * cleanly over any conversation behind it.
 */
export const sidebarGround: Record<Tone, string> = { light: "#F5F2ED", dark: "#1D1C1A" };
/** Before iOS 26, the rail's stand-in for glass: the raised colour, a touch see-through. */
const raised: Record<Tone, string> = { light: "rgba(255, 255, 255, 0.92)", dark: "rgba(42, 40, 38, 0.92)" };

/**
 * The surface's fill: Liquid Glass for the rail on iOS 26 and later, turning into the sidebar's panel colour as
 * `panelShown` goes from 0 to 1. The surface around it clips both to the one continuous radius.
 *
 * The glass sits on the page's own paper. At rest the rail only ever covers the page's margin, so it looks as it
 * always did; as the surface widens over the conversation mid-morph, nothing behind it shows through.
 */
export function SurfaceFill({ tone, panelShown }: { tone: Tone; panelShown: SharedValue<number> }) {
  const panelStyle = useAnimatedStyle(() => ({ opacity: panelShown.value }));
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color.paper[tone] }]} />
      {liquidGlass ? (
        <Host style={StyleSheet.absoluteFill} ignoreSafeArea="all">
          <RoundedRectangle cornerRadius={ipad.radius} modifiers={[
            opacity(0),
            glassEffect({ glass: { variant: "regular" }, shape: "roundedRectangle", cornerRadius: ipad.radius }),
          ]} />
        </Host>
      ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: raised[tone] }]} />}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: sidebarGround[tone] }, panelStyle]} />
    </>
  );
}

/**
 * The surface's hairline, drawn last inside the clip. SwiftUI draws it, so it keeps the continuous corner: React
 * Native draws a clipping view's own border on a path that loses `borderCurve`, and rounds the whole clip circular.
 */
export function SurfaceRing({ tone }: { tone: Tone }) {
  return (
    <Host pointerEvents="none" style={StyleSheet.absoluteFill} ignoreSafeArea="all">
      <RoundedRectangle cornerRadius={ipad.radius} modifiers={[
        opacity(0),
        strokeBorder({
          content: surfaceRing[tone], style: { lineWidth: StyleSheet.hairlineWidth },
          shape: "roundedRectangle", cornerRadius: ipad.radius,
        }),
      ]} />
    </Host>
  );
}

/** The rail's and sidebar's lift: Desktop's floating elevation, less its ring, which `SurfaceRing` draws. */
export const surfaceShadow: Record<Tone, string> = {
  light: "0px 10px 28px -12px rgba(60, 40, 20, 0.22), 0px 2px 6px 0px rgba(60, 40, 20, 0.06)",
  dark: "0px 14px 34px -14px rgba(0, 0, 0, 0.7)",
};

const surfaceRing: Record<Tone, string> = {
  light: "rgba(31, 31, 28, 0.07)",
  dark: "rgba(242, 238, 232, 0.10)",
};
