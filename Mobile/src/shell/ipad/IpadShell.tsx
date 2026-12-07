import type { Space } from "@botto/core/contract";
import { displayTitle, needsYou } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  createContext, type PropsWithChildren, type ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import {
  Alert, Keyboard, type LayoutRectangle, Pressable, ScrollView, type StyleProp, StyleSheet, useWindowDimensions, View,
  type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing, LayoutAnimationConfig, ReduceMotion, type SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue,
  withSpring, withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useShell } from "../Shell";
import { useTone } from "../ShellControls";
import { ShellSurface } from "../SpaceScreen";
import { type SidebarLayout, SpacesPanelContent } from "../SpacesPanel";
import { SpaceMenu } from "../SpaceRow";
import { useSpaceActions } from "../spaceActions";
import {
  clamp, heldWhole, ipad, lerp, placement, pushed, railFade, railFrame, type Rect, reserve, sideFrame, surfaceFrame,
  toggleFrame, type Travel, travellers,
} from "./geometry";
import { PinIcon } from "./PinIcon";
import { SurfaceFill, SurfaceRing, sidebarGround, surfaceShadow } from "./SurfaceFill";
import { useDockedKeyboard } from "./useDockedKeyboard";
import { useReduceMotion } from "./useReduceMotion";

/**
 * W6 A·5's spring, the motion the user approved for the iPad: about 350 ms, settling without a visible bounce
 * (damping ratio 0.9). Desktop's curve lands 80% of the way in 100 ms, which reads as a jump on a tablet.
 */
// Reanimated's default energy threshold reports the spring finished only at about 730 ms, long after it looks
// still, and the sidebar takes no taps until then.
const morphSpring = { stiffness: 260, damping: 29, mass: 1, energyThreshold: 0.0001 } as const;
/** Made on first use: Jest's Reanimated stand-in loads after this module. */
const fadeEasing = () => Easing.inOut(Easing.ease);

interface Morph {
  readonly id: number;
  /** Per pin (Main first): where it glides between rail and row, or null to fade with the rest. */
  readonly travel: readonly (Travel | null)[];
  readonly rowHeight: number;
}

interface MorphState {
  readonly progress: SharedValue<number>;
  /** How much of the sidebar's own backgrounds the moving surface can show (see `heldWhole`). */
  readonly held: SharedValue<number>;
  /** The surface's growing (right) edge, from the sidebar's left edge. */
  readonly edge: SharedValue<number>;
  readonly morph: Morph | null;
}

const MorphContext = createContext<MorphState | null>(null);
/** How far PinnedRow carries the gliding row's name from where it rests, or null while it doesn't glide. */
const NameShift = createContext<SharedValue<number> | null>(null);

function useMorphState() {
  const state = useContext(MorphContext);
  if (!state) throw new Error("The iPad sidebar needs its shell.");
  return state;
}

/**
 * The iPad's shell at 600 pt or wider (W6-D7, W6-D8): a floating rail centred on the left edge, holding the
 * sidebar button, the bot's face and the pinned Spaces, that widens in place into the rounded sidebar and folds
 * back. Pins glide into their Pinned rows while the rest of the sidebar waits until the surface holds it whole.
 * From 1000 pt the open sidebar pushes the content aside; narrower, it floats over a scrim. Reduce Motion
 * crossfades instead.
 */
export function IpadShell() {
  const shell = useShell();
  const tone = useTone();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const open = shell.panelOpen;
  const screen = { width: window.width, height: window.height, top: insets.top };
  const { pushes, closesOnPick } = placement(screen);
  const pins = useMemo(() => {
    const { main, pinned } = shell.groups;
    return main ? [main, ...pinned] : pinned;
  }, [shell.groups]);
  const rail = railFrame(pins.length, screen);
  const side = sideFrame(screen);

  const progress = useSharedValue(open ? 1 : 0);
  const [morph, setMorph] = useState<Morph | null>(null);
  const morphId = useRef(0);
  const measured = useRef<{ list?: LayoutRectangle; pinned?: LayoutRectangle; scroll: number; railScroll: number }>({
    scroll: 0, railScroll: 0,
  });
  const wasOpen = useRef(open);
  const back = useRef<() => void>(undefined);
  // A docked keyboard shortens the sidebar, so its corners and inset stay above the keyboard.
  const keyboard = useDockedKeyboard();
  const sideAbove = useDerivedValue(() => ({ ...side, height: Math.max(0, side.height - keyboard.value) }));
  const held = useDerivedValue(() => reduceMotion ? 1 : heldWhole(rail, sideAbove.value, progress.value));
  const edge = useDerivedValue(() => lerp(rail.x + rail.width, side.x + side.width, progress.value) - side.x);

  // Closed and settled: set only when a close (morph or fade) has finished, so the sidebar keeps what it shows
  // until it has folded away.
  const [resting, setResting] = useState(!open);

  function finish(id: number) {
    if (morphId.current !== id) return;
    setMorph(null);
    if (!wasOpen.current) setResting(true);
  }

  useLayoutEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    const target = open ? 1 : 0;
    const id = ++morphId.current;
    if (open) setResting(false);
    if (reduceMotion) {
      setMorph(null);
      // The fade is the Reduce Motion version, so it runs even though the system asks for less motion.
      progress.value = withTiming(target, { duration: ipad.fadeMs, easing: fadeEasing(), reduceMotion: ReduceMotion.Never },
        (finished) => {
          if (finished) scheduleOnRN(finish, id);
        });
      return;
    }
    // A reversal mid-way keeps the paths it started with; the resting rows are what they were.
    setMorph({ id, ...(morph ?? measureTravel()) });
    // The shell follows the live Reduce Motion setting itself, so Reanimated's launch-time reading mustn't skip this.
    progress.value = withSpring(target, { ...morphSpring, reduceMotion: ReduceMotion.Never }, (finished) => {
      if (finished) scheduleOnRN(finish, id);
    });
  }, [open]);

  function measureTravel() {
    const { list, pinned, scroll, railScroll } = measured.current;
    const rowHeight = pinned && pins.length ? pinned.height / pins.length : ipad.row;
    if (!list || !pinned || !pins.length) return { travel: pins.map(() => null), rowHeight };
    return {
      rowHeight,
      travel: travellers(rail, side, {
        viewport: { x: side.x, y: side.y + list.y, width: side.width, height: list.height },
        firstRow: side.y + list.y + pinned.y - scroll,
        rowHeight,
      }, pins.length, railScroll),
    };
  }

  // Reduce Motion changing mid-way, a rotation, or the pins changing lands the transition where it was going:
  // the paths it started with no longer lead to the rail or rows on screen.
  const layoutKey = [reduceMotion, window.width, window.height, insets.top, pins.map(({ id }) => id).join()].join("|");
  useLayoutEffect(() => {
    morphId.current += 1;
    setMorph(null);
    setResting(!open);
    progress.value = open ? 1 : 0;
  }, [layoutKey]);

  // Internal tools: `t3code:///?morph=0.5` holds the morph at that point, frame by frame (W6's `#morph=`).
  const hold = useMorphHold();
  useLayoutEffect(() => {
    if (hold === undefined) return;
    const id = ++morphId.current;
    if (reduceMotion) setMorph(null);
    else setMorph({ id, ...measureTravel() });
    setResting(false);
    progress.value = hold;
  }, [hold]);

  const morphState = useMemo(() => ({ progress, held, edge, morph }), [progress, held, edge, morph]);
  // The sidebar keeps its search and other state until it has folded away, so the rows the pins glide from
  // stay where they were measured.
  const sidebar = useMemo<SidebarLayout>(() => ({
    resting,
    top: ipad.top,
    rowHeight: ipad.row,
    keepsOpenOnPick: !closesOnPick,
    footInset: 10,
    ground: sidebarGround[tone],
    Reveal,
    PinnedRow,
    Name,
    onMeasure: (part, frame) => { measured.current[part] = frame; },
    onScroll: (offset) => { measured.current.scroll = offset; },
    onBack: (step) => { back.current = step; },
  }), [closesOnPick, resting, tone]);

  const covered = open && !pushes;
  // Floating over the content, whether it opens there or a rotation puts it there, the sidebar takes over from
  // the composer, as the phone's panel does.
  useEffect(() => {
    if (covered) Keyboard.dismiss();
  }, [covered]);
  const setOpen = shell.setPanelOpen;
  /** The scrim and the escape gesture step back inside the sidebar first, as the phone's sheet does. */
  function dismiss() {
    if (back.current) back.current();
    else setOpen(false);
  }

  const contentStyle = useAnimatedStyle(() => ({
    marginLeft: !pushes ? reserve : reduceMotion ? (open ? pushed : reserve) : lerp(reserve, pushed, progress.value),
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const surfaceStyle = useAnimatedStyle(() => {
    const frame = reduceMotion ? sideAbove.value : surfaceFrame(rail, sideAbove.value, progress.value);
    return {
      left: frame.x, top: frame.y, width: frame.width, height: frame.height,
      opacity: reduceMotion ? progress.value : 1,
    };
  });
  // The sidebar keeps its own place on screen while the surface around it grows and clips it.
  const sidebarStyle = useAnimatedStyle(() => {
    const frame = reduceMotion ? side : surfaceFrame(rail, side, progress.value);
    return { left: side.x - frame.x, top: side.y - frame.y, height: sideAbove.value.height };
  });
  // The glass hands over to the panel colour by the time the rail has gone (the glass sits on opaque paper).
  const panelShown = useDerivedValue(() => reduceMotion ? 1 : 1 - railFade(progress.value));
  const railStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 - progress.value : railFade(progress.value),
  }));
  const toggleStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const frame = toggleFrame(rail, side, reduceMotion ? (p >= 0.5 ? 1 : 0) : p);
    return { left: frame.x, top: frame.y, opacity: reduceMotion ? Math.abs(1 - 2 * p) : 1 };
  });

  const edgeSwipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: 12,
    failOffsetY: [-30, 30],
    onDeactivate: ({ canceled, translationX, translationY }) => {
      if (!canceled && translationX > ipad.edgeSwipe && translationX > Math.abs(translationY) * 1.5) setOpen(true);
    },
  });

  const sidebarLive = open && !morph;
  const railLive = resting;

  return (
    <MorphContext value={morphState}>
      <View style={[styles.shell, { backgroundColor: color.paper[tone] }]} testID="ipad-shell">
        <Animated.View
          style={[styles.content, contentStyle]}
          accessibilityElementsHidden={covered}
          importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
        >
          <ShellSurface wide covered={covered} />
        </Animated.View>
        {!pushes && (
          <Animated.View pointerEvents={open ? "auto" : "none"} style={[StyleSheet.absoluteFill, scrimStyle]}>
            <Pressable accessible={false} testID="ipad-scrim" onPress={dismiss}
              style={[StyleSheet.absoluteFill, { backgroundColor: scrim[tone] }]} />
          </Animated.View>
        )}
        {!open && (
          <GestureDetector gesture={edgeSwipe}>
            <View accessible={false} testID="ipad-edge" style={[styles.edge, { top: screen.top }]} />
          </GestureDetector>
        )}
        {reduceMotion && <RailSurface rail={rail} tone={tone} progress={progress} />}
        <Animated.View pointerEvents="box-none" style={[styles.surface, { boxShadow: surfaceShadow[tone] }, surfaceStyle]}>
          <View pointerEvents="box-none" style={styles.clip}>
            <SurfaceFill tone={tone} panelShown={panelShown} />
            <Animated.View
              testID="spaces-panel"
              pointerEvents={sidebarLive ? "box-none" : "none"}
              accessibilityElementsHidden={!sidebarLive}
              importantForAccessibility={sidebarLive ? "auto" : "no-hide-descendants"}
              accessibilityViewIsModal={sidebarLive && !pushes}
              onAccessibilityEscape={dismiss}
              style={[styles.sidebar, { width: side.width, opacity: reduceMotion || open || morph ? 1 : 0 }, sidebarStyle]}
            >
              <SpacesPanelContent sidebar={sidebar} />
            </Animated.View>
            <SurfaceRing tone={tone} />
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents={railLive ? "box-none" : "none"}
          accessibilityElementsHidden={!railLive}
          importantForAccessibility={railLive ? "auto" : "no-hide-descendants"}
          style={[styles.rail, { left: rail.x, top: rail.y, width: rail.width, height: rail.height }, railStyle]}
        >
          <Rail pins={pins} morph={morph} progress={progress} reduceMotion={reduceMotion}
            onScroll={(offset) => { measured.current.railScroll = offset; }} />
        </Animated.View>
        <Animated.View style={[styles.toggle, toggleStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={open ? "Hide sidebar" : "Show sidebar"}
            testID={open ? "close-spaces" : "open-spaces"}
            onPress={() => setOpen(!open)}
            style={({ pressed }) => [styles.toggleButton, pressed && { backgroundColor: color.surfaceStrong[tone] }]}
          >
            <SymbolView accessible={false} name="sidebar.left" size={22} tintColor={color.ink[tone]} />
          </Pressable>
        </Animated.View>
      </View>
    </MorphContext>
  );
}

function useMorphHold() {
  const { morph } = useLocalSearchParams<{ morph?: string }>();
  if (process.env.EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS !== "1" || morph === undefined) return undefined;
  const value = Number(morph);
  return Number.isFinite(value) ? clamp(value) : undefined;
}

const scrim = { light: "rgba(0, 0, 0, 0.14)", dark: "rgba(0, 0, 0, 0.4)" } as const;

/** Under Reduce Motion the rail keeps its own glass, fading out as the sidebar fades in where it rests. */
function RailSurface({ rail, tone, progress }: { rail: Rect; tone: "light" | "dark"; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const none = useSharedValue(0);
  return (
    <Animated.View pointerEvents="none" style={[styles.surface, {
      left: rail.x, top: rail.y, width: rail.width, height: rail.height, boxShadow: surfaceShadow[tone],
    }, style]}>
      <View style={styles.clip}>
        <SurfaceFill tone={tone} panelShown={none} />
        <SurfaceRing tone={tone} />
      </View>
    </Animated.View>
  );
}

function Rail({ pins, morph, progress, reduceMotion, onScroll }: {
  pins: readonly Space[];
  morph: Morph | null;
  progress: SharedValue<number>;
  reduceMotion: boolean;
  onScroll: (offset: number) => void;
}) {
  const shell = useShell();
  const tone = useTone();
  // The menu has closed by the time a change fails, so say so where the person is, every time.
  const { actionsFor } = useSpaceActions(!shell.panelOpen, { onFailure: (message) => Alert.alert(message) });
  // The needs-you dot leaves before its icon does, so it never trails behind.
  const dotStyle = useAnimatedStyle(() => ({ opacity: reduceMotion ? 1 : clamp(1 - progress.value * 5) }));
  return (
    <View accessibilityLabel="Pinned Spaces" style={styles.railInner} testID="ipad-rail">
      <View style={{ height: ipad.gap + ipad.toggle + ipad.gap }} />
      <View style={[styles.railLine, { backgroundColor: color.lineSubtle[tone] }]} />
      <ScrollView
        style={styles.railPins}
        contentContainerStyle={styles.railPinsContent}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        onScroll={({ nativeEvent }) => onScroll(nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {pins.map((item, index) => {
          const selected = shell.selected?.id === item.id;
          const travels = Boolean(morph?.travel[index]);
          const title = displayTitle(item);
          return (
            <View key={item.id} style={styles.pin}>
              {selected && <View style={[styles.railMark, { backgroundColor: color.ink[tone] }]} />}
              <SpaceMenu actions={actionsFor(item)} style={styles.pinMenu}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.isMain ? `${title}, Main Space` : title}
                  accessibilityValue={needsYou(item) ? { text: "Needs you" } : undefined}
                  accessibilityState={{ selected }}
                  testID={`rail-pin-${item.id}`}
                  onPress={() => shell.openSpace(item.id)}
                  // A travelling pin takes its highlight with it (PinnedRow), so the rail's copy can't hide it.
                  style={({ pressed }) => [styles.pinButton, ((selected && !travels) || pressed) && {
                    backgroundColor: color.surfaceStrong[tone],
                  }]}
                >
                  <View style={travels && styles.hidden}>
                    <PinIcon item={item} look={shell.workspace.bot?.look} size={ipad.icon} selected={selected} />
                  </View>
                </Pressable>
              </SpaceMenu>
              {needsYou(item) && (
                <Animated.View pointerEvents="none" style={[styles.dot, {
                  backgroundColor: color.action[tone], borderColor: color.raised[tone],
                }, dotStyle]} />
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Everything in the sidebar but the Pinned rows: it shows only once the surface holds it whole. */
function Reveal({ children, fill, style: own }: PropsWithChildren<{ fill?: boolean; style?: StyleProp<ViewStyle> }>) {
  const { held, morph } = useMorphState();
  const style = useAnimatedStyle(() => ({ opacity: morph ? held.value : 1 }));
  return <Animated.View style={[fill && styles.fill, own, style]}>{children}</Animated.View>;
}

/**
 * A sidebar row's name. While its Pinned row glides, it shows once the widening surface holds it whole, so the moving
 * edge never cuts it.
 */
function Name({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { edge } = useMorphState();
  const shift = useContext(NameShift);
  const start = useSharedValue(0);
  const width = useSharedValue(0);
  const nameStyle = useAnimatedStyle(() => {
    if (!shift) return { opacity: 1 };
    if (!width.value) return { opacity: 0 };
    const end = ipad.rowInset + start.value + shift.value + width.value;
    return { opacity: clamp((edge.value - end) / ipad.rowInset) };
  });
  return (
    <View style={style} onLayout={({ nativeEvent }) => { start.value = nativeEvent.layout.x; }}>
      <Animated.View style={[styles.name, nameStyle]}
        onLayout={({ nativeEvent }) => { width.value = nativeEvent.layout.width; }}>
        {children}
      </Animated.View>
    </View>
  );
}

/**
 * A Pinned row while the rail morphs: its icon, drawn at the rail's size, glides between the rail and the row,
 * and the name rides beside it, staying clear of the icon while it's still larger than the row's.
 */
function PinnedRow({ item, index, render }: { item: Space; index: number; render: (bare: boolean) => ReactNode }) {
  const shell = useShell();
  const tone = useTone();
  const { progress, held, morph } = useMorphState();
  const travel = morph?.travel[index] ?? null;
  // The row follows its pin's path; the name rides further right while the icon is still larger than the row's.
  const glide = useDerivedValue(() => travel ? lerp(travel.from.x, travel.to.x, progress.value) - travel.to.x : 0);
  const extra = useDerivedValue(() => travel ? lerp(travel.from.width, travel.to.width, progress.value) - travel.to.width : 0);
  const nameShift = useDerivedValue(() => glide.value + extra.value);
  const moveStyle = useAnimatedStyle(() => {
    if (!travel) return { opacity: morph ? held.value : 1, transform: [{ translateX: 0 }, { translateY: 0 }] };
    return {
      opacity: 1,
      transform: [{ translateX: glide.value }, { translateY: lerp(travel.from.y, travel.to.y, progress.value) - travel.to.y }],
    };
  });
  const labelStyle = useAnimatedStyle(() => {
    if (!travel) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] };
    return { opacity: progress.value, transform: [{ translateX: extra.value }, { translateY: extra.value / 2 }] };
  });
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: travel ? lerp(1, travel.to.width / travel.from.width, progress.value) : 1 }],
  }));
  const highlightStyle = useAnimatedStyle(() => ({ opacity: held.value }));
  const tileStyle = useAnimatedStyle(() => ({ opacity: railFade(progress.value) }));
  const selected = shell.selected?.id === item.id;

  // One tree whether or not the pin travels, so the row never remounts as a morph starts or ends: a remount would
  // rebuild its menu, and an icon's exiting shimmer would keep the old row on screen as a ghost.
  return (
    <View>
      {travel && selected && (
        <Animated.View style={[styles.rowHighlight, { backgroundColor: color.selection[tone] }, highlightStyle]} />
      )}
      <Animated.View style={moveStyle}>
        <Animated.View style={labelStyle}>
          <NameShift.Provider value={travel && nameShift}>{render(travel !== null)}</NameShift.Provider>
        </Animated.View>
        {travel && (
          // The copy leaves the moment the morph ends, where the rail's or row's own icon takes over.
          <LayoutAnimationConfig skipExiting>
            <Animated.View pointerEvents="none" style={[styles.travellingIcon, {
              top: (morph!.rowHeight - ipad.rowIcon) / 2,
            }, iconStyle]}>
              {selected && (
                <Animated.View style={[styles.travellingTile, { backgroundColor: color.surfaceStrong[tone] }, tileStyle]} />
              )}
              <PinIcon item={item} look={shell.workspace.bot?.look} size={ipad.icon} />
              {selected && !item.isMain && (
                // The rail's filled drawing hands over to the row's outlined one as the rail fades.
                <Animated.View style={[StyleSheet.absoluteFill, tileStyle]}>
                  <PinIcon item={item} look={shell.workspace.bot?.look} size={ipad.icon} selected still />
                </Animated.View>
              )}
            </Animated.View>
          </LayoutAnimationConfig>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  fill: { flex: 1 },
  content: { flex: 1 },
  edge: { position: "absolute", left: 0, bottom: 0, width: ipad.edgeZone },
  surface: { position: "absolute", borderRadius: ipad.radius, borderCurve: "continuous" },
  clip: { ...StyleSheet.absoluteFill, overflow: "hidden", borderRadius: ipad.radius, borderCurve: "continuous" },
  sidebar: { position: "absolute" },
  rail: { position: "absolute", borderRadius: ipad.radius, borderCurve: "continuous", overflow: "hidden" },
  railInner: { flex: 1, alignItems: "center" },
  railLine: { width: 28, height: 1 },
  railPins: { alignSelf: "stretch" },
  railPinsContent: { alignItems: "center", gap: ipad.gap, paddingTop: ipad.gap, paddingBottom: ipad.gap },
  pin: { width: ipad.rail, height: ipad.item, alignItems: "center", justifyContent: "center" },
  pinMenu: { width: ipad.item, height: ipad.item },
  pinButton: {
    width: ipad.item, height: ipad.item, borderRadius: 18, borderCurve: "continuous",
    alignItems: "center", justifyContent: "center",
  },
  railMark: { position: "absolute", left: 0, top: 14, bottom: 14, width: 3, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  dot: {
    position: "absolute", top: 3, right: (ipad.rail - ipad.item) / 2 + 3, width: 13, height: 13, borderRadius: 6.5,
    borderWidth: 2,
  },
  hidden: { opacity: 0 },
  toggle: { position: "absolute" },
  toggleButton: {
    width: ipad.toggleWidth, height: ipad.toggle, borderRadius: 16, borderCurve: "continuous",
    alignItems: "center", justifyContent: "center",
  },
  rowHighlight: { ...StyleSheet.absoluteFill, borderRadius: 14, borderCurve: "continuous" },
  name: { alignSelf: "flex-start", maxWidth: "100%" },
  travellingIcon: { position: "absolute", left: ipad.rowPadding, transformOrigin: "top left" },
  /** The rail's selected tile, carried with its icon and fading with the rail. */
  travellingTile: {
    position: "absolute", left: (ipad.icon - ipad.item) / 2, top: (ipad.icon - ipad.item) / 2,
    width: ipad.item, height: ipad.item, borderRadius: 18, borderCurve: "continuous",
  },
});
