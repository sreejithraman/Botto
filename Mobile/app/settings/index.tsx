import { needsBotSetup } from "@botto/core/presentation";
import { useNavigation, useRouter } from "expo-router";
import { useNotifications } from "../../src/notifications";
import { SettingsScreen } from "../../src/settings/SettingsScreen";
import { useShell } from "../../src/shell/Shell";

export default function SettingsRoute() {
  const router = useRouter();
  const navigation = useNavigation();
  const notifications = useNotifications();
  const { isDemo, setDemoMode, service, settingsConnection, workspace, ready } = useShell();

  function close() {
    if (!navigation.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <SettingsScreen
      isDemo={isDemo}
      hasBot={ready && !!workspace.bot && !needsBotSetup(workspace.bot, workspace.spaces)}
      onDone={close}
      onForgotten={() => {
        if (navigation.isFocused()) router.dismissTo("/");
      }}
      onOpen={(destination) => router.push(destination)}
      onChangeDemo={(enabled) => {
        setDemoMode(enabled);
        if (!enabled && settingsConnection?.onLeaveDemo) settingsConnection.onLeaveDemo();
        else router.dismissTo("/");
      }}
      connection={!isDemo && settingsConnection ? {
        ...settingsConnection,
        state: workspace.connection?.state ?? "disconnected",
        reason: workspace.connection?.reason,
        reconnect: () => service.connect(),
      } : undefined}
      notifications={notifications}
    />
  );
}
