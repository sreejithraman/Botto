import { color, space } from "@botto/core/tokens";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { useVisibleNotificationSpace } from "../notifications";
import { useShell } from "./Shell";
import { DraftPill, ShellButton, useTone } from "./ShellControls";
import { SpaceRow } from "./SpaceRow";
import { SpaceScreen } from "./SpaceScreenPlaceholder";
import type { SpaceTabName } from "./spaceTabs";

export function TabScreen({ tab }: { tab: SpaceTabName }) {
  const shell = useShell();
  return shell.activeTab === tab ? <ShellSurface /> : null;
}

export function WideShell() {
  const shell = useShell();
  const tone = useTone();
  return (
    <View style={[styles.wide, { backgroundColor: color.paper[tone] }]} testID="ipad-shell">
      <SafeAreaView edges={["top", "left", "bottom"]} style={[styles.rail, { backgroundColor: color.surface[tone] }]}>
        <ShellButton label="Spaces" name="sidebar.left" onPress={() => shell.setPanelOpen(true)} testID="open-spaces" />
      </SafeAreaView>
      <ShellSurface wide />
    </View>
  );
}

function ShellSurface({ wide = false }: { wide?: boolean }) {
  const shell = useShell();
  const tone = useTone();
  const router = useRouter();
  const focused = useIsFocused() && !shell.panelOpen;
  const edgeSwipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: 16,
    failOffsetY: [-12, 12],
    onDeactivate: ({ canceled, translationX }) => {
      if (!canceled && translationX > 32) shell.setPanelOpen(true);
    },
  });
  const showingMore = !wide && shell.showMoreList;
  useVisibleNotificationSpace(focused && !showingMore ? shell.selected?.id : undefined);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <View style={styles.page}>
        <View pointerEvents="box-none" style={styles.controls}>
          {wide ? <View /> :
            <ShellButton label="Spaces" name="line.3.horizontal" onPress={() => shell.setPanelOpen(true)} testID="open-spaces" />}
          {!wide && shell.activeTab === "more" && !showingMore ?
            <ShellButton label="Back to More" name="list.bullet" onPress={shell.showMore} /> :
            <ShellButton label="New space" name="square.and.pencil" onPress={() => shell.openSpace(null)} />}
        </View>
        {showingMore ? (
          <>
            <ShellHeading title="More" />
            <ScrollView contentContainerStyle={styles.content} testID="more-spaces">
              {shell.tabs.overflow.map((item) => (
                <SpaceRow key={item.id} item={item} onPress={() => shell.openMoreSpace(item.id)} />
              ))}
            </ScrollView>
          </>
        ) : shell.selected ? (
          <SpaceScreen
            service={shell.service}
            workspaceScope={shell.workspaceScope}
            space={shell.selected}
            focused={focused}
            onOpenBotPage={() => router.push("/bot")}
          />
        ) : <NewSpacePlaceholder focused={focused} />}
        {!wide && (
          <GestureDetector gesture={edgeSwipe}>
            <View style={styles.edge} accessible={false} />
          </GestureDetector>
        )}
      </View>
    </SafeAreaView>
  );
}

function ShellHeading({ title }: { title: string }) {
  const tone = useTone();
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" testID="space-title" style={[styles.title, { color: color.ink[tone] }]}>{title}</Text>
    </View>
  );
}

function NewSpacePlaceholder({ focused }: { focused: boolean }) {
  const { ready, openConversation, openError } = useShell();
  const tone = useTone();
  useEffect(() => {
    if (focused && ready && !openError) openConversation(null);
  }, [focused, openConversation, openError, ready]);

  return (
    <>
      <ShellHeading title="New space" />
      <View style={[styles.page, styles.content]}>
        {openError && <Text accessibilityRole="alert" style={[styles.body, { color: color.error[tone] }]}>{openError}</Text>}
      </View>
      {!openError && <DraftPill />}
    </>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: "row" },
  rail: { width: 64, alignItems: "center", paddingVertical: space[2] },
  page: { flex: 1 },
  controls: {
    position: "absolute", top: 4, left: space[3], right: space[3], zIndex: 1,
    flexDirection: "row", justifyContent: "space-between",
  },
  heading: { minHeight: 52, alignItems: "center", justifyContent: "center" },
  title: textStyle("headline"),
  body: textStyle("body"),
  content: { padding: space[4], gap: space[4] },
  edge: { position: "absolute", left: 0, top: 80, bottom: 60, width: 16 },
});
