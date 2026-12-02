import type { BotLook } from "@botto/core/contract";
import { Canvas, Picture, Skia } from "@shopify/react-native-skia";
import { DONE_TURN_S, createAnimator } from "open-bot-avatar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PixelRatio, View, useColorScheme } from "react-native";
import { ActivityCue, hasOverlay } from "./ActivityCue";
import { avatarGeometry, type AvatarGeometry } from "./geometry";
import { avatarFinish, drawnLook, isMaterial } from "./look";
import { materialRetryMs, type MaterialRequest } from "./materialCache";
import { HiddenMaterialRenderer, LiveMaterialFace, useMaterialStill } from "./materialViews";
import { useAvatarLiveSlot, useAvatarMotionPolicy } from "./motionPolicy";
import { avatarPicture, cueAnchor, materialPicture } from "./painter";
import { avatarPose, engineState } from "./pose";
import { idleAvatar, type AvatarPresentation } from "./presentation";

export interface BotAvatarProps {
  readonly look?: BotLook;
  readonly size: number;
  /** Live motion is for large feature faces. Rows, headers and picker tiles use the default still. */
  readonly motion?: "still" | "live";
  readonly presentation?: AvatarPresentation;
  /** Omit when the surrounding control already names the bot. */
  readonly accessibilityLabel?: string;
  /** Minimum top edge of a cue, in points relative to the face. */
  readonly minimumCueTop?: number;
}

export function BotAvatar({
  look, size, motion = "still", presentation = idleAvatar, accessibilityLabel, minimumCueTop,
}: BotAvatarProps) {
  const appearance = useColorScheme() === "dark" ? "dark" : "light";
  const resolved = useMemo(() => drawnLook(look), [look]);
  const material = isMaterial(resolved.texture) ? resolved.texture : undefined;
  const finish = useMemo(() => avatarFinish(resolved.texture, resolved.color, size), [resolved.texture, resolved.color, size]);
  const policy = useAvatarMotionPolicy();
  const pixelRatio = PixelRatio.get();
  const [retryUntil, setRetryUntil] = useState(0);
  const [liveReady, setLiveReady] = useState<string>();
  const liveKey = useMemo(() => material && JSON.stringify([resolved.definition, resolved.color, material]),
    [material, resolved.color, resolved.definition]);
  const playing = useAvatarLiveSlot(policy === "live" && motion === "live" && size >= 64 && retryUntil === 0);
  const nativeLive = playing && !material;

  useEffect(() => {
    if (retryUntil === 0) return;
    const timer = setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [retryUntil]);

  useEffect(() => {
    if (!playing) setLiveReady(undefined);
  }, [playing]);

  const [poseClock, setPoseClock] = useState(0);
  useEffect(() => {
    if (!playing || presentation.activity !== "succeeded") return;
    const end = presentation.enteredAt + DONE_TURN_S * 1_000;
    const wait = end - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(() => setPoseClock(end), wait + 1);
    return () => clearTimeout(timer);
  }, [playing, presentation.activity, presentation.enteredAt]);

  const pose = avatarPose(presentation, resolved.mood, Math.max(Date.now(), poseClock), !playing);
  const state = engineState(pose.state);
  const stableGeometry = useMemo(() => avatarGeometry(resolved.definition, {
    color: finish.body, depth: finish.depth, state, mood: pose.mood, time: 0, reducedMotion: true,
  }), [resolved.definition, finish.body, finish.depth, state, pose.mood]);

  const [tick, setTick] = useState<{ base: AvatarGeometry; frame?: AvatarGeometry; now: number }>();
  const [animator] = useState(createAnimator);
  const cueMoves = playing && (presentation.activity === "tools" || presentation.activity === "unavailable");
  useEffect(() => {
    if (!nativeLive && !cueMoves) return;
    let request: number;
    let last = -Infinity;
    const frame = (time: number) => {
      if (time - last >= 32) {
        last = time;
        const now = Date.now();
        const next = nativeLive ? avatarGeometry(resolved.definition, {
          ...animator.step({ now: time, target: null, reducedMotion: false, state, mood: pose.mood }),
          color: finish.body, depth: finish.depth, state, mood: pose.mood, time: time / 1_000,
          ...(pose.state === "done" && { stateAge: Math.max(0, now - presentation.enteredAt) / 1_000 }),
        }) : undefined;
        setTick({ base: stableGeometry, now, frame: next });
      }
      request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [animator, cueMoves, finish.body, finish.depth, nativeLive, pose.mood, pose.state,
    presentation.enteredAt, resolved.definition, stableGeometry, state]);
  useEffect(() => {
    if (!nativeLive) animator.reset();
  }, [animator, nativeLive]);

  const liveInput = useMemo(() => material ? {
    definition: resolved.definition, color: resolved.color, texture: material, state: pose.state, mood: pose.mood,
  } : undefined, [material, pose.mood, pose.state, resolved.color, resolved.definition]);
  const stillRequest = useMemo<MaterialRequest | undefined>(() => liveInput && {
    ...liveInput, pixels: Math.min(1024, Math.max(1, Math.round(size * pixelRatio))),
  }, [liveInput, pixelRatio, size]);
  const showLive = playing && liveKey !== undefined && liveReady === liveKey;
  const layers = useMaterialStill(showLive ? undefined : stillRequest, Boolean(material) && policy !== "suspended");

  const image = useMemo(() => {
    if (!layers.png) return undefined;
    return Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(layers.png)) ?? undefined;
  }, [layers.png]);
  const geometry = nativeLive && tick?.base === stableGeometry && tick.frame ? tick.frame : stableGeometry;
  const picture = useMemo(() => image
    ? materialPicture(image, size, finish.edge, pixelRatio)
    : avatarPicture(geometry, finish, size, pixelRatio, resolved.color),
  [finish, geometry, image, pixelRatio, resolved.color, size]);

  const overlay = hasOverlay(presentation.activity);
  const tool = presentation.activity === "tools";
  const anchor = useMemo(() => overlay ? cueAnchor(stableGeometry, !tool) : undefined, [overlay, stableGeometry, tool]);
  const markReady = useCallback(() => setLiveReady(liveKey), [liveKey]);
  const markFailed = useCallback(() => {
    setLiveReady(undefined);
    setRetryUntil(Date.now() + materialRetryMs);
  }, []);
  const elapsed = Math.max(0, (tick?.now ?? Date.now()) - presentation.enteredAt) / 1_000;

  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityLabel && presentation.activity === "offline" ? { text: "Offline" } : undefined}>
      <View accessibilityElementsHidden style={{ width: size, height: size }}>
        {!showLive && <Canvas style={{ width: size, height: size }}><Picture picture={picture} /></Canvas>}
        {playing && liveInput && (
          <LiveMaterialFace key={liveKey} input={liveInput} visible={showLive} onReady={markReady} onFailure={markFailed} />
        )}
        {anchor && (
          <ActivityCue activity={presentation.activity} anchor={anchor} size={size} appearance={appearance}
            elapsed={elapsed} live={cueMoves} minimumTop={minimumCueTop} />
        )}
        {layers.host && <HiddenMaterialRenderer bridge={layers.host} />}
      </View>
    </View>
  );
}
