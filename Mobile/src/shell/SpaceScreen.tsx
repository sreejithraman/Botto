import { displayTitle, needsYou } from "@botto/core/domain";
import { color, radius, space } from "@botto/core/tokens";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";
import { ShellButton, useTone } from "./ShellControls";
import { SpaceRow } from "./SpaceRow";
import type { SpaceTabName } from "./spaceTabs";

export function TabScreen({ tab }: { tab: SpaceTabName }) {
  const shell = useShell();
  return shell.activeTab === tab ? <SpaceScreen /> : null;
}

export function WideShell() {
  const shell = useShell();
  const tone = useTone();
  return (
    <View style={[styles.wide, { backgroundColor: color.paper[tone] }]} testID="ipad-shell">
      <SafeAreaView edges={["top", "left", "bottom"]} style={[styles.rail, { backgroundColor: color.surface[tone] }]}>
        <ShellButton label="Spaces" name="sidebar.left" onPress={() => shell.setPanelOpen(true)} testID="open-spaces" />
      </SafeAreaView>
      <SpaceScreen wide />
    </View>
  );
}

function SpaceScreen({ wide = false }: { wide?: boolean }) {
  const shell = useShell();
  const tone = useTone();
  const edgeSwipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: 16,
    failOffsetY: [-12, 12],
    onDeactivate: ({ canceled, translationX }) => {
      if (!canceled && translationX > 32) shell.setPanelOpen(true);
    },
  });
  const showingMore = !wide && shell.showMoreList;
  const title = showingMore ? "More" : shell.selected ? displayTitle(shell.selected) : "New space";
  const activity = shell.selected && (needsYou(shell.selected) ? "Needs you" : shell.selected.status === "working" ? "Working…" : undefined);
  const hint = `Message ${shell.workspace.bot?.name ?? "Botto"}`;
  const canRead = !shell.opening && !shell.openError;

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <View style={styles.header}>
        {wide ? <View style={styles.headerSpacer} /> :
          <ShellButton label="Spaces" name="line.3.horizontal" onPress={() => shell.setPanelOpen(true)} testID="open-spaces" />}
        <View style={styles.heading}>
          <Text accessibilityRole="header" testID="space-title" numberOfLines={1} style={[styles.title, { color: color.ink[tone] }]}>{title}</Text>
          {!showingMore && activity && <Text style={[styles.caption, { color: color.action[tone] }]}>{activity}</Text>}
        </View>
        {!wide && shell.activeTab === "more" && !showingMore ?
          <ShellButton label="Back to More" name="list.bullet" onPress={shell.showMore} /> :
          <ShellButton label="New space" name="square.and.pencil" onPress={() => shell.openSpace(null)} />}
      </View>
      {showingMore ? (
        <ScrollView contentContainerStyle={styles.content} testID="more-spaces">
          {shell.tabs.overflow.map((item) => (
            <SpaceRow key={item.id} item={item} onPress={() => shell.openMoreSpace(item.id)} />
          ))}
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content} testID="space-messages">
            {shell.opening && <ActivityIndicator accessibilityLabel={`Opening ${title}`} color={color.action[tone]} />}
            {shell.openError && <Text accessibilityRole="alert" style={[styles.body, { color: color.error[tone] }]}>{shell.openError}</Text>}
            {canRead && shell.conversation?.messages.map((message) => (
              <View key={message.id} style={message.role === "user" && [styles.bubble, { backgroundColor: color.outgoing[tone] }]}>
                <Text style={[styles.body, { color: message.role === "user" ? color.onOutgoing[tone] : color.ink[tone] }]}>
                  {message.text}
                </Text>
              </View>
            ))}
          </ScrollView>
          {canRead && (
            <TextInput
              accessibilityLabel={hint}
              placeholder={hint}
              placeholderTextColor={color.inkTertiary[tone]}
              style={[styles.messagePill, {
                color: color.ink[tone], backgroundColor: color.raised[tone], borderColor: color.line[tone],
              }]}
              value={shell.draft}
              onChangeText={shell.setDraft}
              multiline
            />
          )}
        </>
      )}
      {!wide && (
        <GestureDetector gesture={edgeSwipe}>
          <View style={styles.edge} accessible={false} />
        </GestureDetector>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: "row" },
  rail: { width: 64, alignItems: "center", paddingVertical: space[2] },
  page: { flex: 1 },
  header: { paddingHorizontal: space[3], minHeight: 52, flexDirection: "row", alignItems: "center" },
  headerSpacer: { width: 44 },
  heading: { flex: 1, alignItems: "center" },
  title: textStyle("headline"),
  caption: textStyle("caption"),
  body: textStyle("body"),
  content: { padding: space[4], gap: space[4] },
  bubble: { alignSelf: "flex-end", maxWidth: "86%", padding: space[3], borderRadius: radius.card },
  messagePill: {
    ...textStyle("body"), marginHorizontal: space[4], marginBottom: space[2], paddingHorizontal: space[4], paddingVertical: space[3],
    borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, minHeight: 48, maxHeight: 112,
  },
  edge: { position: "absolute", left: 0, top: 80, bottom: 60, width: 16 },
});
