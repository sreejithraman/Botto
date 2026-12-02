import type { BottoService, Routine, Space, WorkflowRoutine, WorkflowRoutineActivity } from "@botto/core/contract";
import { scheduleWords } from "@botto/core/presentation";
import { radius, space } from "@botto/core/tokens";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { RoutineForm } from "./RoutineForm";
import { Action, Detail, errorMessage, row, routineSpaceTitle, Section, useBotColors } from "./ui";

type RoutineEntry = { readonly kind: "scheduled"; readonly routine: Routine }
  | { readonly kind: "workflow"; readonly routine: WorkflowRoutine };

export function Routines({ service, spaces, connected }: {
  readonly service: BottoService;
  readonly spaces: readonly Space[];
  readonly connected: boolean;
}) {
  const colors = useBotColors();
  const [scheduled, setScheduled] = useState<readonly Routine[]>();
  const [workflows, setWorkflows] = useState<readonly WorkflowRoutine[]>();
  const [activity, setActivity] = useState<Readonly<Record<string, readonly WorkflowRoutineActivity[]>>>({});
  const [adding, setAdding] = useState(false);
  const [deletionKey, setDeletionKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [changeError, setChangeError] = useState<string>();
  const active = useRef(false);
  const changing = useRef(false);
  const readId = useRef(0);

  const load = useCallback(async () => {
    if (!active.current) return;
    const read = ++readId.current;
    const [routines, workflowRoutines] = await Promise.allSettled([service.listRoutines(), service.listWorkflowRoutines()]);
    if (read !== readId.current) return;
    let failure: unknown;
    if (routines.status === "fulfilled") setScheduled(routines.value);
    else failure = routines.reason;
    if (workflowRoutines.status === "fulfilled") {
      setWorkflows(workflowRoutines.value);
      const spaceIds = [...new Set(workflowRoutines.value.map(({ proposal }) => proposal.spaceId))];
      const results = await Promise.allSettled(spaceIds.map(async (spaceId) => [spaceId, await service.listWorkflowRoutineActivity(spaceId)] as const));
      if (read !== readId.current) return;
      const found = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      setActivity((current) => ({ ...current, ...Object.fromEntries(found) }));
      failure ??= results.find((result) => result.status === "rejected")?.reason;
    } else {
      failure ??= workflowRoutines.reason;
    }
    setLoadError(failure === undefined ? undefined : errorMessage(failure));
  }, [service]);

  useEffect(() => {
    if (!connected) return;
    active.current = true;
    const stop = service.subscribe((event) => {
      if (event.type === "workflowRoutineActivity") void load();
    });
    void load();
    return () => {
      active.current = false;
      readId.current += 1;
      stop();
    };
  }, [service, connected, load]);

  async function change(action: () => Promise<unknown>) {
    if (changing.current || !active.current) return;
    changing.current = true;
    setBusy(true);
    setChangeError(undefined);
    try {
      await action();
      await load();
    } catch (failure) {
      setChangeError(errorMessage(failure));
      await load();
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  function toggle(entry: RoutineEntry, enabled: boolean) {
    return change(() => entry.kind === "scheduled"
      ? service.setRoutineEnabled(entry.routine.id, enabled)
      : service.setWorkflowRoutineEnabled(entry.routine, enabled));
  }

  async function remove(entry: RoutineEntry) {
    await change(async () => {
      if (entry.kind === "scheduled") await service.deleteRoutine(entry.routine.id);
      else await service.deleteWorkflowRoutine(entry.routine);
      setDeletionKey(undefined);
    });
  }

  const entries: RoutineEntry[] = [
    ...(scheduled ?? []).map((routine) => ({ kind: "scheduled" as const, routine })),
    ...(workflows ?? []).map((routine) => ({ kind: "workflow" as const, routine })),
  ];
  const ready = connected && !busy;

  return (
    <Section title="Routines">
      {entries.length === 0 && !loadError && (
        <Detail>
          {scheduled && workflows ? "No routines yet." : connected ? "Loading routines…" : "Connect to see routines."}
        </Detail>
      )}
      {entries.map((entry) => {
        const { routine } = entry;
        const key = `${entry.kind}:${routine.id}`;
        const definition = entry.kind === "scheduled" ? entry.routine : entry.routine.proposal;
        const target = spaces.find((candidate) => candidate.id === definition.spaceId);
        const questions = entry.kind === "workflow"
          ? (activity[entry.routine.proposal.spaceId] ?? []).flatMap(({ question }) => (
            question?.routineId === routine.id ? [question] : []
          ))
          : [];

        return (
          <View key={key} style={[styles.routine, { backgroundColor: colors.raised }]}>
            <Text style={[textStyle("headline"), { color: colors.ink }]}>{definition.name}</Text>
            <Detail>{scheduleWords(definition.schedule, { chosenDays: true })}</Detail>
            {target && <Detail>{entry.kind === "workflow" ? "Asks in" : "In"} {routineSpaceTitle(target)}</Detail>}
            <Detail>{definition.prompt}</Detail>
            <View style={row}>
              <Switch
                accessibilityLabel={`${definition.name} active`}
                disabled={!ready}
                value={routine.enabled}
                onValueChange={(enabled) => void toggle(entry, enabled)}
              />
              <Action label="Delete" accessibilityLabel={`Delete ${definition.name}`} disabled={!ready} onPress={() => setDeletionKey(key)} />
            </View>
            {deletionKey === key && (
              <View style={{ gap: space[2] }}>
                <Text style={[textStyle("headline"), { color: colors.ink }]}>{`Delete “${definition.name}”?`}</Text>
                <View style={row}>
                  <Action label="Cancel" disabled={busy} onPress={() => setDeletionKey(undefined)} />
                  <Action label="Delete routine" destructive disabled={!ready} onPress={() => void remove(entry)} />
                </View>
              </View>
            )}
            {entry.kind === "workflow" && questions.map((question) => (
              <View key={question.runId} style={[styles.question, { backgroundColor: colors.selection }]}>
                <Text style={[textStyle("headline"), { color: colors.ink }]}>{question.title}</Text>
                <View style={row}>
                  {question.choices.map((choice) => (
                    <Action
                      key={choice}
                      label={choice}
                      disabled={!ready}
                      onPress={() => void change(async () => {
                        const spaceId = entry.routine.proposal.spaceId;
                        const conversation = await service.selectSpace(spaceId);
                        if (conversation?.spaceId !== spaceId) throw new Error("Couldn’t open the Space for this routine.");
                        if (active.current) await service.answerWorkflowRoutineQuestion(question, choice);
                      })}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        );
      })}
      {adding ? (
        <RoutineForm
          service={service}
          spaces={spaces}
          connected={connected}
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            void load();
          }}
        />
      ) : (
        <Action label="Add a routine" onPress={() => setAdding(true)} />
      )}
      {loadError && (
        <>
          <Detail error>{loadError}</Detail>
          <Action label="Retry routines" disabled={!connected} onPress={() => void load()} />
        </>
      )}
      {changeError && <Detail error>{changeError}</Detail>}
    </Section>
  );
}

const styles = StyleSheet.create({
  routine: { padding: space[4], gap: space[2], borderRadius: radius.large },
  question: { padding: space[3], gap: space[2], borderRadius: radius.medium },
});
