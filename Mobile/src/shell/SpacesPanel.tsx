import type { Space } from "@botto/core/contract";
import { search } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useRef, useState } from "react";
import { ActionSheetIOS, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import {
  GestureHandlerRootView, InterceptingGestureDetector, type NativeGesture,
  useNativeGesture, usePanGesture, VirtualGestureDetector,
} from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";
import { ShellButton, useTone } from "./ShellControls";
import { type RowAction, SpaceRow } from "./SpaceRow";
import { useStillFace } from "./shellIcons";

interface PinDrag {
  readonly ids: readonly string[];
  readonly from: number;
  readonly to: number;
}

function beforePin(ids: readonly string[], from: number, to: number) {
  return ids[to > from ? to + 1 : to];
}

export function SpacesPanel() {
  const shell = useShell();
  const tone = useTone();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(44, Math.ceil(22 * fontScale + 12));
  const [settings, setSettings] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [drag, setDrag] = useState<PinDrag>();
  const scrollGesture = useNativeGesture({ delaysChildPressedState: false });
  const searchField = useRef<ComponentRef<typeof TextInput>>(null);
  const face = useStillFace(shell.workspace.bot?.look);
  const { main, pinned, spaces } = shell.groups;
  const pinIds = pinned.map(({ id }) => id);
  const matching = query.trim() ? search(query, shell.workspace.spaces.filter((item) => !item.isArchived), []).spaces : undefined;
  const dropBefore = drag && beforePin(drag.ids, drag.from, drag.to);

  function resetPanel() {
    setSettings(false);
    setSearching(false);
    setQuery("");
    setDrag(undefined);
    shell.setPanelOpen(false);
  }

  function open(id: string | null) {
    resetPanel();
    shell.openSpace(id);
  }

  function row(item: Space, pinIndex = -1) {
    function move(index: number) {
      void shell.movePin(item.id, beforePin(pinIds, pinIndex, index));
    }
    const actions: RowAction[] = [];
    const toggle = () => void shell.togglePin(item);
    const pinTitle = item.isPinned ? "Unpin" : "Pin";
    if (!item.isMain) actions.push({ name: item.isPinned ? "unpin" : "pin", label: pinTitle, perform: toggle });
    if (pinIndex > 0) actions.push({ name: "moveUp", label: "Move up", perform: () => move(pinIndex - 1) });
    if (pinIndex >= 0 && pinIndex < pinIds.length - 1) {
      actions.push({ name: "moveDown", label: "Move down", perform: () => move(pinIndex + 1) });
    }
    return (
      <View key={item.id} style={{ height: rowHeight }}>
        {drag && drag.from !== drag.to && item.id === dropBefore && (
          <View style={[styles.dropLine, { backgroundColor: color.action[tone] }]} />
        )}
        <View style={[styles.row, drag?.ids[drag.from] === item.id && { opacity: 0.4 }]}>
          <SpaceRow
            item={item}
            face={face}
            selected={shell.selected?.id === item.id}
            actions={actions}
            onPress={() => open(item.id)}
            onLongPress={item.isMain ? undefined : () => {
              ActionSheetIOS.showActionSheetWithOptions({ options: [pinTitle, "Cancel"], cancelButtonIndex: 1 },
                (choice) => { if (choice === 0) toggle(); });
            }}
            trailing={pinIndex >= 0 && pinIds.length > 1 ? (
              <DragHandle
                ids={pinIds}
                index={pinIndex}
                height={rowHeight}
                scrollGesture={scrollGesture}
                onChange={setDrag}
                onMove={(before) => void shell.movePin(item.id, before)}
                id={item.id}
              />
            ) : undefined}
          />
        </View>
      </View>
    );
  }

  function heading(title: string) {
    return <Text accessibilityRole="header" style={[styles.section, { color: color.inkSecondary[tone] }]}>{title}</Text>;
  }

  return (
    <Modal visible={shell.panelOpen} transparent animationType="none" onRequestClose={resetPanel}>
      <GestureHandlerRootView style={styles.overlay}>
        <Pressable
          accessible={false}
          onPress={resetPanel}
          style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim[tone] }]}
        />
        <SafeAreaView
          testID="spaces-panel"
          accessibilityViewIsModal
          onAccessibilityEscape={resetPanel}
          style={[styles.panel, { backgroundColor: color.paper[tone], borderColor: color.lineSubtle[tone] }]}
        >
          {settings ? (
            <>
              <View style={styles.header}>
                <Text accessibilityRole="header" style={[styles.title, { color: color.ink[tone] }]}>Settings</Text>
                <ShellButton label="Back to Spaces" name="chevron.left" onPress={() => setSettings(false)} />
              </View>
              <Text style={[styles.settingsNote, { color: color.inkSecondary[tone] }]}>Demo workspace</Text>
            </>
          ) : (
            <>
              <View style={styles.header}>
                <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: color.ink[tone] }]}>
                  {shell.workspace.bot?.name ?? "Spaces"}
                </Text>
                <ShellButton label="Close Spaces" name="xmark" onPress={resetPanel} />
              </View>
              {searching && (
                <TextInput
                  ref={searchField}
                  autoFocus
                  accessibilityLabel="Search Spaces"
                  placeholder="Search Spaces"
                  placeholderTextColor={color.inkTertiary[tone]}
                  value={query}
                  onChangeText={setQuery}
                  clearButtonMode="while-editing"
                  style={[styles.search, { color: color.ink[tone], backgroundColor: color.surface[tone] }]}
                />
              )}
              {shell.pinError && <Text accessibilityRole="alert" style={[styles.notice, { color: color.error[tone] }]}>{shell.pinError}</Text>}
              <InterceptingGestureDetector gesture={scrollGesture}>
                <ScrollView
                  contentContainerStyle={styles.list}
                  keyboardShouldPersistTaps="handled"
                  testID="spaces-panel-list"
                >
                  {matching ? (
                    matching.length ? matching.map((item) => row(item)) :
                      <Text style={[styles.notice, { color: color.inkSecondary[tone] }]}>No matching Spaces</Text>
                  ) : (
                    <>
                      {(main || pinned.length > 0) && heading("Pinned")}
                      {main && row(main)}
                      {pinned.map(row)}
                      {drag && drag.from !== drag.to && dropBefore === undefined && (
                        <View style={styles.endLine}><View style={[styles.dropLine, { backgroundColor: color.action[tone] }]} /></View>
                      )}
                      {heading("Spaces")}
                      {spaces.map((item) => row(item))}
                      <Pressable accessibilityRole="button" onPress={() => open(null)} style={styles.create}>
                        <View style={[styles.createIcon, { backgroundColor: color.surface[tone] }]}>
                          <SymbolView accessible={false} name="plus" size={16} tintColor={color.inkSecondary[tone]} />
                        </View>
                        <Text style={[styles.notice, { color: color.ink[tone] }]}>Create a space</Text>
                      </Pressable>
                    </>
                  )}
                </ScrollView>
              </InterceptingGestureDetector>
              <View style={[styles.footer, { borderColor: color.lineSubtle[tone] }]}>
                <ShellButton label="Settings" name="gearshape" onPress={() => setSettings(true)} />
                <ShellButton label="Search" name="magnifyingglass" onPress={() => {
                  if (searching) searchField.current?.focus();
                  setSearching(true);
                }} />
                <ShellButton label="New space" name="square.and.pencil" onPress={() => open(null)} />
              </View>
            </>
          )}
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function DragHandle({ ids, index, id, height, scrollGesture, onChange, onMove }: {
  ids: readonly string[];
  index: number;
  id: string;
  height: number;
  scrollGesture: NativeGesture;
  onChange: (drag?: PinDrag) => void;
  onMove: (before?: string) => void;
}) {
  const tone = useTone();
  const start = useRef<PinDrag>(undefined);
  function moveBy(translationY: number) {
    const current = start.current;
    if (!current) return;
    const delta = Math.sign(translationY) * Math.round(Math.abs(translationY) / height);
    return { ...current, to: Math.max(0, Math.min(current.ids.length - 1, current.from + delta)) };
  }

  const gesture = usePanGesture({
    testID: `reorder-pin-${id}`,
    runOnJS: true,
    activeOffsetY: [-5, 5],
    failOffsetX: [-16, 16],
    block: scrollGesture,
    onActivate: (event) => {
      start.current = { ids, from: index, to: index };
      onChange(moveBy(event.translationY));
    },
    onUpdate: (event) => onChange(moveBy(event.translationY)),
    onDeactivate: (event) => {
      const drop = moveBy(event.translationY);
      start.current = undefined;
      onChange(undefined);
      if (!event.canceled && drop && drop.from !== drop.to) onMove(beforePin(drop.ids, drop.from, drop.to));
    },
  });

  return (
    <VirtualGestureDetector gesture={gesture}>
      <View style={styles.handle} testID={`pin-grip-${id}`} accessible={false}>
        <SymbolView accessible={false} name="line.3.horizontal" size={15} tintColor={color.inkTertiary[tone]} />
      </View>
    </VirtualGestureDetector>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  panel: { flex: 1, width: "84%", maxWidth: 400, borderRightWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: space[5], paddingRight: space[2], paddingTop: space[2] },
  title: { ...textStyle("largeTitle"), flex: 1 },
  list: { paddingHorizontal: space[2], paddingBottom: space[3] },
  row: { flex: 1 },
  search: { ...textStyle("callout"), margin: space[3], paddingHorizontal: space[3], minHeight: 44, borderRadius: radius.card },
  section: { ...textStyle("footnote"), paddingHorizontal: space[3], paddingTop: space[4], paddingBottom: space[1] },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space[3], paddingVertical: space[2] },
  handle: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dropLine: { position: "absolute", top: -1, left: 10, right: 10, height: 2, zIndex: 1 },
  endLine: { height: 2 },
  create: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: space[3], gap: 10 },
  createIcon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  notice: textStyle("callout"),
  settingsNote: { ...textStyle("callout"), margin: space[5] },
});
