import type { BottoService, Space } from "@botto/core/contract";
import { displayTitle, needsYou } from "@botto/core/domain";
import { color, radius, space as spacing } from "@botto/core/tokens";
import { useSitemap } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { useShell } from "./Shell";
import { DraftPill, useTone } from "./ShellControls";

interface SpaceScreenProps {
  service: BottoService;
  workspaceScope: string;
  space: Space;
  focused: boolean;
  onOpenBotPage: () => void;
}

export function SpaceScreen({ space, focused, onOpenBotPage }: SpaceScreenProps) {
  const { openConversation, conversation, opening, openError, workspace } = useShell();
  const tone = useTone();
  const hasBotPage = useSitemap()?.children.some(({ href }) => href === "/bot");
  useEffect(() => {
    if (focused) openConversation(space.id);
  }, [focused, openConversation, space.id]);

  const title = displayTitle(space);
  const activity = needsYou(space) ? "Needs you" : space.status === "working" ? "Working…" : undefined;
  const canRead = !opening && !openError && conversation?.spaceId === space.id;
  const heading = (
    <>
      <Text accessibilityRole="header" testID="space-title" numberOfLines={1} style={[styles.title, { color: color.ink[tone] }]}>{title}</Text>
      {activity && <Text style={[styles.caption, { color: color.action[tone] }]}>{activity}</Text>}
    </>
  );

  return (
    <>
      {hasBotPage ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${workspace.bot?.name ?? "Botto"}’s page`}
          accessibilityValue={{ text: title }}
          onPress={onOpenBotPage}
          style={styles.heading}
        >
          {heading}
        </Pressable>
      ) : <View style={styles.heading}>{heading}</View>}
      <ScrollView contentContainerStyle={styles.content} testID="space-messages">
        {!canRead && !openError && <ActivityIndicator accessibilityLabel={`Opening ${title}`} color={color.action[tone]} />}
        {openError && <Text accessibilityRole="alert" style={[styles.body, { color: color.error[tone] }]}>{openError}</Text>}
        {canRead && conversation.messages.map((message) => (
          <View key={message.id} style={message.role === "user" && [styles.bubble, { backgroundColor: color.outgoing[tone] }]}>
            <Text style={[styles.body, { color: message.role === "user" ? color.onOutgoing[tone] : color.ink[tone] }]}>
              {message.text}
            </Text>
          </View>
        ))}
      </ScrollView>
      {canRead && !space.isArchived && <DraftPill />}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { marginHorizontal: 60, minHeight: 52, alignItems: "center", justifyContent: "center" },
  title: textStyle("headline"),
  caption: textStyle("caption"),
  body: textStyle("body"),
  content: { padding: spacing[4], gap: spacing[4] },
  bubble: { alignSelf: "flex-end", maxWidth: "86%", padding: spacing[3], borderRadius: radius.card },
});
