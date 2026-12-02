import { color } from "@botto/core/tokens";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { Stack, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { credentialStore, importLegacyData } from "../modules/botto-continuity";
import { FirstRunContext, useFirstRun } from "../src/first-run/FirstRun";
import { ConnectionProvider, useConnection } from "../src/pairing/ConnectionProvider";
import { createPairingRuntime } from "../src/pairing/connection";
import { pairingFixture, pairingFixtureCredentials } from "../src/pairing/fixture";
import { useSetupTone } from "../src/pairing/setupUI";
import { ShellProvider, useShell, useWideShell } from "../src/shell/Shell";
import { SpacesPanel } from "../src/shell/SpacesPanel";

const fixture = process.env.EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE;
const pairedFixture = fixture === "paired";
const isolatedPairing = fixture === "1" || pairedFixture;

export const unstable_settings = { anchor: "index" };

export default function RootLayout() {
  const [credentials] = useState(() => isolatedPairing ? pairingFixtureCredentials(pairedFixture) : credentialStore);
  const [runtime] = useState(() => isolatedPairing ? pairingFixture(pairedFixture) : createPairingRuntime());
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ConnectionProvider credentials={credentials} runtime={runtime}
        importLegacyData={isolatedPairing ? undefined : importLegacyData}>
        <ConnectedShell />
      </ConnectionProvider>
    </GestureHandlerRootView>
  );
}

function ConnectedShell() {
  const connection = useConnection();
  const router = useRouter();
  const [empty] = useState(() => {
    const service = new FakeBottoService();
    service.reset({ ...fakeSeeds.fresh, bot: undefined });
    return service;
  });
  const mounted = connection.mounted?.configuration;
  const workspaceScope = mounted?.id ?? "welcome";
  const notificationSetup = mounted?.t3?.projectID ? mounted : connection.saved;
  const notifications = useMemo(() => ({
    configuration: notificationSetup,
    credentials: connection.credentials,
    onForget: connection.didForget,
  }), [notificationSetup, connection.credentials, connection.didForget]);

  const service = connection.mounted?.service;
  const settings = {
    saved: connection.saved,
    openDetails: () => router.push("/pair"),
    onEnterDemo: () => { void service?.disconnect().catch(() => {}); },
    onLeaveDemo: () => {
      void service?.connect().catch(() => {});
      router.dismissTo("/");
    },
  };

  return (
    <ShellProvider service={service ?? empty} workspaceScope={workspaceScope}
      initialDrafts={connection.initialDrafts} notificationConnection={notifications} settingsConnection={settings}>
      <WorkspaceNavigator />
    </ShellProvider>
  );
}

function WorkspaceNavigator() {
  const connection = useConnection();
  const shell = useShell();
  const router = useRouter();
  const wide = useWideShell();
  const tone = useSetupTone();
  const paired = Boolean(connection.mounted) && !shell.isDemo;
  const previousService = useRef(connection.mounted?.service);
  useEffect(() => {
    const service = connection.mounted?.service;
    if (service && service !== previousService.current && !connection.restored && shell.isDemo) {
      shell.setDemoMode(false);
    }
    previousService.current = service;
  }, [connection.mounted, connection.restored, shell.isDemo, shell.setDemoMode]);
  const firstRun = useFirstRun({
    bot: paired && shell.ready ? shell.workspace.bot : undefined,
    spaces: shell.workspace.spaces,
    connected: shell.connected,
    service: shell.service,
    openMain: shell.openSpace,
    openSettings: () => router.push("/settings"),
  });
  const canOpenWorkspace = (paired || shell.isDemo) && !firstRun;

  return (
    <FirstRunContext value={firstRun}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" options={{ animation: "none" }} />
        <Stack.Screen name="pair" options={{
          presentation: "modal", headerShown: true, title: "Pair with your Mac",
          headerBackVisible: false, headerShadowVisible: false,
          headerStyle: { backgroundColor: color.paper[tone] },
          headerTintColor: color.ink[tone],
          headerLeft: () => (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/");
            }}>
              <Text style={{ color: color.action[tone], fontSize: 17 }}>Cancel</Text>
            </Pressable>
          ),
        }} />
        <Stack.Protected guard={canOpenWorkspace && !wide}>
          <Stack.Screen name="(tabs)" options={{ animation: "none" }} />
        </Stack.Protected>
        <Stack.Protected guard={process.env.EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS === "1"}>
          <Stack.Screen name="tab-spike" />
        </Stack.Protected>
      </Stack>
      <SpacesPanel />
    </FirstRunContext>
  );
}
