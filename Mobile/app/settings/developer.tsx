import { Redirect, useRouter } from "expo-router";
import { View } from "react-native";
import { space } from "@botto/core/tokens";
import { DeveloperMenuHapticsLink } from "../../src/haptics/DeveloperMenuHapticsLink";
import { internalHapticsToolsEnabled } from "../../src/haptics/internalTools";
import { SettingsGroup, SettingsPage } from "../../src/settings/SettingsForm";

export default function DeveloperRoute() {
  const router = useRouter();
  if (!internalHapticsToolsEnabled()) return <Redirect href="/settings" />;

  return (
    <SettingsPage title="Developer menu" onClose={() => router.dismissTo("/settings")}>
      <SettingsGroup>
        <View style={{ paddingHorizontal: space[3] }}><DeveloperMenuHapticsLink /></View>
      </SettingsGroup>
    </SettingsPage>
  );
}
