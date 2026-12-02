import type { BottoService } from "@botto/core/contract";
import { skillFile, skillName } from "@botto/core/presentation";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { Action, Detail, errorMessage, Section, useBotColors } from "./ui";

export function Skills({ service, paths, connected }: {
  readonly service: BottoService;
  readonly paths: readonly string[];
  readonly connected: boolean;
}) {
  const [open, setOpen] = useState<string>();

  return (
    <Section title="Skills">
      {paths.length === 0 && <Detail>No skills yet.</Detail>}
      {paths.map((path) => (
        <View key={path} style={{ gap: 8 }}>
          <Action label={skillName(path)} expanded={open === path} onPress={() => setOpen(open === path ? undefined : path)} />
          {open === path && <SkillSource service={service} path={skillFile(path)} connected={connected} />}
        </View>
      ))}
    </Section>
  );
}

function SkillSource({ service, path, connected }: {
  readonly service: BottoService;
  readonly path: string;
  readonly connected: boolean;
}) {
  const colors = useBotColors();
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!connected) return;
    let current = true;
    setError(undefined);
    void service.readSkill(path).then(
      (contents) => { if (current) setText(contents); },
      (failure: unknown) => { if (current) setError(errorMessage(failure)); },
    );
    return () => { current = false; };
  }, [service, path, connected, attempt]);

  if (error) {
    return (
      <>
        <Detail error>{error}</Detail>
        <Action label="Retry skill" disabled={!connected} onPress={() => setAttempt((value) => value + 1)} />
      </>
    );
  }
  if (text === undefined) return <Detail>{connected ? "Opening skill…" : "Connect to open this skill."}</Detail>;
  if (!text) return <Detail>This skill is empty.</Detail>;
  return <Text selectable style={[textStyle("body"), { color: colors.ink }]}>{text}</Text>;
}
