import { Link, Stack } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBotColors } from "../../src/bot/ui";
import { textStyle } from "../../src/design/fonts";

export default function ChangeLookRoute() {
  const colors = useBotColors();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ padding: 20, gap: 12 }}>
        <Text accessibilityRole="header" style={[textStyle("largeTitle"), { color: colors.ink }]}>Change look</Text>
        <Text style={[textStyle("body"), { color: colors.secondary }]}>The look picker isn’t available yet.</Text>
        <Link href="/bot" dismissTo style={[textStyle("headline"), { color: colors.action, paddingVertical: 12 }]}>
          Back to Botto’s page
        </Link>
      </View>
    </SafeAreaView>
  );
}
