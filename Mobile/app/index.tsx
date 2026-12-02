import { color } from "@botto/core/tokens";
import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useShell, useWideShell } from "../src/shell/Shell";
import { useTone } from "../src/shell/ShellControls";
import { WideShell } from "../src/shell/SpaceScreen";

export default function SpacesRoute() {
  const shell = useShell();
  const wide = useWideShell();
  const tone = useTone();
  if (!shell.ready) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: color.paper[tone] }}>
        <ActivityIndicator accessibilityLabel="Loading Spaces" color={color.action[tone]} />
      </View>
    );
  }
  return wide ? <WideShell /> : <Redirect href={`/${shell.activeTab}`} />;
}
