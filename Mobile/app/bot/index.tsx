import { Stack, useRouter } from "expo-router";
import { BotPage } from "../../src/bot/BotPage";
import { useShell } from "../../src/shell/Shell";

export default function BotRoute() {
  const router = useRouter();
  const { service } = useShell();
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BotPage service={service} onClose={close} />
    </>
  );
}
