import { useRouter, useSitemap } from "expo-router";
import { SettingsScreen } from "../../src/settings/SettingsScreen";
import { useShell } from "../../src/shell/Shell";

export default function SettingsRoute() {
  const router = useRouter();
  const sitemap = useSitemap();
  const { isDemo, setDemoMode, service, settingsConnection, settingsNotifications, workspace } = useShell();
  const hasNotifications = sitemap?.children.some(({ href }) => href === "/notifications") ?? false;

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <SettingsScreen
      isDemo={isDemo}
      onDone={close}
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
      notifications={settingsNotifications}
      notificationsAvailable={hasNotifications}
    />
  );
}
