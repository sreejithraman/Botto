import {
  BottoServiceError, type BottoService, type ConnectionState, type Conversation, type PendingRequest, type QuestionAnswers, type RequestChoice,
  type RequestResponse, type WorkflowRoutineActivity, type WorkflowRoutineQuestion,
} from "@botto/core/contract";
import { allowsFutureActions, hasSameWireRevision, offersTextAnswer, resolveQuestionAnswers } from "@botto/core/domain";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

type Status = "ready" | "sending" | "answered" | "blocked";

interface RequestSource {
  readonly request: PendingRequest;
  readonly routine?: { readonly name: string; readonly question: WorkflowRoutineQuestion };
}

export interface SpaceRequest extends RequestSource {
  readonly key: number;
  readonly attempt: number;
  readonly draft: string;
  readonly answers: QuestionAnswers;
  readonly ambiguous: boolean;
  readonly status: Status;
  readonly notice?: string;
}

let nextRow = 0;

function sameSource(first: RequestSource, second: RequestSource) {
  return first.routine?.question.routineId === second.routine?.question.routineId &&
    hasSameWireRevision(first.request, second.request);
}

function reconcile(previous: readonly SpaceRequest[], sources: readonly RequestSource[]) {
  const counts = new Map<string, number>();
  for (const { request } of sources) counts.set(request.id, (counts.get(request.id) ?? 0) + 1);

  return sources.map((source) => {
    const ambiguous = counts.get(source.request.id) !== 1;
    const existing = previous.find((row) => !row.ambiguous && !ambiguous && sameSource(row, source));
    if (existing) return existing.routine?.name === source.routine?.name ? existing : { ...existing, ...source };
    return { ...source, key: ++nextRow, attempt: 0, draft: "", answers: {}, ambiguous, status: "ready" } as const;
  });
}

interface RequestSnapshot {
  readonly requests: readonly SpaceRequest[];
  readonly routines: readonly SpaceRequest[];
  readonly routineResults: readonly WorkflowRoutineActivity[];
}

const empty: RequestSnapshot = { requests: [], routines: [], routineResults: [] };

// The answer draft belongs to the Space and exact request, independent of the
// FlatList row and the screen mounting it. A new service starts a new lifetime.
class SpaceRequestState {
  private snapshot = empty;
  private readonly listeners = new Set<() => void>();

  readonly read = () => this.snapshot;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(patch: Partial<RequestSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  requests(requests: readonly PendingRequest[]) {
    const rows = reconcile(this.snapshot.requests, requests.map((request) => ({ request })));
    if (rows.length !== this.snapshot.requests.length || rows.some((row, index) => row !== this.snapshot.requests[index])) {
      this.publish({ requests: rows });
    }
  }

  routines(activity: readonly WorkflowRoutineActivity[]) {
    const sources = activity.flatMap(({ routineName, question }) => question ? [{
      request: {
        id: question.runId, kind: "approval" as const, title: question.title, detail: "",
        choices: question.choices.map((choice) => ({ id: choice, label: choice })),
      },
      routine: { name: routineName, question },
    }] : []);
    this.publish({
      routines: reconcile(this.snapshot.routines, sources),
      routineResults: activity.filter((run) => !run.question && run.result),
    });
  }

  current(captured: SpaceRequest) {
    const group = captured.routine ? this.snapshot.routines : this.snapshot.requests;
    return group.find((row) => row.key === captured.key && row.attempt === captured.attempt);
  }

  update(row: SpaceRequest, patch: Partial<SpaceRequest>) {
    const group = row.routine ? "routines" : "requests";
    this.publish({ [group]: this.snapshot[group].map((item) => item === row ? { ...row, ...patch } : item) });
  }
}

const serviceRequests = new WeakMap<BottoService, Map<string, SpaceRequestState>>();

function stateFor(service: BottoService, scope: string, spaceId: string) {
  let spaces = serviceRequests.get(service);
  if (!spaces) serviceRequests.set(service, spaces = new Map());
  const key = JSON.stringify([scope, spaceId]);
  let state = spaces.get(key);
  if (!state) spaces.set(key, state = new SpaceRequestState());
  return state;
}

interface Access {
  readonly selection?: string;
  readonly connection?: ConnectionState;
}

interface Confirmation {
  readonly access: Access;
  readonly row: SpaceRequest;
  readonly choice: RequestChoice;
}

interface Options {
  readonly service: BottoService;
  readonly scope: string;
  readonly spaceId: string;
  readonly active: boolean;
  readonly covered: boolean;
  readonly archived: boolean;
  readonly canOpenSpace?: () => boolean;
}

export function useSpaceRequests({ service, scope, spaceId, active, covered, archived, canOpenSpace }: Options) {
  const store = useMemo(() => stateFor(service, scope, spaceId), [service, scope, spaceId]);
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  const admission = useRef<SpaceRequestState>(undefined);
  const access = useRef<Access>({});
  const [opening, setOpening] = useState<{ store: SpaceRequestState; access: Access }>();
  const [routinesReady, setRoutinesReady] = useState<Access>();
  const [connectionNotice, setConnectionNotice] = useState<number>();
  const confirmationRef = useRef<Confirmation>(undefined);
  const [confirmation, setConfirmation] = useState<Confirmation>();

  const dismiss = useCallback((value = confirmationRef.current) => {
    if (!value || confirmationRef.current !== value) return;
    confirmationRef.current = undefined;
    setConfirmation(undefined);
  }, []);

  useLayoutEffect(() => {
    admission.current = active && !covered && !archived ? store : undefined;
    if (!admission.current) dismiss();
    return () => { admission.current = undefined; };
  }, [active, covered, archived, dismiss, store]);

  const observeConversation = useCallback((
    conversation: Conversation | undefined, connection?: ConnectionState, unavailable = false,
  ) => {
    const selection = conversation?.selection;
    if (selection !== access.current.selection || connection !== access.current.connection) {
      access.current = { selection, connection };
      setOpening({ store, access: access.current });
      setConnectionNotice(undefined);
      dismiss();
    }
    if (unavailable) {
      store.requests([]);
      store.routines([]);
    } else if (conversation) {
      store.requests(conversation.pendingRequests);
    }
    const staged = confirmationRef.current;
    if (staged && !store.current(staged.row)) dismiss(staged);
  }, [dismiss, store]);

  const renderedAccess = opening?.store === store ? opening.access : undefined;
  const observeRoutines = useCallback((activity: readonly WorkflowRoutineActivity[]) => {
    if (!access.current.selection) return;
    store.routines(activity);
    setRoutinesReady(access.current);
  }, [store]);

  // The first render can precede a live opening. An old handler must never
  // borrow a newer opening, even when the request's wording stays the same.
  const rendered = renderedAccess ?? access.current;
  const canAttempt = Boolean(rendered.selection) || rendered.connection === "connecting" || rendered.connection === "disconnected";
  function admitted() {
    return admission.current === store && access.current === rendered && canOpenSpace?.() !== false;
  }

  function current(row: SpaceRequest) {
    if (!canAttempt || !admitted()) return;
    const latest = store.current(row);
    if (latest && !latest.ambiguous && latest.request.kind !== "unsupported") return latest;
  }

  function editable(row: SpaceRequest) {
    const latest = current(row);
    return latest?.status === "ready" || latest?.status === "blocked" ? latest : undefined;
  }

  function edit(row: SpaceRequest, text: string) {
    const latest = editable(row);
    if (latest && offersTextAnswer(latest.request)) store.update(latest, { draft: text });
  }

  function editQuestion(
    row: SpaceRequest,
    questionId: string,
    update: (answer: QuestionAnswers[string] | undefined) => QuestionAnswers[string],
  ) {
    const latest = editable(row);
    const question = latest?.request.questions?.find((candidate) => candidate.id === questionId);
    if (!latest || !question) return;
    const answer = update(latest.answers[questionId]);
    if (typeof answer === "string" ? question.allowsTextAnswer : latest.status === "ready") {
      store.update(latest, { answers: { ...latest.answers, [questionId]: answer } });
    }
  }

  function attempt(row: SpaceRequest) {
    const latest = current(row);
    if (latest?.status !== "ready") return;
    if (!rendered.selection) {
      setConnectionNotice(row.key);
      AccessibilityInfo.announceForAccessibility(rendered.connection === "connecting" ? "Connecting…" : "Reconnect to answer.");
      return;
    }
    if (!latest.routine || routinesReady === rendered) return latest;
  }

  async function send(row: SpaceRequest, response: RequestResponse) {
    const latest = attempt(row);
    const selection = rendered.selection;
    if (!latest || !selection) return;
    const reserved = { ...latest, attempt: latest.attempt + 1 };
    store.update(latest, { attempt: reserved.attempt, status: "sending", notice: undefined });
    AccessibilityInfo.announceForAccessibility("Sending your answer…");
    try {
      if (latest.routine && response.kind === "choice") {
        await service.answerWorkflowRoutineQuestion(latest.routine.question, response.choiceId);
      } else {
        await service.respondToRequest({ spaceId, selection, requestId: latest.request.id, revision: latest.request, response });
      }
      const stillWaiting = store.current(reserved);
      if (stillWaiting) store.update(stillWaiting, { status: "answered", draft: "", answers: {} });
      const group = reserved.routine ? store.read().routines : store.read().requests;
      const replaced = group.some((row) => row.request.id === reserved.request.id && row.key !== reserved.key);
      if (!replaced && admitted()) AccessibilityInfo.announceForAccessibility("Answer sent.");
    } catch (error) {
      const stillWaiting = store.current(reserved);
      if (!stillWaiting) return;
      const code = BottoServiceError.is(error) ? error.code : undefined;
      const changed = code === "conflict" || code === "notFound";
      const notice = code === "uncertain" ? "Your answer may have arrived. Check this request in T3 Code before answering again."
        : changed ? "This request has changed. Read it again before answering."
        : BottoServiceError.is(error) ? error.message : "That answer didn’t go through. Try again.";
      store.update(stillWaiting, { status: changed || code === "uncertain" ? "blocked" : "ready", notice });
      if (admitted()) AccessibilityInfo.announceForAccessibility(notice);
    }
  }

  function choose(row: SpaceRequest, choice: RequestChoice) {
    if (!attempt(row) || confirmationRef.current) return;
    if (allowsFutureActions(choice)) {
      const value = { row, choice, access: rendered };
      confirmationRef.current = value;
      setConfirmation(value);
    } else {
      void send(row, { kind: "choice", choiceId: choice.id });
    }
  }

  function submit(row: SpaceRequest) {
    const latest = current(row);
    if (!latest || confirmationRef.current) return;
    const { request, answers } = latest;
    if (request.questions !== undefined) {
      if (resolveQuestionAnswers(request.questions, answers)) void send(row, { kind: "answers", answers });
    } else {
      const text = latest.draft.trim();
      if (text && offersTextAnswer(request)) void send(row, { kind: "text", text });
    }
  }

  function confirm(value: Confirmation) {
    if (confirmationRef.current !== value || value.access !== access.current) return;
    dismiss(value);
    void send(value.row, { kind: "choice", choiceId: value.choice.id });
  }

  return {
    requests: archived ? [] : snapshot.requests,
    routines: archived ? [] : snapshot.routines,
    routineResults: archived ? [] : snapshot.routineResults,
    enabled: active && !covered && !archived && canAttempt,
    connectionNotice,
    connecting: rendered.connection === "connecting",
    routineReady: !rendered.selection || routinesReady === rendered,
    confirmation,
    choose,
    edit,
    editQuestion,
    submit,
    confirm,
    dismiss,
    observeConversation,
    observeRoutines: archived ? undefined : observeRoutines,
  };
}

export type SpaceRequests = ReturnType<typeof useSpaceRequests>;
