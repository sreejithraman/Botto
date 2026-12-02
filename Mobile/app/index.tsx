import { FakeBottoService } from "@botto/core/fake";
import type { Conversation, Space } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../src/design/fonts";

export default function SpacesRoute() {
  const [service] = useState(() => new FakeBottoService());
  const [spaces, setSpaces] = useState<readonly Space[]>([]);
  const [selection, setSelection] = useState<{ space: Space; conversation: Conversation }>();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const tone = useColorScheme() === "dark" ? "dark" : "light";

  useEffect(() => {
    void service.snapshot().then(
      (snapshot) => setSpaces(snapshot.spaces.filter((item) => !item.isArchived)),
      () => setError("Couldn’t load Spaces."),
    );
  }, [service]);

  async function open(item: Space) {
    setOpening(true);
    setError(undefined);
    try {
      const conversation = await service.selectSpace(item.id);
      if (!conversation) throw new Error("Missing conversation");
      setSelection({ space: item, conversation });
    } catch {
      setError("Couldn’t open this Space. Try again.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {selection && (
          <Pressable accessibilityRole="button" onPress={() => setSelection(undefined)}>
            <Text style={[styles.callout, { color: color.action[tone] }]}>Spaces</Text>
          </Pressable>
        )}
        <Text accessibilityRole="header" style={[styles.title, { color: color.ink[tone] }]}>
          {selection?.space.title ?? "Spaces"}
        </Text>
        {error && (
          <Text accessibilityRole="alert" style={[styles.callout, { color: color.error[tone] }]}>
            {error}
          </Text>
        )}
        {selection
          ? selection.conversation.messages.map((message) => (
              <View key={message.id} style={[styles.row, { backgroundColor: color.raised[tone] }]}>
                <Text style={[styles.callout, { color: color.ink[tone] }]}>{message.text}</Text>
              </View>
            ))
          : spaces.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                disabled={opening}
                onPress={() => void open(item)}
                style={[styles.row, { backgroundColor: color.surface[tone] }]}
              >
                <Text style={[styles.headline, { color: color.ink[tone] }]}>{item.title}</Text>
                <Text style={[styles.callout, { color: color.inkSecondary[tone] }]}>{item.preview}</Text>
              </Pressable>
            ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: space[5], gap: space[3] },
  title: textStyle("largeTitle"),
  headline: textStyle("headline"),
  callout: textStyle("callout"),
  row: { padding: space[4], gap: space[1], borderRadius: radius.card },
});
