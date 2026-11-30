/**
 * A Space's workflow routine runs, where the routine said it would ask: each
 * open question answered in place, and the last run of each routine as a
 * quiet line (BottoMac's MacRoutineActivityView). The bot's page lists them too.
 */
import { type ReactNode, useEffect, useState } from "react";

import type { PendingRequest, WorkflowRoutineActivity } from "../../../../contract/model.ts";
import { NeedsYouCard } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";

export function RoutineRuns(props: {
  readonly spaceId: string;
  /** Why the questions can't be answered just now, such as a lost connection. */
  readonly paused?: string;
}): ReactNode {
  const { spaceId, paused } = props;
  const { service } = useShell();
  const runs = useRoutineRuns(spaceId);
  const results = runs.filter((run) => !run.question && run.result);
  return (
    <>
      {runs.flatMap((run) => {
        const { question } = run;
        if (!question) return [];
        return [
          <NeedsYouCard
            key={run.id}
            className="room__request"
            request={asRequest(run.id, question.title, question.choices)}
            where={run.routineName}
            {...(paused ? { paused } : {})}
            onRespond={async (response) => {
              if (response.kind === "choice") await service.answerWorkflowRoutineQuestion(question, response.choiceId);
            }}
          />,
        ];
      })}
      {results.length > 0 && (
        <ul className="room__runs" aria-label="Routine runs">
          {results.map((run) => (
            <li key={run.id} className="room__aside">
              {run.routineName} · {run.result}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * The runs the service reports for the open Space: read once, then kept
 * current by its events. An event that arrives first wins over the read.
 */
function useRoutineRuns(spaceId: string): readonly WorkflowRoutineActivity[] {
  const { service } = useShell();
  const [runs, setRuns] = useState<readonly WorkflowRoutineActivity[]>([]);
  useEffect(() => {
    let heard = false;
    let current = true;
    const stop = service.subscribe((event) => {
      if (event.type !== "workflowRoutineActivity" || event.spaceId !== spaceId) return;
      heard = true;
      setRuns(event.activity);
    });
    service.listWorkflowRoutineActivity(spaceId).then(
      (read) => {
        if (current && !heard) setRuns(read);
      },
      // Routine runs are optional for a Space; a read that fails leaves what's shown.
      () => {},
    );
    return () => {
      current = false;
      stop();
    };
  }, [service, spaceId]);
  return runs;
}

/** A workflow routine's question as a Needs-you card: its choices only, no written answer. */
export function asRequest(id: string, title: string, choices: readonly string[]): PendingRequest {
  return { id, kind: "approval", title, detail: "", choices: choices.map((choice) => ({ id: choice, label: choice })) };
}
