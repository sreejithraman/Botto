/**
 * Routines: prompts the bot runs on a schedule, and workflow routines that ask
 * in a Space before each run. Each can be paused or deleted here, and a
 * workflow routine's question is answered in place (BottoMac's MacRoutinesPage).
 */
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";

import type {
  Routine,
  RoutineSchedule,
  Space,
  WorkflowRoutine,
  WorkflowRoutineActivity,
  WorkflowRoutineProposal,
} from "@botto/core/contract";
import {
  Button,
  Card,
  Dialog,
  LoadingState,
  MenuButton,
  NeedsYouCard,
  Segmented,
  Switch,
  TextArea,
  TextField,
} from "../../../../ui/components/index.ts";
import { displayTitle } from "@botto/core/domain";
import { useShell } from "../../../../ui/shell/index.ts";
import { asRequest } from "../space/RoutineRuns.tsx";
import { dayName, everyDay, scheduleWords, weekdays, weekends } from "@botto/core/presentation";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const routineSpaceTitle = (space: Space) => space.isMain ? "Main Space" : displayTitle(space);

type Deletion = { readonly kind: "scheduled"; readonly routine: Routine } | { readonly kind: "workflow"; readonly routine: WorkflowRoutine };

export function Routines(props: { readonly connected: boolean }): ReactNode {
  const { connected } = props;
  const { service, botName, snapshot, bot } = useShell();
  const heading = useId();
  const [routines, setRoutines] = useState<readonly Routine[]>();
  const [workflows, setWorkflows] = useState<readonly WorkflowRoutine[]>([]);
  const [activity, setActivity] = useState<Readonly<Record<string, readonly WorkflowRoutineActivity[]>>>({});
  // A read's failure and a change's are kept apart, so a read that works can't hide a change that didn't.
  const [loadFailure, setLoadFailure] = useState<string>();
  const [changeFailure, setChangeFailure] = useState<string>();
  const failure = changeFailure ?? loadFailure;
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Deletion>();
  const [updating, setUpdating] = useState<ReadonlySet<string>>(new Set());

  // Only the latest read shows, so a slow one can't undo a change made after it started.
  const reads = useRef(0);
  const load = useCallback(async () => {
    const read = ++reads.current;
    try {
      const [scheduled, workflow] = await Promise.all([service.listRoutines(), service.listWorkflowRoutines()]);
      const spaces = [...new Set(workflow.map((routine) => routine.proposal.spaceId))];
      const runs = await Promise.all(spaces.map((spaceId) => service.listWorkflowRoutineActivity(spaceId).catch(() => [])));
      if (read !== reads.current) return;
      setRoutines(scheduled);
      setWorkflows(workflow);
      setActivity(Object.fromEntries(spaces.map((spaceId, index) => [spaceId, runs[index] ?? []])));
      setLoadFailure(undefined);
    } catch (error) {
      if (read === reads.current) setLoadFailure(`Routines didn’t load: ${message(error)}`);
    }
  }, [service]);

  const botId = bot?.id;
  useEffect(() => {
    if (connected && botId) void load();
  }, [connected, botId, load]);

  /** Runs one change to a routine, one at a time per routine, and shows what went wrong in place. */
  const update = (id: string, action: () => Promise<unknown>) => {
    if (updating.has(id)) return;
    // A read already underway predates this change; the read after it shows the result.
    reads.current += 1;
    setUpdating((current) => new Set(current).add(id));
    setChangeFailure(undefined);
    action()
      .then(load, (error: unknown) => setChangeFailure(message(error)))
      .finally(() =>
        setUpdating((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        }),
      );
  };

  const spaceName = (spaceId: string | undefined) => {
    const space = snapshot.spaces.find((candidate) => candidate.id === spaceId);
    return space && routineSpaceTitle(space);
  };
  const nothing = routines !== undefined && routines.length === 0 && workflows.length === 0;

  return (
    <section className="bot-section" aria-labelledby={heading}>
      <div className="bot-section__head">
        <h2 id={heading} className="bot-section__title">
          Routines
        </h2>
        {!adding && (
          <Button variant="soft" size="small" icon="plus" disabled={!connected} onClick={() => setAdding(true)}>
            Add a routine
          </Button>
        )}
      </div>
      <p className="bot-section__blurb">
        Things {botName} does on a schedule. You can also just ask {botName} in a Space, like “every Sunday at 8, plan my week.”
      </p>
      {routines === undefined && !failure ? (
        connected ? (
          <LoadingState label="Looking for routines…" />
        ) : (
          <p className="bot-section__quiet">Routines show here once {botName} is connected.</p>
        )
      ) : nothing && !adding ? (
        <p className="bot-section__quiet">No routines yet.</p>
      ) : (
        <ul className="bot-rows">
          {(routines ?? []).map((routine) => (
            <li key={routine.id} className="bot-routine">
              <RoutineRow
                name={routine.name}
                detail={[scheduleWords(routine.schedule, { chosenDays: true }), spaceName(routine.spaceId) && `in ${spaceName(routine.spaceId)}`, !routine.enabled && "Paused"]}
                prompt={routine.prompt}
                enabled={routine.enabled}
                busy={updating.has(routine.id) || !connected}
                onToggle={(enabled) => update(routine.id, () => service.setRoutineEnabled(routine.id, enabled))}
                onDelete={() => setDeleting({ kind: "scheduled", routine })}
              />
            </li>
          ))}
          {workflows.map((routine) => {
            const { proposal } = routine;
            const questions = (activity[proposal.spaceId] ?? []).flatMap((run) =>
              run.question?.routineId === routine.id ? [{ run, question: run.question }] : [],
            );
            return (
              <li key={routine.id} className="bot-routine">
                <RoutineRow
                  name={proposal.name}
                  detail={[
                    scheduleWords(proposal.schedule, { chosenDays: true }),
                    spaceName(proposal.spaceId) && `asks in ${spaceName(proposal.spaceId)}`,
                    !routine.enabled && "Paused",
                  ]}
                  prompt={proposal.prompt}
                  enabled={routine.enabled}
                  busy={updating.has(routine.id) || !connected}
                  onToggle={(enabled) => update(routine.id, () => service.setWorkflowRoutineEnabled(routine, enabled))}
                  onDelete={() => setDeleting({ kind: "workflow", routine })}
                />
                {questions.map(({ run, question }) => (
                  <NeedsYouCard
                    key={run.id}
                    className="bot-routine__question"
                    request={asRequest(run.id, question.title, question.choices)}
                    where={proposal.name}
                    {...(connected ? {} : { paused: `${botName} is offline. Answer once it’s back.` })}
                    onRespond={async (response) => {
                      if (response.kind !== "choice") return;
                      // A question is answered in its own Space (ADR 0003), so open it first.
                      await service.selectSpace(proposal.spaceId);
                      await service.answerWorkflowRoutineQuestion(question, response.choiceId);
                      await load();
                    }}
                  />
                ))}
              </li>
            );
          })}
        </ul>
      )}
      {failure && (
        <div className="bot-section__error" role="alert">
          <p>{failure}</p>
          <Button variant="soft" size="small" disabled={!connected} onClick={() => {
              setChangeFailure(undefined);
              setLoadFailure(undefined);
              void load();
            }}>
            Refresh routines
          </Button>
        </div>
      )}
      {adding && (
        <RoutineForm
          spaces={snapshot.spaces}
          botName={botName}
          onDone={() => {
            setAdding(false);
            void load();
          }}
        />
      )}
      <Dialog
        open={deleting !== undefined}
        onClose={() => setDeleting(undefined)}
        title="Delete this routine?"
        actions={
          <>
            <Button variant="soft" onClick={() => setDeleting(undefined)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const chosen = deleting;
                setDeleting(undefined);
                if (!chosen) return;
                update(chosen.routine.id, () =>
                  chosen.kind === "scheduled"
                    ? service.deleteRoutine(chosen.routine.id)
                    : service.deleteWorkflowRoutine(chosen.routine),
                );
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p>
          “{deleting?.kind === "workflow" ? deleting.routine.proposal.name : deleting?.routine.name}” won’t run again. Its Space stays.
        </p>
      </Dialog>
    </section>
  );
}

function RoutineRow(props: {
  readonly name: string;
  readonly detail: readonly (string | false | undefined)[];
  readonly prompt: string;
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onDelete: () => void;
}): ReactNode {
  const { name, detail, prompt, enabled, busy, onToggle, onDelete } = props;
  return (
    <div className="bot-routine__row" title={prompt}>
      <span className="bot-routine__text">
        <span className="bot-routine__name">{name}</span>
        <span className="bot-routine__detail">{detail.filter(Boolean).join(" · ")}</span>
      </span>
      <Switch label={`${name} active`} labelHidden checked={enabled} disabled={busy} onChange={onToggle} />
      <Button variant="ghost" size="small" aria-label={`Delete ${name}`} disabled={busy} onClick={onDelete}>
        Delete
      </Button>
    </div>
  );
}

type Days = "every" | "weekdays" | "weekends";
const dayPresets: Readonly<Record<Days, readonly number[]>> = { every: everyDay, weekdays, weekends };
/** Monday first, as BottoMac's day buttons. */
const weekOrder = [1, 2, 3, 4, 5, 6, 0];

function RoutineForm(props: { readonly spaces: readonly Space[]; readonly botName: string; readonly onDone: () => void }): ReactNode {
  const { spaces, botName, onDone } = props;
  const { service } = useShell();
  const heading = useId();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [time, setTime] = useState("08:00");
  const [days, setDays] = useState<Days>("every");
  const [asks, setAsks] = useState(false);
  const [chosenDays, setChosenDays] = useState<ReadonlySet<number>>(new Set([1, 3, 5]));
  const live = spaces.filter((space) => !space.isArchived);
  const [spaceId, setSpaceId] = useState<string>();
  const [proposal, setProposal] = useState<WorkflowRoutineProposal>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const target = spaceId === undefined && asks
    ? live.find((space) => space.isMain) ?? live[0]
    : live.find((space) => space.id === spaceId);
  const proposalSpace = spaces.find((space) => space.id === proposal?.spaceId);
  const destination = target ? routineSpaceTitle(target)
    : !asks && spaceId === undefined ? "Its own Space" : "Choose a Space";
  const destinationHeading = `${heading}-destination`;
  const schedule = (): RoutineSchedule | undefined => {
    const [hour, minute] = time.split(":").map(Number);
    if (hour === undefined || minute === undefined || Number.isNaN(hour) || Number.isNaN(minute)) return undefined;
    return { hour, minute, days: asks ? weekOrder.filter((day) => chosenDays.has(day)) : dayPresets[days] };
  };
  const destinationReady = target !== undefined || (!asks && spaceId === undefined);
  const ready = name.trim() !== "" && prompt.trim() !== "" && schedule() !== undefined
    && destinationReady && (!asks || chosenDays.size > 0);

  const run = (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setError(undefined);
    action()
      .catch((caught: unknown) => setError(message(caught)))
      .finally(() => setSaving(false));
  };
  const add = () =>
    run(async () => {
      const chosen = schedule();
      if (!chosen) return;
      const input = { name, prompt, schedule: chosen };
      if (asks) {
        if (!target) return;
        setProposal(await service.proposeWorkflowRoutine({ ...input, spaceId: target.id }));
        return;
      }
      await service.createRoutine(spaceId === undefined ? input : { ...input, spaceId });
      onDone();
    });

  return (
    <Card tone="raised" className="bot-routine-form">
      <form
        aria-labelledby={heading}
        onSubmit={(event) => {
          event.preventDefault();
          if (proposal) {
            run(async () => {
              await service.turnOnWorkflowRoutine(proposal);
              onDone();
            });
          } else if (ready) add();
        }}
      >
        <h3 id={heading} className="bot-routine-form__title">
          {proposal ? `Turn on “${proposal.name}”?` : "New routine"}
        </h3>
        {proposal ? (
          <div className="bot-routine-form__review">
            <p>{scheduleWords(proposal.schedule, { chosenDays: true })}</p>
            <p>Asks in {proposalSpace ? routineSpaceTitle(proposalSpace) : "the selected Space"}</p>
            <p className="bot-routine-form__prompt">{proposal.prompt}</p>
            <p className="bot-section__quiet">
              This routine uses this computer’s clock. {botName} will ask in this Space before each run.
            </p>
          </div>
        ) : (
          <>
            <TextField label="Name" placeholder="Morning brief" value={name} onChange={(event) => setName(event.target.value)} />
            <TextArea
              label={`What should ${botName} do?`}
              placeholder="Summarize the news and my calendar."
              rows={3}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
            <Switch label="Ask before each run" checked={asks} onChange={setAsks} />
            <div className="bot-routine-form__when">
              {asks ? (
                <div className="bot-routine-form__days" role="group" aria-label="Days">
                  {weekOrder.map((day) => (
                    <button
                      key={day}
                      type="button"
                      className="bot-day"
                      aria-pressed={chosenDays.has(day)}
                      aria-label={dayName(day, "long")}
                      onClick={() =>
                        setChosenDays((current) => {
                          const next = new Set(current);
                          if (!next.delete(day)) next.add(day);
                          return next;
                        })
                      }
                    >
                      {dayName(day, "short")}
                    </button>
                  ))}
                </div>
              ) : (
                <Segmented<Days>
                  label="Days"
                  value={days}
                  onChange={setDays}
                  options={[
                    { value: "every", label: "Every day" },
                    { value: "weekdays", label: "Weekdays" },
                    { value: "weekends", label: "Weekends" },
                  ]}
                />
              )}
              <TextField label="Time" labelHidden type="time" className="bot-routine-form__time" value={time} onChange={(event) => setTime(event.target.value)} />
            </div>
            <div
              className={asks ? "b-field" : "b-field bot-routine-form__destination"}
              role={asks ? undefined : "group"}
              aria-labelledby={asks ? undefined : destinationHeading}
            >
              {!asks && <span className="b-field__label" id={destinationHeading}>Runs in</span>}
              <MenuButton
                label="Space"
                text={asks && target ? `Asks in ${destination}` : destination}
                icon="chevronDown"
                items={[
                  ...(asks ? [] : [{
                    id: "own-space",
                    label: "Its own Space",
                    checked: spaceId === undefined,
                    onSelect: () => setSpaceId(undefined),
                  }]),
                  ...live.map((space) => ({
                    id: `space:${space.id}`,
                    label: routineSpaceTitle(space),
                    checked: space.id === target?.id,
                    onSelect: () => setSpaceId(space.id),
                  })),
                ]}
              />
            </div>
          </>
        )}
        {error && (
          <p className="bot-section__error" role="alert">
            {error}
          </p>
        )}
        <div className="bot-routine-form__actions">
          <Button variant="soft" disabled={saving} onClick={() => (proposal ? (setProposal(undefined), setError(undefined)) : onDone())}>
            {proposal ? "Back" : "Cancel"}
          </Button>
          <Button type="submit" variant="primary" busy={saving} disabled={!proposal && !ready}>
            {proposal ? "Turn on" : asks ? "Review" : "Add"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
