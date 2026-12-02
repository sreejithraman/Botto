import { FakeBottoService } from "@botto/core/fake";
import { Stack, useRouter } from "expo-router";
import { BotPage } from "../../src/bot/BotPage";

const demo = new FakeBottoService();

export default function BotRoute() {
  const router = useRouter();
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BotPage service={demo} onClose={close} />
    </>
  );
}
