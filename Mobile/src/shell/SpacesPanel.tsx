import type { OutputFile, Space } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  type GestureResponderEvent, Keyboard, Modal, Pressable, ScrollView,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OutputPreview } from "../bot/Outputs";
import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";
import { ShellButton, useTone } from "./ShellControls";
import { SpaceIconPicker } from "./SpaceIconPicker";
import { type RowAction, SpaceRow } from "./SpaceRow";
import { useStillFace } from "./shellIcons";
import { useSpaceActions } from "./spaceActions";
import { useSpaceSearch } from "./spaceSearch";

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
  const router = useRouter();
  const tone = useTone();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(44, Math.ceil(22 * fontScale + 12));
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedOutput, setSelectedOutput] = useState<{ scope: string; file: OutputFile }>();
  const [iconTarget, setIconTarget] = useState<{ scope: string; id: string }>();
  const output = selectedOutput?.scope === shell.workspaceScope ? selectedOutput.file : undefined;
  const iconSpace = shell.panelOpen && iconTarget?.scope === shell.workspaceScope
    ? shell.workspace.spaces.find((item) => item.id === iconTarget.id && !item.isArchived && !item.isMain)
    : undefined;
  const { actionsFor, error: actionError } = useSpaceActions(shell.panelOpen && !output && !iconSpace, (id) => {
    Keyboard.dismiss();
    setIconTarget({ scope: shell.workspaceScope, id });
  });
  const [drag, setDrag] = useState<PinDrag>();
  const searchField = useRef<ComponentRef<typeof TextInput>>(null);
  const face = useStillFace(shell.workspace.bot?.look);
  const { main, pinned, spaces, archived } = shell.groups;
  const pinIds = pinned.map(({ id }) => id);
  const { matching, loadingFiles, error: searchError, retry } = useSpaceSearch(shell.panelOpen ? query : "", shell.workspace.spaces);
  const dropBefore = drag && beforePin(drag.ids, drag.from, drag.to);

  useEffect(() => {
    if (iconTarget && !iconSpace) setIconTarget(undefined);
  }, [iconSpace, iconTarget]);

  function resetPanel() {
    setSearching(false);
    setQuery("");
    setShowArchived(false);
    setSelectedOutput(undefined);
    setIconTarget(undefined);
    setDrag(undefined);
    shell.setPanelOpen(false);
  }

  function open(id: string | null, allowArchived = false) {
    resetPanel();
    shell.openSpace(id, { allowArchived });
  }

  function row(item: Space, pinIndex = -1) {
    function move(index: number) {
      void shell.movePin(item.id, beforePin(pinIds, pinIndex, index));
    }
    const actions: RowAction[] = [];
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
            onPress={() => open(item.id, item.isArchived)}
            menuActions={actionsFor(item)}
            trailing={pinIndex >= 0 && pinIds.length > 1 ? (
              <DragHandle
                ids={pinIds}
                index={pinIndex}
                height={rowHeight}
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

  function closePanel() {
    if (iconSpace) setIconTarget(undefined);
    else resetPanel();
  }

  return (
    <Modal visible={shell.panelOpen} transparent animationType="none" onRequestClose={closePanel}>
      <View style={styles.overlay}>
        <Pressable
          accessible={false}
          onPress={closePanel}
          style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim[tone] }]}
        />
        <SafeAreaView
          testID="spaces-panel"
          accessibilityViewIsModal
          onAccessibilityEscape={closePanel}
          style={[styles.panel, { backgroundColor: color.paper[tone], borderColor: color.lineSubtle[tone] }]}
        >
          {iconSpace ? (
            <SpaceIconPicker key={iconSpace.id} item={iconSpace} service={shell.service}
              botName={shell.workspace.bot?.name ?? "Botto"} onClose={() => setIconTarget(undefined)} />
          ) : output ? (
            <>
              <View style={styles.header}>
                <ShellButton label="Back to Search" name="chevron.left" onPress={() => setSelectedOutput(undefined)} />
                <Text accessibilityRole="header" numberOfLines={2} style={[styles.fileTitle, { color: color.ink[tone] }]}>
                  {output.name}
                </Text>
                <ShellButton label="Close Spaces" name="xmark" onPress={resetPanel} />
              </View>
              <ScrollView contentContainerStyle={styles.preview}>
                <OutputPreview service={shell.service} output={output} connected={shell.connected} />
              </ScrollView>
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
                  autoFocus={!query}
                  testID="t3-drawer-search"
                  accessibilityLabel="Search Spaces and files"
                  placeholder="Search Spaces and files"
                  placeholderTextColor={color.inkTertiary[tone]}
                  value={query}
                  onChangeText={setQuery}
                  clearButtonMode="while-editing"
                  style={[styles.search, { color: color.ink[tone], backgroundColor: color.surface[tone] }]}
                />
              )}
              {(actionError ?? shell.pinError) && (
                <Text accessibilityRole="alert" style={[styles.notice, { color: color.error[tone] }]}>{actionError ?? shell.pinError}</Text>
              )}
              <ScrollView
                contentContainerStyle={styles.list}
                keyboardShouldPersistTaps="handled"
                scrollEnabled={drag === undefined}
                testID="spaces-panel-list"
              >
                {matching ? (
                  <>
                    {matching.spaces.length > 0 && heading("Spaces")}
                    {matching.spaces.map((item) => row(item))}
                    {matching.files.length > 0 && heading(`Made by ${shell.workspace.bot?.name ?? "Botto"}`)}
                    {matching.files.map((file) => (
                      <Pressable
                        key={file.relativePath} accessibilityRole="button" accessibilityLabel={`File ${file.name}`}
                        onPress={() => {
                          Keyboard.dismiss();
                          setSelectedOutput({ scope: shell.workspaceScope, file });
                        }}
                        style={styles.create}
                      >
                        <SymbolView accessible={false} name="doc" size={19} tintColor={color.inkSecondary[tone]} />
                        <Text numberOfLines={2} style={[styles.fileTitle, { color: color.ink[tone] }]}>{file.name}</Text>
                      </Pressable>
                    ))}
                    {searchError ? (
                      <Pressable accessibilityRole="button" onPress={retry} style={styles.create}>
                        <Text style={[styles.notice, { color: color.error[tone] }]}>{searchError} Retry files</Text>
                      </Pressable>
                    ) : matching.spaces.length === 0 && matching.files.length === 0 && (
                      <Text style={[styles.resultNotice, { color: color.inkSecondary[tone] }]}>
                        {loadingFiles ? "Searching files…" : `Nothing matches “${query.trim()}”.`}
                      </Text>
                    )}
                  </>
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
                    {archived.length > 0 && (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded: showArchived }}
                          testID="t3-archived-toggle"
                          onPress={() => setShowArchived(!showArchived)}
                          style={styles.create}
                        >
                          <SymbolView accessible={false} name="archivebox" size={17} tintColor={color.inkSecondary[tone]} />
                          <Text style={[styles.notice, { color: color.inkSecondary[tone] }]}>
                            {showArchived ? "Hide archived" : "Archived"} {archived.length}
                          </Text>
                        </Pressable>
                        {showArchived && archived.map((item) => row(item))}
                      </>
                    )}
                  </>
                )}
              </ScrollView>
              <View style={[styles.footer, { borderColor: color.lineSubtle[tone] }]}>
                <ShellButton label="Settings" name="gearshape" onPress={() => {
                  resetPanel();
                  router.push("/settings");
                }} />
                <ShellButton label="Search" name="magnifyingglass" onPress={() => {
                  if (searching) searchField.current?.focus();
                  setSearching(true);
                }} />
                <ShellButton label="New space" name="square.and.pencil" onPress={() => open(null)} />
              </View>
            </>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function DragHandle({ ids, index, id, height, onChange, onMove }: {
  ids: readonly string[];
  index: number;
  id: string;
  height: number;
  onChange: (drag?: PinDrag) => void;
  onMove: (before?: string) => void;
}) {
  const tone = useTone();
  const start = useRef<(PinDrag & { pageY: number }) | undefined>(undefined);
  function destination(pageY: number) {
    const current = start.current;
    if (!current) return;
    const distance = pageY - current.pageY;
    const delta = Math.sign(distance) * Math.round(Math.abs(distance) / height);
    return { ...current, to: Math.max(0, Math.min(current.ids.length - 1, current.from + delta)) };
  }

  function begin({ nativeEvent: { pageY } }: GestureResponderEvent) {
    start.current = { ids, from: index, to: index, pageY };
    onChange(start.current);
  }

  function clear() {
    start.current = undefined;
    onChange(undefined);
  }

  function drop({ nativeEvent: { pageY } }: GestureResponderEvent) {
    const target = destination(pageY);
    clear();
    if (target && target.from !== target.to) onMove(beforePin(target.ids, target.from, target.to));
  }

  return (
    <View
      style={styles.handle}
      testID={`pin-grip-${id}`}
      accessible={false}
      onStartShouldSetResponder={() => true}
      onResponderGrant={begin}
      onResponderMove={({ nativeEvent: { pageY } }) => onChange(destination(pageY))}
      onResponderRelease={drop}
      onResponderTerminate={clear}
      onResponderTerminationRequest={() => false}
    >
      <SymbolView accessible={false} name="line.3.horizontal" size={15} tintColor={color.inkTertiary[tone]} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  panel: { flex: 1, width: "84%", maxWidth: 400, borderRightWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: space[5], paddingRight: space[2], paddingTop: space[2] },
  title: { ...textStyle("largeTitle"), flex: 1 },
  fileTitle: { ...textStyle("callout"), flex: 1 },
  preview: { padding: space[4], gap: space[3] },
  resultNotice: { ...textStyle("callout"), padding: space[3] },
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
});
