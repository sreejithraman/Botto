import type { BottoService, Space, WorkflowRoutineProposal } from "@botto/core/contract";
import { dayName, everyDay, scheduleWords, weekdays, weekends } from "@botto/core/presentation";
import { radius, space } from "@botto/core/tokens";
import { Button, Host, HStack, Image, Menu, Spacer, Text as MenuText } from "@expo/ui/swift-ui";
import {
  accessibilityLabel, buttonStyle, contentShape, disabled, font, foregroundColor, frame, menuIndicator, menuStyle, padding, shapes,
} from "@expo/ui/swift-ui/modifiers";
import { useRef, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { Action, Detail, errorMessage, Field, row, routineSpaceTitle, useBotColors } from "./ui";

const repeatOptions = [
  { label: "Every day", days: everyDay },
  { label: "Weekdays", days: weekdays },
  { label: "Weekends", days: weekends },
  { label: "Pick days", days: undefined },
] as const;

const weekOrder = [1, 2, 3, 4, 5, 6, 0];

export function RoutineForm({ service, spaces, connected, onCreated, onCancel }: {
  readonly service: BottoService;
  readonly spaces: readonly Space[];
  readonly connected: boolean;
  readonly onCreated: () => void;
  readonly onCancel: () => void;
}) {
  const colors = useBotColors();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [time, setTime] = useState("08:00");
  const [repeat, setRepeat] = useState<(typeof repeatOptions)[number]>(repeatOptions[0]);
  const [customDays, setCustomDays] = useState<readonly number[]>(weekdays);
  const [asks, setAsks] = useState(false);
  const [spaceId, setSpaceId] = useState<string>();
  const [proposal, setProposal] = useState<WorkflowRoutineProposal>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  const liveSpaces = spaces.filter((item) => !item.isArchived);
  const target = spaceId === undefined && asks
    ? liveSpaces.find((item) => item.isMain) ?? liveSpaces[0]
    : liveSpaces.find((item) => item.id === spaceId);
  const destination = target ? routineSpaceTitle(target) : spaceId === undefined ? "Its own Space" : "Choose a Space";
  const proposalSpace = liveSpaces.find((item) => item.id === proposal?.spaceId);
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(time.trim());
  const days = repeat.days ?? customDays;
  const schedule = clock && days.length > 0 ? { hour: Number(clock[1]), minute: Number(clock[2]), days } : undefined;
  const destinationReady = target !== undefined || (!asks && spaceId === undefined);
  const ready = !!name.trim() && !!prompt.trim() && schedule !== undefined && destinationReady;

  async function submit() {
    if (submitting.current) return;
    if (!connected) {
      setError("Connect to save this routine.");
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError(undefined);
    try {
      if (proposal) {
        await service.turnOnWorkflowRoutine(proposal);
        onCreated();
      } else if (schedule) {
        const input = { name: name.trim(), prompt: prompt.trim(), schedule };
        if (asks && target) setProposal(await service.proposeWorkflowRoutine({ ...input, spaceId: target.id }));
        else if (!asks) {
          await service.createRoutine(spaceId === undefined ? input : { ...input, spaceId });
          onCreated();
        }
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={[styles.form, { backgroundColor: colors.raised }]}>
      <Text accessibilityRole="header" style={[textStyle("title3"), { color: colors.ink }]}>
        {proposal ? `Turn on “${proposal.name}”?` : "New routine"}
      </Text>
      {proposal ? (
        <>
          <Detail>{scheduleWords(proposal.schedule, { chosenDays: true })}</Detail>
          <Detail>{`Asks in ${proposalSpace ? routineSpaceTitle(proposalSpace) : "the selected Space"}`}</Detail>
          <Detail>{proposal.prompt}</Detail>
        </>
      ) : (
        <>
          <Field accessibilityLabel="Routine name" placeholder="Name" value={name} onChangeText={setName} editable={!saving} />
          <Field accessibilityLabel="Routine prompt" placeholder="What should Botto do?" multiline value={prompt} onChangeText={setPrompt} editable={!saving} />
          <Detail>Repeat</Detail>
          <View style={row}>
            {repeatOptions.map((option) => (
              <Action key={option.label} label={option.label} selected={repeat === option} disabled={saving} onPress={() => setRepeat(option)} />
            ))}
          </View>
          {repeat.days === undefined && (
            <View style={row}>
              {weekOrder.map((day) => (
                <Action
                  key={day}
                  label={dayName(day, "short")}
                  accessibilityLabel={dayName(day, "long")}
                  selected={customDays.includes(day)}
                  disabled={saving}
                  onPress={() => setCustomDays((current) => current.includes(day) ? current.filter((item) => item !== day) : [...current, day])}
                />
              ))}
            </View>
          )}
          <Detail>Time on the host (24-hour)</Detail>
          <Field accessibilityLabel="Time (HH:MM)" placeholder="HH:MM" value={time} onChangeText={setTime} editable={!saving} />
          <View style={row}>
            <Text style={[textStyle("headline"), { color: colors.ink }]}>Ask before each run</Text>
            <Switch accessibilityLabel="Ask before each run" value={asks} onValueChange={setAsks} disabled={saving} />
          </View>
          {asks ? (
            <>
              <Detail>Ask in</Detail>
              <View style={row}>
                {liveSpaces.map((item) => (
                  <Action key={item.id} label={routineSpaceTitle(item)} selected={target?.id === item.id} disabled={saving} onPress={() => setSpaceId(item.id)} />
                ))}
              </View>
            </>
          ) : (
            <View style={styles.spaceField}>
              <Detail>Runs in</Detail>
              <Host matchContents={{ vertical: true }} style={[styles.spaceOutline, { borderColor: colors.line }]}>
                <Menu
                  label={(
                    <HStack modifiers={[frame({ minHeight: 44 }), padding({ horizontal: space[3] }), contentShape(shapes.rectangle())]}>
                      <MenuText modifiers={[font({ textStyle: "body" }), foregroundColor(colors.ink)]}>{destination}</MenuText>
                      <Spacer />
                      <Image systemName="chevron.down" size={13} color={colors.secondary} />
                    </HStack>
                  )}
                  modifiers={[
                    menuStyle("button"), buttonStyle("plain"), menuIndicator("hidden"),
                    accessibilityLabel(`Runs in, ${destination}`), disabled(saving),
                  ]}
                >
                  <Button label="Its own Space" systemImage={spaceId === undefined ? "checkmark" : undefined} onPress={() => setSpaceId(undefined)} />
                  {liveSpaces.map((item) => (
                    <Button key={item.id} label={routineSpaceTitle(item)}
                      systemImage={item.id === spaceId ? "checkmark" : undefined} onPress={() => setSpaceId(item.id)} />
                  ))}
                </Menu>
              </Host>
            </View>
          )}
        </>
      )}
      {error && <Detail error>{error}</Detail>}
      <View style={row}>
        <Action label={proposal ? "Back" : "Cancel"} disabled={saving} onPress={() => {
          if (proposal) {
            setProposal(undefined);
            setError(undefined);
          } else onCancel();
        }} />
        <Action
          label={saving ? "Saving…" : proposal ? "Turn on" : asks ? "Review routine" : "Add routine"}
          disabled={saving || (!proposal && !ready)}
          onPress={() => void submit()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { borderRadius: radius.large, gap: space[3], padding: space[4] },
  spaceField: { gap: space[2] },
  spaceOutline: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.medium },
});
