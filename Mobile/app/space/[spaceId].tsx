import { color, space as spacing } from "@botto/core/tokens";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../../src/design/fonts";
import { demoWorkspaceScope, useDemoSpaces } from "../../src/space/demoSpaceService";
import { SpaceScreen } from "../../src/space/SpaceScreen";

const screenOptions = { headerShown: false };

export default function SpaceRoute() {
  const { spaceId } = useLocalSearchParams<{ spaceId: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const { directory, failed, service } = useDemoSpaces();
  const space = directory?.find((item) => item.id === spaceId && !item.isArchived);
  const tone = useColorScheme() === "dark" ? "dark" : "light";

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <Stack.Screen options={screenOptions} />
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace("/")}
        style={styles.back}>
        <Text style={[styles.label, { color: color.action[tone] }]}>Spaces</Text>
      </Pressable>
      {space ? (
        <SpaceScreen service={service} workspaceScope={demoWorkspaceScope} space={space} focused={focused}
          onOpenBotPage={() => router.push("/bot")} />
      ) : failed || directory ? (
        <Text accessibilityRole="alert" style={[styles.notice, { color: color.ink[tone] }]}>
          This Space couldn’t be found.
        </Text>
      ) : <ActivityIndicator accessibilityLabel="Opening your space" color={color.action[tone]} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  back: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: spacing[4] },
  label: textStyle("callout"),
  notice: { ...textStyle("body"), padding: spacing[4] },
});
