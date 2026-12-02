import { color } from "@botto/core/tokens";
import { Redirect, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useContext } from "react";
import { FirstRunContext } from "../src/first-run/FirstRun";
import { useNotifications } from "../src/notifications";
import { useConnection } from "../src/pairing/ConnectionProvider";
import { Welcome } from "../src/pairing/Welcome";
import { useShell, useWideShell } from "../src/shell/Shell";
import { useTone } from "../src/shell/ShellControls";
import { WideShell } from "../src/shell/SpaceScreen";

export default function StartRoute() {
  const connection = useConnection();
  const notifications = useNotifications();
  const shell = useShell();
  const firstRun = useContext(FirstRunContext);
  const router = useRouter();

  if (firstRun) return firstRun;
  if (connection.mounted || shell.isDemo) return <SpacesRoute />;
  if (connection.loading) return <Loading label="Opening saved setup" />;
  return (
    <Welcome retryMessage={connection.problem} olderSetup={Boolean(connection.saved && !connection.saved.t3)}
      onPair={() => router.push("/pair")} onDemo={() => shell.setDemoMode(true)}
      onRetry={connection.retry} onForget={async () => {
        if (!await notifications.forgetConnection()) throw new Error("Couldn’t forget this setup");
      }} />
  );
}

function SpacesRoute() {
  const shell = useShell();
  const wide = useWideShell();
  if (!shell.ready) return <Loading label="Loading Spaces" />;
  return wide ? <WideShell /> : <Redirect href={`/${shell.activeTab}`} />;
}

function Loading({ label }: { label: string }) {
  const tone = useTone();
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: color.paper[tone] }}>
      <ActivityIndicator accessibilityLabel={label} color={color.action[tone]} />
    </View>
  );
}
