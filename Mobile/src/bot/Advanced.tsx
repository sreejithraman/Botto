import type { Bot, BottoService, ModelOption } from "@botto/core/contract";
import { defaultModelOf } from "@botto/core/presentation";
import { space } from "@botto/core/tokens";
import * as Clipboard from "expo-clipboard";
import { Link } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { Action, Detail, errorMessage, row, Section, useBotColors } from "./ui";

export function Advanced({ service, bot, folder, connected }: {
  readonly service: BottoService;
  readonly bot: Bot;
  readonly folder?: string;
  readonly connected: boolean;
}) {
  const colors = useBotColors();
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed">();

  async function copy(path: string) {
    try {
      const copied = await Clipboard.setStringAsync(path);
      setCopyStatus(copied ? "copied" : "failed");
    } catch {
      setCopyStatus("failed");
    }
  }

  return (
    <View style={{ gap: space[3] }}>
      <Action label="Advanced" expanded={open} onPress={() => setOpen(!open)} />
      {open && (
        <>
          <DefaultModel service={service} bot={bot} connected={connected} />
          {folder && (
            <Section title="Host folder">
              <Text selectable style={[textStyle("code"), { color: colors.ink }]}>{folder}</Text>
              <Action label="Copy host folder path" onPress={() => void copy(folder)} />
              {copyStatus === "copied" && <Detail>Path copied.</Detail>}
              {copyStatus === "failed" && <Detail error>Couldn’t copy the host folder path.</Detail>}
            </Section>
          )}
          <View style={row}>
            <Link href="/pairing" style={[textStyle("headline"), { color: colors.action, padding: space[3], minHeight: 44 }]}>Pairing</Link>
            <Link href="/settings" style={[textStyle("headline"), { color: colors.action, padding: space[3], minHeight: 44 }]}>Settings</Link>
          </View>
        </>
      )}
    </View>
  );
}

function DefaultModel({ service, bot, connected }: {
  readonly service: BottoService;
  readonly bot: Bot;
  readonly connected: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<readonly ModelOption[]>();
  const [loadError, setLoadError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const chosen = defaultModelOf(bot.defaultModel, options ?? []);
  const loadingSavedModel = chosen && connected && options === undefined && !loadError;

  useEffect(() => {
    if (!connected) return;
    let current = true;
    setLoadError(undefined);
    void service.listModels().then(
      (models) => { if (current) setOptions(models); },
      (failure: unknown) => { if (current) setLoadError(errorMessage(failure)); },
    );
    return () => { current = false; };
  }, [service, connected, attempt]);

  async function choose(model: ModelOption | null) {
    if (submitting.current || !connected) return;
    submitting.current = true;
    setSaveError(undefined);
    setSaving(true);
    try {
      await service.setDefaultModel(model);
      setOpen(false);
    } catch (failure) {
      setSaveError(errorMessage(failure));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title="Default model">
      <Detail>New Spaces start with this model.</Detail>
      <Action
        label={loadingSavedModel ? "Loading default model…" : chosen?.label ?? "Automatic"}
        accessibilityLabel="Default model"
        expanded={open}
        disabled={saving}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <>
          <Action label="Automatic" selected={!chosen} disabled={!connected || saving} onPress={() => void choose(null)} />
          {options && chosen && !chosen.option && (
            <Action label={`${chosen.label} (unavailable)`} selected disabled onPress={() => {}} />
          )}
          {options?.map((model) => (
            <Action
              key={model.id}
              label={`${model.label} · ${model.providerName}`}
              selected={model.id === chosen?.option?.id}
              disabled={!connected || saving}
              onPress={() => void choose(model)}
            />
          ))}
          {!connected && <Detail>Connect to change the default model.</Detail>}
          {connected && options === undefined && !loadError && <Detail>Loading models…</Detail>}
          {connected && options?.length === 0 && <Detail>No models available.</Detail>}
          {loadError && (
            <>
              <Detail error>{loadError}</Detail>
              <Action label="Retry models" disabled={!connected} onPress={() => setAttempt((value) => value + 1)} />
            </>
          )}
          {saveError && <Detail error>{saveError}</Detail>}
        </>
      )}
    </Section>
  );
}
