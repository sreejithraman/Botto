import type { Attachment, Message } from "@botto/core/contract";
import { artifactTextPreviewNotice, decodeArtifactTextAsync, safeArtifactFilename } from "@botto/core/presentation";
import { color, space } from "@botto/core/tokens";
import { Button, Host, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityIdentifier, buttonBorderShape, buttonStyle, disabled, font, foregroundStyle, frame,
  glassEffect, labelStyle, menuIndicator, menuStyle,
} from "@expo/ui/swift-ui/modifiers";
import { shareAsync } from "expo-sharing";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo, ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BottoFiles, { PreviewSwipeEdge, QuickLook, TextReader, ZoomableImage } from "../../../modules/botto-files";
import { textStyle } from "../../design/fonts";
import type { SpaceTone } from "../ReplyText";
import { currentFileOrigin, type ArtifactSource } from "./artifactSource";
import { type ArtifactPreviewText, type PreparedArtifact, useArtifactReader } from "./useArtifactReader";

export interface ArtifactSelection {
  readonly producer: Message;
  readonly files: readonly Attachment[];
  readonly index: number;
  readonly transient: boolean;
}

type Output = { readonly kind: "save" | "share"; readonly uri: string };

export function ArtifactReader({ selection, source, tone, onClose }: {
  selection: ArtifactSelection;
  source: ArtifactSource;
  tone: SpaceTone;
  onClose: () => void;
}) {
  const { files, producer, transient } = selection;
  const [request, setRequest] = useState({ index: selection.index, force: false });
  const { index } = request;
  const [layoutWidth, setLayoutWidth] = useState<number>();
  const window = useWindowDimensions();
  const width = layoutWidth ?? window.width;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const initialOffset = useRef({ x: width * index, y: 0 });
  const paging = useRef({ width, index });
  const output = useRef<Output>(undefined);
  const live = useRef(true);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [zoomed, setZoomed] = useState(false);
  const [quickLookPages, setQuickLookPages] = useState<ReadonlyMap<number, string>>(new Map());
  const holding = useCallback((uri: string) => output.current?.uri === uri, []);
  const { prepared, active, loading, error } = useArtifactReader(source, producer, transient, files, request, holding);
  const reloadAvailable = Boolean(currentFileOrigin(source, producer));
  const retry = () => setRequest({ index, force: Boolean(active) });

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      const operation = output.current;
      if (operation?.kind === "save") void BottoFiles.cancelSave(operation.uri).catch(() => {});
    };
  }, []);

  function move(next: number) {
    if (next < 0 || next >= files.length || output.current) return;
    scroll.current?.scrollTo({ x: width * next, animated: false });
    pageChanged(next);
  }

  function pageChanged(next: number) {
    if (next === index || next < 0 || next >= files.length || output.current) return;
    setRequest({ index: next, force: false });
    setZoomed(false);
    setExportError(undefined);
    paging.current.index = next;
  }

  function settle(event: NativeSyntheticEvent<NativeScrollEvent>) {
    pageChanged(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  function quickLookAttached(page: number, uri: string) {
    setQuickLookPages((pages) => pages.get(page) === uri ? pages : new Map(pages).set(page, uri));
  }

  function endDrag(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, targetContentOffset } = event.nativeEvent;
    if (!targetContentOffset || Math.abs(contentOffset.x - targetContentOffset.x) <= 1) settle(event);
  }

  async function exportFile(kind: Output["kind"]) {
    if (!active || output.current || loading) return;
    const { uri } = active;
    output.current = { uri, kind };
    setExporting(true);
    setExportError(undefined);
    try {
      if (kind === "save") await BottoFiles.save(uri);
      else await shareAsync(uri);
    } catch {
      if (live.current) setExportError(kind === "save" ? "Couldn’t save this file. Try again." : "Couldn’t share this file. Try again.");
    } finally {
      output.current = undefined;
      if (live.current) setExporting(false);
      else void BottoFiles.release(uri).catch(() => {});
    }
  }

  const action = color.action[tone];
  const words = color.ink[tone];
  const currentFile = files[index]!;
  const disabledActions = !active || loading || exporting;
  const paged = files.length > 1;
  const showsQuickLookPaging = paged && active !== undefined &&
    (active.kind === "quickLook" || quickLookPages.get(index) === active.uri);
  const swipeEdges = showsQuickLookPaging && !exporting;
  const hasGlass = Number.parseInt(String(Platform.Version), 10) >= 26;
  const control = [
    buttonStyle(hasGlass ? "plain" : "bordered"), buttonBorderShape("circle"), labelStyle("iconOnly"),
    font({ size: 16, weight: "semibold" }), foregroundStyle(words), frame({ width: 44, height: 44 }),
    ...(hasGlass ? [glassEffect({ glass: { variant: "regular" }, shape: "circle" })] : []),
  ];
  return (
    <Modal visible presentationStyle="pageSheet" animationType="slide"
      supportedOrientations={["portrait", "portrait-upside-down", "landscape"]}
      onRequestClose={() => { if (!output.current) onClose(); }}>
      <SafeAreaView edges={["top", "bottom", "left", "right"]} style={[styles.reader, { backgroundColor: color.paper[tone] }]}>
        <View style={styles.header} testID="artifact-preview">
          <Host matchContents>
            <Button label="Close" systemImage="xmark" onPress={onClose}
              modifiers={[...control, disabled(exporting), accessibilityIdentifier("artifact-done")]} />
          </Host>
          <View style={styles.title}>
            <Text accessibilityRole="header" testID="artifact-title" numberOfLines={window.fontScale >= 1.6 ? 2 : 1}
              ellipsizeMode="middle" maxFontSizeMultiplier={1.65}
              style={[styles.titleWords, { color: words }]}>{active?.name ?? safeArtifactFilename(currentFile.name)}</Text>
            {paged && (
              <Text accessibilityRole={showsQuickLookPaging ? undefined : "adjustable"}
                accessibilityLabel={`Attachment ${index + 1} of ${files.length}`}
                accessibilityActions={showsQuickLookPaging ? undefined : [
                  ...(index > 0 ? [{ name: "decrement" }] : []),
                  ...(index + 1 < files.length ? [{ name: "increment" }] : []),
                ]}
                onAccessibilityAction={({ nativeEvent: { actionName } }) => {
                  if (actionName === "increment") move(index + 1);
                  if (actionName === "decrement") move(index - 1);
                }}
                testID="artifact-page" maxFontSizeMultiplier={1.65}
                style={[styles.count, { color: color.inkSecondary[tone] }]}>{index + 1} of {files.length}</Text>
            )}
          </View>
          <Host matchContents>
            <Menu label="Actions" systemImage="ellipsis"
              modifiers={[menuStyle("button"), menuIndicator("hidden"), ...control,
                disabled(disabledActions), accessibilityIdentifier("artifact-actions")]}>
              <Button label="Save to Files" systemImage="square.and.arrow.down" modifiers={[accessibilityIdentifier("artifact-save")]}
                onPress={() => void exportFile("save")} />
              <Button label="Share" systemImage="square.and.arrow.up" modifiers={[accessibilityIdentifier("artifact-share")]}
                onPress={() => void exportFile("share")} />
              {reloadAvailable && <Button label="Reload from Bot" systemImage="arrow.clockwise" onPress={retry} />}
            </Menu>
          </Host>
        </View>

        {active && loading && <ActivityIndicator accessibilityLabel="Reloading file" color={action} />}
        {exportError && <Text accessibilityRole="alert" style={[styles.status, { color: color.error[tone] }]}>{exportError}</Text>}
        {active && error && <Text accessibilityRole="alert" style={[styles.status, { color: color.error[tone] }]}>{error}</Text>}

        <View style={styles.reader} onLayout={({ nativeEvent }) => setLayoutWidth(nativeEvent.layout.width)}>
          <ScrollView ref={scroll} horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false}
            automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
            contentOffset={initialOffset.current} scrollEnabled={paged && !zoomed && !exporting}
            onContentSizeChange={() => {
              if (paging.current.width === width) return;
              paging.current.width = width;
              scroll.current?.scrollTo({ x: width * paging.current.index, animated: false });
            }}
            onScrollEndDrag={endDrag} onMomentumScrollEnd={settle}
            style={styles.reader} testID="artifact-pager">
            {files.map((file, page) => {
              const activePage = page === index;
              const staged = prepared.get(page);
              return (
                <View key={file.path} style={[styles.page, { width }]} accessibilityElementsHidden={!activePage}>
                  {staged && (activePage || staged.kind !== "text" || staged.decoded) ? (
                    <ArtifactPage key={staged.uri} file={staged} tone={tone} paged={paged} active={activePage}
                      quickLookShown={quickLookPages.get(page) === staged.uri}
                      zoomChanged={activePage ? setZoomed : undefined}
                      onQuickLookAttached={() => quickLookAttached(page, staged.uri)} />
                  ) : (activePage ? loading : Math.abs(page - index) === 1) ? (
                    <View style={styles.message}>
                      <ActivityIndicator color={action} />
                      <Text style={[styles.body, { color: words }]}>Opening file…</Text>
                    </View>
                  ) : activePage && error ? (
                    <View style={styles.message} testID="artifact-error">
                      <Text accessibilityRole="alert" style={[styles.body, { color: words }]}>{error}</Text>
                      <Pressable accessibilityRole="button" style={styles.control} onPress={retry}>
                        <Text style={[styles.body, { color: action }]}>Try Again</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
          {swipeEdges && index > 0 && (
            <PreviewSwipeEdge step={-1} onSwipe={() => move(index - 1)}
              style={[styles.edge, styles.leftEdge]} testID="artifact-previous-edge" />
          )}
          {swipeEdges && index + 1 < files.length && (
            <PreviewSwipeEdge step={1} onSwipe={() => move(index + 1)}
              style={[styles.edge, styles.rightEdge]} testID="artifact-next-edge" />
          )}
        </View>
        {showsQuickLookPaging && (
          <View style={[styles.paging, { borderColor: color.lineSubtle[tone] }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous file" style={styles.control}
              disabled={index === 0 || exporting} onPress={() => move(index - 1)}>
              <SymbolView name="chevron.left" size={18} tintColor={index === 0 ? color.inkTertiary[tone] : action} accessible={false} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Next file" style={styles.control}
              disabled={index + 1 === files.length || exporting} onPress={() => move(index + 1)}>
              <SymbolView name="chevron.right" size={18} tintColor={index + 1 === files.length ? color.inkTertiary[tone] : action} accessible={false} />
            </Pressable>
          </View>
        )}

      </SafeAreaView>
    </Modal>
  );
}

function ArtifactPage({ file, tone, paged, active, quickLookShown, zoomChanged, onQuickLookAttached }: {
  file: PreparedArtifact;
  tone: SpaceTone;
  paged: boolean;
  active: boolean;
  quickLookShown: boolean;
  zoomChanged?: (zoomed: boolean) => void;
  onQuickLookAttached: () => void;
}) {
  const [imagePreview, setImagePreview] = useState<"image" | "checking" | "quickLook" | "unsupported">("image");
  useEffect(() => {
    if (imagePreview !== "checking") return;
    let live = true;
    void BottoFiles.canPreview(file.uri).then(
      (available) => { if (live) setImagePreview(available ? "quickLook" : "unsupported"); },
      () => { if (live) setImagePreview("unsupported"); },
    );
    return () => { live = false; };
  }, [file.uri, imagePreview]);

  if (file.kind === "text") return <ArtifactTextPage file={file} tone={tone} active={active} />;
  if (file.kind === "image" && imagePreview === "image") {
    return (
      <ZoomableImage uri={file.uri} filename={file.name} style={styles.reader} testID="artifact-image"
        onZoomChanged={({ nativeEvent }) => zoomChanged?.(nativeEvent.zoomed)}
        onDecodeFailed={() => setImagePreview("checking")} />
    );
  }
  if (file.kind === "image" && imagePreview === "checking") return null;
  if (file.kind === "quickLook" || file.kind === "pdf" || imagePreview === "quickLook") {
    // After its first presentation, Quick Look takes every touch inside its frame, even under views above it,
    // so the swipe edges sit beside it rather than over it.
    const reservesEdges = paged && (file.kind !== "pdf" || quickLookShown);
    return <QuickLook uri={file.uri} preferPDF={file.kind === "pdf" && paged}
      onZoomChanged={({ nativeEvent }) => zoomChanged?.(nativeEvent.zoomed)}
      onQuickLookAttached={onQuickLookAttached}
      style={[styles.reader, reservesEdges && styles.quickLookInset]}
      accessibilityLabel="Artifact preview" testID="artifact-quick-look" />;
  }
  return <ArtifactUnavailable title={file.kind === "empty" ? "Empty File" : "Preview Unavailable"} tone={tone} />;
}

function ArtifactTextPage({ file, tone, active }: {
  file: Extract<PreparedArtifact, { kind: "text" }>; tone: SpaceTone; active: boolean;
}) {
  const { uri, mimeType, textKind, decoded: prepared } = file;
  const monospaced = textKind !== "markdown";
  const [result, setResult] = useState<ArtifactPreviewText | { error: "stagingRead" }>();
  useEffect(() => {
    if (prepared) return;
    const attempt = new AbortController();
    void BottoFiles.stagedBytes(uri)
      .then((bytes) => decodeArtifactTextAsync(new Uint8Array(bytes), mimeType, attempt.signal))
      .then((decoded) => { if (!attempt.signal.aborted) setResult(decoded); })
      .catch(() => { if (!attempt.signal.aborted) setResult({ error: "stagingRead" }); });
    return () => attempt.abort();
  }, [mimeType, prepared, uri]);

  const decoded = prepared ?? result;
  const truncated = decoded !== undefined && "truncated" in decoded && decoded.truncated === true;
  useEffect(() => {
    if (active && truncated) AccessibilityInfo.announceForAccessibility(artifactTextPreviewNotice);
  }, [active, truncated]);
  if (!decoded) {
    return (
      <View style={styles.message}>
        <ActivityIndicator color={color.action[tone]} />
        <Text style={[styles.body, { color: color.ink[tone] }]}>Opening file…</Text>
      </View>
    );
  }
  if ("text" in decoded) {
    return (
      <View style={styles.reader}>
        {truncated && (
          <Text style={[styles.status, { color: color.inkSecondary[tone] }]}>
            {artifactTextPreviewNotice}
          </Text>
        )}
        <TextReader style={styles.reader} text={decoded.text} appearance={tone} monospaced={monospaced} />
      </View>
    );
  }
  const title = {
    unsupportedEncoding: "Text Encoding Not Supported",
    invalidText: "Could Not Read Text",
    stagingRead: "Could Not Load File",
  }[decoded.error];
  return <ArtifactUnavailable title={title} tone={tone} />;
}

function ArtifactUnavailable({ title, tone }: { title: string; tone: SpaceTone }) {
  return (
    <View style={styles.message}>
      <Text accessibilityRole="header" style={[styles.titleWords, { color: color.ink[tone] }]}>{title}</Text>
      <Text style={[styles.body, { color: color.inkSecondary[tone], textAlign: "center" }]}>
        You can still save or share the original file.
      </Text>
    </View>
  );
}

const swipeEdgeWidth = 28;

const styles = StyleSheet.create({
  reader: { flex: 1 },
  page: { flexGrow: 0, flexShrink: 0 },
  header: { minHeight: 52, alignItems: "center", flexDirection: "row", paddingHorizontal: space[2], gap: space[2] },
  title: { flex: 1, alignItems: "center" },
  titleWords: { ...textStyle("headline"), textAlign: "center" },
  count: { ...textStyle("caption"), fontVariant: ["tabular-nums"] },
  body: textStyle("body"),
  status: { ...textStyle("caption"), textAlign: "center", padding: space[2] },
  message: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[5], gap: space[3] },
  control: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  paging: { flexDirection: "row", justifyContent: "center", gap: space[4], borderTopWidth: StyleSheet.hairlineWidth },
  edge: { position: "absolute", top: 0, bottom: 0, width: swipeEdgeWidth },
  quickLookInset: { marginHorizontal: swipeEdgeWidth },
  leftEdge: { left: 0 },
  rightEdge: { right: 0 },
});
