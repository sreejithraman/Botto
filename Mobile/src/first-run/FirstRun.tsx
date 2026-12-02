import type { Bot, BotLook, BottoService, Space } from "@botto/core/contract";
import { firstRunStep, setupMessage } from "@botto/core/presentation";
import { color } from "@botto/core/tokens";
import { createContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, TextInput, useWindowDimensions, View } from "react-native";
import { BotAvatar } from "../avatar";
import { LookPicker } from "../avatar/LookPicker";
import { useFirstRunLook } from "../avatar/useFirstRunLook";
import { textStyle } from "../design/fonts";
import { haptics } from "../haptics";
import { SetupButton, SetupNotice, SetupPage, SetupText, useSetupTone } from "../pairing/setupUI";
import { ShellButton } from "../shell/ShellControls";

export const FirstRunContext = createContext<ReactNode>(null);

/** Remains mounted while the paired workspace is open, including the Main Space handoff. */
export function useFirstRun({ service, bot, spaces, connected = true, openMain, openSettings }: {
  service: BottoService;
  bot?: Bot;
  spaces: readonly Space[];
  connected?: boolean;
  openMain: (id: string) => void;
  openSettings: () => void;
}) {
  const [progress, setProgress] = useState<{
    service: BottoService;
    state: "saving" | "saved" | "failed";
    problem?: string;
  }>();
  const pending = useRef<BottoService | undefined>(undefined);
  const introduced = useRef<BottoService | undefined>(undefined);
  const current = progress?.service === service ? progress : undefined;
  const saving = current?.state === "saving";
  const step = firstRunStep({
    bot, spaces, saving, saved: current?.state === "saved", providers: undefined, notNow: false,
  });
  const show = step === "meet" && (connected || introduced.current === service);
  const main = spaces.find((space) => space.isMain);

  useEffect(() => {
    if (show) introduced.current = service;
    if (!show && introduced.current === service && main) {
      introduced.current = undefined;
      openMain(main.id);
    }
  }, [main, openMain, service, show]);

  async function save(name: string, look: BotLook) {
    if (pending.current === service) return;
    pending.current = service;
    setProgress({ service, state: "saving" });
    try {
      await service.setUpBot({ name, look });
      if (pending.current === service) {
        setProgress({ service, state: "saved" });
        haptics.play("celebration");
      }
    } catch (error) {
      if (pending.current === service) setProgress({ service, state: "failed", problem: setupMessage(error) });
    } finally {
      if (pending.current === service) pending.current = undefined;
    }
  }

  if (!show || !bot) return null;
  return <FirstRunPage key={bot.id} bot={bot} saving={saving}
    problem={current?.problem} save={save} openSettings={openSettings} />;
}

function FirstRunPage({ bot, saving, problem, save, openSettings }: {
  bot: Bot;
  saving: boolean;
  problem?: string;
  save: (name: string, look: BotLook) => Promise<void>;
  openSettings: () => void;
}) {
  const [name, setName] = useState("");
  const { look, pick } = useFirstRunLook(bot.look);
  const tone = useSetupTone();
  const chosenName = name.trim() || bot.name;
  const { fontScale } = useWindowDimensions();
  const scrollsWithContent = fontScale >= 1.6;
  const footer = (
    <View style={{ gap: 10 }}>
      {problem && <SetupNotice message={problem} />}
      <SetupButton label={saving ? "Saving…" : `Say hello to ${chosenName}`}
        testID="t3-first-bot-save" disabled={saving} onPress={() => {
          Keyboard.dismiss();
          void save(chosenName, look);
        }} />
    </View>
  );

  return (
    <SetupPage footer={scrollsWithContent ? undefined : footer}>
      <View testID="t3-first-bot" style={{ gap: 18 }}>
        <View style={{ alignSelf: "flex-end" }}>
          <ShellButton label="Settings" name="gearshape" testID="t3-first-bot-settings" onPress={() => {
            Keyboard.dismiss();
            openSettings();
          }} />
        </View>
        <View style={{ alignItems: "center", marginTop: -34 }}>
          <BotAvatar size={120} look={look} motion="live" />
        </View>
        <View style={{ gap: 6 }}>
          <SetupText kind="largeTitle">Meet your new bot</SetupText>
          <SetupText tone="inkSecondary">Give it a name and a look. You can change both whenever you like.</SetupText>
        </View>
        <View style={{ gap: 8 }}>
          <TextInput accessibilityLabel="Your bot’s name" testID="t3-first-bot-name" value={name} onChangeText={setName}
            editable={!saving} placeholder={bot.name} placeholderTextColor={color.inkTertiary[tone]}
            textContentType="nickname" autoCapitalize="words" returnKeyType="done"
            style={[textStyle("title2"), {
              minHeight: 56, borderRadius: 20, paddingHorizontal: 16, textAlign: "center", borderCurve: "continuous",
              color: color.ink[tone], backgroundColor: color.surface[tone],
            }]} />
          <SetupText kind="footnote" tone="inkSecondary">Its main space gets this name too.</SetupText>
        </View>
        <LookPicker look={look} identifier="t3-first-bot" disabled={saving} onChange={(value) => {
          Keyboard.dismiss();
          pick(value);
        }} />
        {scrollsWithContent && footer}
      </View>
    </SetupPage>
  );
}
