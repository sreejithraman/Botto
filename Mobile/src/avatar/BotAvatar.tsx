import type { BotLook } from "@botto/core/contract";
import { Canvas, Picture, Skia, type SkPicture } from "@shopify/react-native-skia";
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
  const [failedMaterial, setFailedMaterial] = useState<{ key: string; until: number }>();
  const liveKey = useMemo(() => material && JSON.stringify([resolved.definition, resolved.color, material]),
    [material, resolved.color, resolved.definition]);
  const materialCoolingDown = failedMaterial !== undefined && failedMaterial.key === liveKey;
  const playing = useAvatarLiveSlot(policy === "live" && motion === "live" && size >= 64 && !materialCoolingDown);
  const nativeLive = playing && !material;

  useEffect(() => {
    if (!failedMaterial) return;
    const timer = setTimeout(() => setFailedMaterial(undefined), Math.max(0, failedMaterial.until - Date.now()));
    return () => clearTimeout(timer);
  }, [failedMaterial]);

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
  const geometry = nativeLive && tick?.base === stableGeometry && tick.frame ? tick.frame : stableGeometry;
  // Leave room for live ribbons, and for a still's shadow, glow or one-pixel rim.
  const pad = nativeLive ? Math.ceil(size * 0.5) : finish.host ? Math.ceil(size * 0.15) : finish.edge ? 1 / pixelRatio : 0;
  const picture = useMemo(() => avatarPicture(geometry, finish, size, pixelRatio, resolved.color, pad),
    [finish, geometry, pad, pixelRatio, resolved.color, size]);

  const fallback = stillRequest
    ? <StillMaterialFace request={stillRequest} enabled={policy !== "suspended"} picture={picture}
        size={size} pad={pad} edge={finish.edge} pixelRatio={pixelRatio} />
    : <AvatarCanvas picture={picture} size={size} pad={pad} />;

  const overlay = hasOverlay(presentation.activity);
  const tool = presentation.activity === "tools";
  const anchor = useMemo(() => overlay ? cueAnchor(stableGeometry, !tool) : undefined, [overlay, stableGeometry, tool]);
  const markFailed = useCallback(() => {
    if (liveKey !== undefined) setFailedMaterial({ key: liveKey, until: Date.now() + materialRetryMs });
  }, [liveKey]);
  const elapsed = Math.max(0, (tick?.now ?? Date.now()) - presentation.enteredAt) / 1_000;

  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityLabel && presentation.activity === "offline" ? { text: "Offline" } : undefined}>
      <View accessibilityElementsHidden style={{ width: size, height: size }}>
        {playing && liveInput
          ? <LiveMaterialFace key={liveKey} input={liveInput} size={size} fallback={fallback} onFailure={markFailed} />
          : fallback}
        {anchor && (
          <ActivityCue activity={presentation.activity} anchor={anchor} size={size} appearance={appearance}
            elapsed={elapsed} live={cueMoves} minimumTop={minimumCueTop} />
        )}
      </View>
    </View>
  );
}

function AvatarCanvas({ picture, size, pad }: { picture: SkPicture; size: number; pad: number }) {
  return (
    <Canvas style={{
      position: "absolute", left: -pad, top: -pad, width: size + 2 * pad, height: size + 2 * pad,
    }}>
      <Picture picture={picture} />
    </Canvas>
  );
}

function StillMaterialFace({
  request, enabled, picture, size, pad, edge, pixelRatio,
}: {
  request: MaterialRequest;
  enabled: boolean;
  picture: SkPicture;
  size: number;
  pad: number;
  edge: string | undefined;
  pixelRatio: number;
}) {
  const { host, png } = useMaterialStill(request, enabled);
  const rendered = useMemo(() => {
    if (!png) return undefined;
    const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(png));
    return image ? materialPicture(image, size, edge, pixelRatio, pad) : undefined;
  }, [edge, pad, pixelRatio, png, size]);
  return (
    <>
      <AvatarCanvas picture={rendered ?? picture} size={size} pad={pad} />
      {host && <HiddenMaterialRenderer bridge={host} />}
    </>
  );
}
