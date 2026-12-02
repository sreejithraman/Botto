import { Stack } from "expo-router";
import { useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ShellProvider, useWideShell } from "../src/shell/Shell";
import { SpacesPanel } from "../src/shell/SpacesPanel";
import { demoService, demoWorkspaceScope } from "../src/shell/demoService";

export default function RootLayout() {
  const [service] = useState(demoService);
  const wide = useWideShell();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ShellProvider service={service} workspaceScope={demoWorkspaceScope}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" options={{ animation: "none" }} />
          <Stack.Protected guard={!wide}>
            <Stack.Screen name="(tabs)" options={{ animation: "none" }} />
          </Stack.Protected>
          <Stack.Protected guard={process.env.EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS === "1"}>
            <Stack.Screen name="tab-spike" />
          </Stack.Protected>
        </Stack>
        <SpacesPanel />
      </ShellProvider>
    </GestureHandlerRootView>
  );
}
