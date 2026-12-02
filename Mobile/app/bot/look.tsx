import { needsBotSetup } from "@botto/core/presentation";
import { useRouter } from "expo-router";
import { Text } from "react-native";
import { LookEditor, LookEditorPage } from "../../src/avatar/LookEditor";
import { useBotColors } from "../../src/bot/ui";
import { useShell } from "../../src/shell/Shell";

export default function ChangeLookRoute() {
  const router = useRouter();
  const colors = useBotColors();
  const { service, ready, workspace, workspaceScope, connected, isDemo } = useShell();
  const bot = ready && workspace.bot && !needsBotSetup(workspace.bot, workspace.spaces) ? workspace.bot : undefined;

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <LookEditorPage onBack={back}>
      {bot ? <LookEditor key={JSON.stringify([workspaceScope, bot.id])} service={service} bot={bot}
        connected={connected} isDemo={isDemo} /> :
        <Text style={{ color: colors.secondary }}>{ready ? "Open a workspace to change your bot’s look." : "Opening look…"}</Text>}
    </LookEditorPage>
  );
}
