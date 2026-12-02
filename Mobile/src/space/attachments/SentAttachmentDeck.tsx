import type { Attachment } from "@botto/core/contract";
import { safeArtifactFilename } from "@botto/core/presentation";
import { color, space } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo, Image, Pressable, ScrollView, StyleSheet, Text, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { textStyle } from "../../design/fonts";
import type { SpaceTone } from "../ReplyText";
import type { SentAttachmentPreview } from "./sentAttachmentPreviews";

const cardWidth = 204;
const cardHeight = 264;
const fanMargin = 32;
const visibleDepth = 3;

function pose(distance: number, reduced: boolean) {
  const side = distance < 0 ? -1 : 1;
  const depth = Math.abs(distance);
  const tucked = Math.min(depth, 1);
  const deeper = Math.min(Math.max(depth - 1, 0), 1);
  const swing = !reduced && distance < 0 && depth < 1 ? Math.sin(Math.PI * depth) : 0;
  return {
    opacity: Math.min(visibleDepth - depth, 1),
    transform: [
      { translateX: side * (26 * tucked + 9 * deeper) - cardWidth * 0.55 * swing },
      { scale: 1 - 0.07 * tucked - 0.05 * deeper },
      { rotate: `${-7 * swing}deg` },
      { perspective: 700 },
      { rotateY: `${reduced ? 0 : side * tucked * 16}deg` },
    ],
    zIndex: visibleDepth - depth,
  };
}

/** The transparent native pager owns touch and accessibility. The fan beneath it only draws. */
export function SentAttachmentDeck({ files, previews, tone, onOpen }: {
  files: readonly Attachment[];
  previews?: ReadonlyMap<string, SentAttachmentPreview>;
  tone: SpaceTone;
  onOpen?: (index: number) => void;
}) {
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(true);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const multiple = files.length > 1;
  const front = Math.round(progress);
  useEffect(() => {
    let watching = true;
    let observedChange = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      observedChange = true;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (watching && !observedChange) setReduced(value);
    }).catch(() => {});
    return () => { watching = false; subscription.remove(); };
  }, []);

  function update(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setProgress(Math.min(Math.max(event.nativeEvent.contentOffset.x / cardWidth, 0), files.length - 1));
  }

  function move(index: number) {
    if (index < 0 || index >= files.length) return;
    pager.current?.scrollTo({ x: index * cardWidth, animated: !reduced });
    if (reduced) setProgress(index);
  }

  return (
    <View testID="sent-attachment-stack" style={[styles.deck, multiple && styles.fan]}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={styles.behind}>
        {files.map((file, index) => {
          const distance = index - progress;
          if (Math.abs(distance) >= visibleDepth) return null;
          const preview = previews?.get(file.path);
          const image = file.mimeType.startsWith("image/");
          const name = safeArtifactFilename(file.name);
          return (
            <View key={index} style={[styles.card, { backgroundColor: color.surface[tone] }, pose(distance, reduced)]}>
              <View style={styles.face}>
                {preview?.thumbnail ? (
                  <Image source={{ uri: preview.thumbnail }} resizeMode={image ? "cover" : "contain"} style={styles.image} />
                ) : preview?.excerpt ? (
                  <Text numberOfLines={13} style={styles.paper}>{preview.excerpt}</Text>
                ) : (
                  <View style={styles.named}>
                    <SymbolView name={image ? "photo" : "doc"} size={22} tintColor={color.inkSecondary[tone]} accessible={false} />
                    <Text numberOfLines={2} ellipsizeMode="middle" style={[styles.name, { color: color.ink[tone] }]}>{name}</Text>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>
      <ScrollView ref={pager} testID="sent-attachment-pager" style={styles.pager}
        horizontal pagingEnabled directionalLockEnabled scrollEnabled={multiple}
        bounces={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
        onScroll={multiple ? update : undefined} onMomentumScrollEnd={multiple ? update : undefined} scrollEventThrottle={16}>
        {files.map((file, index) => (
          <View key={index} accessibilityElementsHidden={index !== front}
            importantForAccessibility={index !== front ? "no-hide-descendants" : "auto"}>
            <Pressable style={styles.page} accessibilityRole="button" accessibilityLabel={`Open ${safeArtifactFilename(file.name)}`}
              accessibilityValue={multiple ? { text: `${index + 1} of ${files.length}` } : undefined}
              accessibilityActions={[
                ...(index > 0 ? [{ name: "previous", label: "Previous file" }] : []),
                ...(index + 1 < files.length ? [{ name: "next", label: "Next file" }] : []),
              ]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "previous") move(index - 1);
                if (nativeEvent.actionName === "next") move(index + 1);
              }}
              disabled={!onOpen} onPress={onOpen ? () => onOpen(index) : undefined} />
          </View>
        ))}
      </ScrollView>
      {multiple && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.count}>
          <Text style={styles.countText}>{front + 1} of {files.length}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { width: cardWidth, height: cardHeight + 8, paddingVertical: 4 },
  fan: { width: cardWidth + fanMargin },
  behind: { position: "absolute", top: 4, left: 0, width: cardWidth, height: cardHeight },
  card: {
    ...StyleSheet.absoluteFill, borderRadius: 22,
    shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 5, shadowOffset: { width: 0, height: 1 },
  },
  face: { flex: 1, borderRadius: 22, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  paper: { ...textStyle("caption"), flex: 1, padding: space[3], backgroundColor: "#fff", color: "#191919" },
  named: { flex: 1, gap: space[2], alignItems: "center", justifyContent: "center", paddingHorizontal: space[2] },
  name: { ...textStyle("caption"), textAlign: "center" },
  pager: { width: cardWidth, height: cardHeight },
  page: { width: cardWidth, height: cardHeight },
  count: {
    position: "absolute", bottom: 14, right: fanMargin + 10, alignItems: "center",
    borderRadius: 16, paddingVertical: 4, paddingHorizontal: 8, backgroundColor: "rgba(0,0,0,0.62)",
  },
  countText: { ...textStyle("caption"), color: "#fff", fontWeight: "600" },
});
