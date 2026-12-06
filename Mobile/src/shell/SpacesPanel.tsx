import type { OutputFile, Space } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, type ComponentType, Fragment, type PropsWithChildren, type ReactNode, useEffect, useRef, useState } from "react";
import {
  type GestureResponderEvent, Keyboard, type LayoutRectangle, Modal, Pressable, ScrollView,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OutputPreview } from "../bot/Outputs";
import { textStyle } from "../design/fonts";
import { useShell, useWideShell } from "./Shell";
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

/**
 * How the iPad's sidebar holds the panel's content in place of the phone's sheet: its own top bar, touch-size
 * rows, and hooks that let the rail's pins glide into the Pinned rows while everything else waits to appear.
 */
export interface SidebarLayout {
  /** Closed and settled: the sidebar starts over only then, so nothing moves while it folds away. */
  readonly resting: boolean;
  readonly top: number;
  readonly rowHeight: number;
  readonly keepsOpenOnPick: boolean;
  readonly footInset: number;
  /** Wraps everything except the Pinned rows. `fill` lets a flexing child, such as the icon picker, fill the sidebar. */
  readonly Reveal: ComponentType<PropsWithChildren<{ fill?: boolean }>>;
  /** Wraps one Pinned row (Main first). `bare` draws the row without its icon or selection. */
  readonly PinnedRow: ComponentType<{ item: Space; index: number; render: (bare: boolean) => ReactNode }>;
  /** Where the list and its Pinned rows sit; the Pinned rows are null while search or a file hides them. */
  readonly onMeasure: (part: "list" | "pinned", frame: LayoutRectangle | undefined) => void;
  readonly onScroll: (offset: number) => void;
  /** A step back inside the sidebar, such as closing the icon picker, that its scrim takes before closing it. */
  readonly onBack: (back: (() => void) | undefined) => void;
}

/** The phone's Spaces panel. On an iPad at 600 pt or wider, the rail's sidebar holds the same content. */
export function SpacesPanel() {
  return useWideShell() ? null : <SpacesPanelContent />;
}

export function SpacesPanelContent({ sidebar }: { sidebar?: SidebarLayout }) {
  const shell = useShell();
  const router = useRouter();
  const tone = useTone();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(sidebar?.rowHeight ?? 44, Math.ceil(22 * fontScale + 12));
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedOutput, setSelectedOutput] = useState<{ scope: string; file: OutputFile }>();
  const [iconTarget, setIconTarget] = useState<{ scope: string; id: string }>();
  const output = selectedOutput?.scope === shell.workspaceScope ? selectedOutput.file : undefined;
  // The iPad's sidebar keeps showing what it showed until it has folded away (see `resting`).
  const shown = sidebar ? !sidebar.resting : shell.panelOpen;
  const iconSpace = shown && iconTarget?.scope === shell.workspaceScope
    ? shell.workspace.spaces.find((item) => item.id === iconTarget.id && !item.isArchived && !item.isMain)
    : undefined;
  const { actionsFor, error: actionError } = useSpaceActions(shell.panelOpen && !output && !iconSpace, {
    onChangeIcon: (id) => {
      Keyboard.dismiss();
      setIconTarget({ scope: shell.workspaceScope, id });
    },
  });
  const [drag, setDrag] = useState<PinDrag>();
  const searchField = useRef<ComponentRef<typeof TextInput>>(null);
  const face = useStillFace(shell.workspace.bot?.look);
  const { main, pinned, spaces, archived } = shell.groups;
  const pinIds = pinned.map(({ id }) => id);
  const { matching, loadingFiles, error: searchError, retry } = useSpaceSearch(shown ? query : "", shell.workspace.spaces);
  const dropBefore = drag && beforePin(drag.ids, drag.from, drag.to);

  function clearPanel() {
    setSearching(false);
    setQuery("");
    setShowArchived(false);
    setSelectedOutput(undefined);
    setIconTarget(undefined);
    setDrag(undefined);
  }

  useEffect(() => {
    if (iconTarget && !iconSpace) setIconTarget(undefined);
  }, [iconSpace, iconTarget]);

  // The iPad's sidebar clears once it has folded away (see `resting`), so it doesn't change while it closes.
  function resetPanel() {
    if (!sidebar) clearPanel();
    shell.setPanelOpen(false);
  }

  // Search results, a file preview and the icon picker hide the Pinned rows, so no pin has a row to glide to.
  const pinnedHidden = Boolean(matching || output || iconSpace);
  useEffect(() => {
    if (pinnedHidden) sidebar?.onMeasure("pinned", undefined);
  }, [pinnedHidden, sidebar]);

  // A file preview and the icon picker replace the list; the list that comes back starts at the top.
  const listShown = !output && !iconSpace;
  useEffect(() => {
    if (!listShown) sidebar?.onScroll(0);
  }, [listShown, sidebar]);

  useEffect(() => {
    sidebar?.onBack(iconSpace ? () => setIconTarget(undefined) : undefined);
  }, [iconSpace, sidebar]);

  // The sidebar stays mounted while closed, so it starts over each time it has closed.
  const resting = sidebar?.resting;
  useEffect(() => {
    if (resting) clearPanel();
  }, [resting]);

  function open(id: string | null, allowArchived = false) {
    if (sidebar?.keepsOpenOnPick) clearPanel();
    else resetPanel();
    shell.openSpace(id, { allowArchived, preservePanel: sidebar?.keepsOpenOnPick });
  }

  const Reveal = sidebar?.Reveal ?? Fragment;

  function pinnedRow(item: Space, index: number) {
    const pinIndex = index - (main ? 1 : 0);
    if (!sidebar) return row(item, pinIndex);
    return <sidebar.PinnedRow key={item.id} item={item} index={index} render={(bare) => row(item, pinIndex, bare)} />;
  }

  function row(item: Space, pinIndex = -1, bare = false) {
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
            bare={bare}
            selected={shell.selected?.id === item.id}
            actions={actions}
            onPress={() => open(item.id, item.isArchived)}
            menuActions={actionsFor(item)}
            // The iPad reorders by drag on the rows themselves (T13), so its sidebar shows no grips.
            trailing={!sidebar && pinIndex >= 0 && pinIds.length > 1 ? (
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

  const picker = iconSpace && (
    <SpaceIconPicker key={iconSpace.id} item={iconSpace}
      botName={shell.workspace.bot?.name ?? "Botto"} onClose={() => setIconTarget(undefined)} />
  );

  const content = (
    <>
      {sidebar && <View style={{ height: sidebar.top }} />}
      {picker ? (sidebar ? <sidebar.Reveal fill>{picker}</sidebar.Reveal> : picker) : output ? (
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
          {!sidebar && (
            <View style={styles.header}>
              <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: color.ink[tone] }]}>
                {shell.workspace.bot?.name ?? "Spaces"}
              </Text>
              <ShellButton label="Close Spaces" name="xmark" onPress={resetPanel} />
            </View>
          )}
          <Reveal>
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
          </Reveal>
          <ScrollView
            contentContainerStyle={[styles.list, sidebar && styles.sidebarList]}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={drag === undefined}
            testID="spaces-panel-list"
            onLayout={sidebar && (({ nativeEvent }) => sidebar.onMeasure("list", nativeEvent.layout))}
            onScroll={sidebar && (({ nativeEvent }) => sidebar.onScroll(nativeEvent.contentOffset.y))}
            scrollEventThrottle={sidebar && 16}
          >
            {matching ? (
              <Reveal>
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
              </Reveal>
            ) : (
              <>
                <Reveal>{(main || pinned.length > 0) && heading("Pinned")}</Reveal>
                <View onLayout={sidebar && (({ nativeEvent }) => sidebar.onMeasure("pinned", nativeEvent.layout))}>
                  {(main ? [main, ...pinned] : pinned).map(pinnedRow)}
                </View>
                {drag && drag.from !== drag.to && dropBefore === undefined && (
                  <View style={styles.endLine}><View style={[styles.dropLine, { backgroundColor: color.action[tone] }]} /></View>
                )}
                <Reveal>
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
                </Reveal>
              </>
            )}
          </ScrollView>
          <Reveal>
            <View style={sidebar ? [styles.sidebarFoot, { paddingBottom: sidebar.footInset }] : [styles.footer, { borderColor: color.lineSubtle[tone] }]}>
              {sidebar && <View style={[styles.footDivider, { backgroundColor: color.lineSubtle[tone] }]} />}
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
          </Reveal>
        </>
      )}
    </>
  );

  if (sidebar) return content;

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
          {content}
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
  sidebarList: { paddingHorizontal: 10 },
  sidebarFoot: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: space[2] },
  footDivider: { position: "absolute", top: 0, left: 12, right: 12, height: StyleSheet.hairlineWidth },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space[3], paddingVertical: space[2] },
  handle: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dropLine: { position: "absolute", top: -1, left: 10, right: 10, height: 2, zIndex: 1 },
  endLine: { height: 2 },
  create: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: space[3], gap: 10 },
  createIcon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  notice: textStyle("callout"),
});
