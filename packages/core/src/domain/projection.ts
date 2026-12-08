/**
 * How T3's thread shells and thread projections become Botto's Spaces and
 * Conversation, ported from BottoCore's `T3ProjectionMapper` and
 * `T3ThreadProjection`. Pure: no I/O, no clock but the timestamps passed in.
 *
 * Wire values are read leniently, as BottoCore does, so a field an engine
 * leaves out reads as absent instead of failing the whole Space.
 */
import type {
  Attachment,
  BotStatus,
  Conversation,
  ConversationActivity,
  ConversationSignal,
  Message,
  ModelRef,
  PendingRequest,
  PendingRequestSummary,
  QueuedMessage,
  RequestChoice,
  RunFailure,
  RunFailureReason,
  Space,
  WorkPhase,
} from "../contract/model.ts";
import { asObject, type JsonObject, list, objects, text } from "../json.ts";

const toolTypes = new Set(["command_execution", "file_change", "file_search", "web_search"]);
const activeStatuses = new Set(["preparing", "starting", "running", "waiting"]);
/** Run endings that aren't failures, so an error inside one isn't why the turn stopped. */
const settledWithoutFailing = new Set(["completed", "cancelled", "interrupted"]);
/** T3's request kinds Botto answers as approvals; the push observer reads them too. */
export const approvalKinds: ReadonlySet<string> = new Set(["command", "file-read", "file-change", "permission", "mcp-elicitation"]);

// Pure ordering and naming rules live in the shelf, which the window also reads.
export { compareSpaces, untitledWireTitle } from "./shelf.ts";

/** App-owned subagents stay listed so their approval notifications can open their conversations. */
export function spaceShellVisibility(shell: JsonObject): "listed" | "subagent" | "hidden" {
  const lineage = asObject(shell["lineage"]);
  if (lineage?.["sideChat"] === true || lineage?.["workflowStep"] === true) return "hidden";
  if (lineage?.["relationshipToParent"] === "subagent") return shell["creationSource"] === "provider" ? "hidden" : "subagent";
  return "listed";
}

export function readModelRef(value: unknown): ModelRef | undefined {
  const model = asObject(value);
  const providerInstanceId = nonempty(model?.["instanceId"]) ?? nonempty(model?.["provider"]);
  const id = nonempty(model?.["model"]);
  return providerInstanceId && id ? { providerInstanceId, model: id } : undefined;
}

// Spaces

/** One shell as a Space. `previews` holds the latest message text Botto saw in Spaces whose shell carries none. */
export function space(shell: JsonObject, mainSpaceId: string | undefined, previews: ReadonlyMap<string, string>): Space | undefined {
  const id = nonempty(shell["id"]);
  if (!id || spaceShellVisibility(shell) === "hidden") return undefined;
  const latest = asObject(shell["latestVisibleMessage"]);
  const latestMessageAt =
    date(latest?.["updatedAt"]) ?? date(shell["latestRunCompletedAt"]) ?? date(shell["latestUserMessageAt"]);
  const updatedAt = date(shell["updatedAt"]) ?? latestMessageAt;
  const createdAt = date(shell["createdAt"]);
  const visitedAt = date(shell["lastVisitedAt"]) ?? Number.NEGATIVE_INFINITY;
  const preview = nonempty(latest?.["text"]) ?? previews.get(id) ?? "";
  const status = shellStatus(shell);
  const isUnread = latestMessageAt !== undefined && latestMessageAt > visitedAt;
  const model = readModelRef(shell["modelSelection"]);
  const pinOrder = nonempty(shell["pinOrderKey"]);
  return {
    id,
    title: nonempty(shell["title"]) ?? "Untitled",
    isMain: id === mainSpaceId,
    isPinned: shell["pinnedAt"] != null,
    ...(pinOrder !== undefined ? { pinOrder } : {}),
    isArchived: shell["archivedAt"] != null,
    isUnread,
    status,
    preview,
    ...(updatedAt !== undefined ? { updatedAt: new Date(updatedAt).toISOString() } : {}),
    ...(model ? { model } : {}),
    hasMessages: latestMessageAt !== undefined || preview !== "" || status !== "idle" || isUnread,
    ...(createdAt !== undefined ? { createdAt: new Date(createdAt).toISOString() } : {}),
    pendingRequests: requestSummaries(shell),
  };
}

const summaryTitles: Readonly<Record<string, string>> = {
  command: "Run a command",
  "file-read": "Read a file",
  "file-change": "Change files",
  permission: "Use a permission",
  "mcp-elicitation": "Answer a tool",
  user_input: "A question for you",
};

/**
 * The request a shell says its thread is waiting on. A shell names only the
 * request's kind; its wording and choices come with the thread's projection.
 */
export function requestSummaries(shell: JsonObject): PendingRequestSummary[] {
  const request = asObject(shell["pendingRuntimeRequest"]);
  const id = nonempty(request?.["id"]);
  if (!request || !id) return [];
  const kind = text(request["kind"]) ?? "";
  const createdAt = date(request["createdAt"]);
  return [
    {
      id,
      kind: approvalKinds.has(kind) ? "approval" : kind === "user_input" ? "question" : "unsupported",
      title: summaryTitles[kind] ?? "Request requires T3 Code",
      ...(createdAt !== undefined ? { createdAt: new Date(createdAt).toISOString() } : {}),
    },
  ];
}

export function shellStatus(shell: JsonObject): BotStatus {
  const state = text(shell["activityRunStatus"]) ?? text(shell["status"]) ?? "idle";
  if (shell["pendingRuntimeRequest"] != null || state === "waiting") return "waiting";
  return activeStatuses.has(state) || state === "queued" ? "working" : "idle";
}


/** The seed T3 turns into an untitled Space's title on its first message: the first words, on one line. */
export function titleSeed(value: string, limit = 50): string | undefined {
  const words = value.split(/\s+/u).filter(Boolean).join(" ");
  if (!words) return undefined;
  const characters = [...words];
  if (characters.length <= limit) return words;
  return `${characters.slice(0, limit - 1).join("").trimEnd()}…`;
}

// Messages and requests

export function chatMessage(item: JsonObject, messagesByID: ReadonlyMap<string, string> = new Map()): Message | undefined {
  const id = nonempty(item["id"]);
  if (!id) return undefined;
  const type = text(item["type"]);
  let role: Message["role"];
  let body: string;
  let toolName: string | undefined;
  let failure: RunFailure | undefined;
  switch (type) {
    case "user_message":
    case "assistant_message":
      role = type === "user_message" ? "user" : "assistant";
      body = resolvedText(item, messagesByID);
      break;
    case "proposed_plan":
      role = "assistant";
      body = text(item["markdown"]) ?? "";
      break;
    case "command_execution":
      role = "tool";
      body = [nonempty(item["input"]), nonempty(item["output"])].filter(Boolean).join("\n");
      toolName = nonempty(item["title"]) ?? "Command";
      break;
    case "file_change":
    case "file_search":
    case "web_search": {
      role = "tool";
      const patterns = Array.isArray(item["patterns"])
        ? (item["patterns"] as unknown[]).flatMap((pattern) => (typeof pattern === "string" ? [pattern] : [])).join(", ")
        : undefined;
      body = text(item["fileName"]) ?? text(item["pattern"]) ?? patterns ?? "";
      toolName = nonempty(item["title"]) ?? type.replaceAll("_", " ");
      break;
    }
    case "error": {
      // Why a turn stopped. The engine's words are diagnostics, so they stay the text and the class says why.
      const raw = asObject(item["failure"]) ?? {};
      role = "failure";
      body = text(raw["message"]) ?? "";
      const resetAt = date(raw["resetAt"]);
      failure = {
        reason: failureReason(raw["class"]),
        ...(resetAt !== undefined ? { resetAt: new Date(resetAt).toISOString() } : {}),
      };
      break;
    }
    default:
      return undefined;
  }
  const timestamp = date(item["startedAt"]) ?? date(item["updatedAt"]);
  return {
    id,
    role,
    text: body,
    ...(timestamp !== undefined ? { timestamp: new Date(timestamp).toISOString() } : {}),
    ...(toolName !== undefined ? { toolName } : {}),
    attachments: list(item["attachments"]).flatMap((value) => {
      const attachment = chatAttachment(value);
      return attachment ? [attachment] : [];
    }),
    ...(failure !== undefined ? { failure } : {}),
  };
}

/** T3's provider failure class as Botto's reason. A class a newer engine adds reads as unknown. */
export function failureReason(failureClass: unknown): RunFailureReason {
  switch (failureClass) {
    case "usage_limit":
      return "usageLimit";
    case "provider_error":
      return "provider";
    case "transport_error":
      return "connection";
    case "permission_error":
      return "permission";
    case "validation_error":
      return "request";
    default:
      return "unknown";
  }
}

/** The prefix that marks an attachment's path as a T3 upload rather than a workspace file. */
export const uploadedAttachmentPrefix = "t3-attachment:";

export function chatAttachment(value: unknown): Attachment | undefined {
  const object = asObject(value);
  const id = nonempty(object?.["id"]);
  const name = nonempty(object?.["name"]);
  const mimeType = nonempty(object?.["mimeType"]);
  if (!object || !id || !name || !mimeType) return undefined;
  const size = object["sizeBytes"];
  return {
    name,
    path: uploadedAttachmentPrefix + id,
    mimeType,
    ...(typeof size === "number" && Number.isInteger(size) ? { byteCount: size } : {}),
  };
}

function resolvedText(item: JsonObject, messagesByID: ReadonlyMap<string, string>): string {
  const messageId = nonempty(item["messageId"]);
  if (item["textOmitted"] === true && messageId && messagesByID.has(messageId)) return messagesByID.get(messageId) ?? "";
  return text(item["text"]) ?? "";
}

function messageTextLookup(messages: readonly JsonObject[]): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const message of messages) {
    const id = nonempty(message["id"]);
    const body = text(message["text"]);
    if (id && body !== undefined) lookup.set(id, body);
  }
  return lookup;
}

export function pendingRequest(request: JsonObject, item: JsonObject | undefined): PendingRequest | undefined {
  const id = nonempty(request["id"]);
  if (request["status"] !== "pending" || !id) return undefined;
  const capability = asObject(request["responseCapability"]);
  if (capability?.["type"] === "not_resumable") {
    return unsupported(id, "Request unavailable", text(capability["reason"]) ?? "");
  }
  const kind = text(request["kind"]) ?? "";
  if (approvalKinds.has(kind)) {
    const options = list(item?.["options"]).flatMap((value): RequestChoice[] => {
      const option = asObject(value);
      const decision = nonempty(option?.["decision"]);
      const label = nonempty(option?.["label"]);
      return decision && label ? [{ id: decision, label }] : [];
    });
    return {
      id,
      kind: "approval",
      title: nonempty(item?.["prompt"]) ?? nonempty(item?.["title"]) ?? "Approval requested",
      detail: text(item?.["reason"]) ?? "",
      choices:
        options.length > 0
          ? options
          : [
              { id: "accept", label: "Allow" },
              { id: "decline", label: "Decline" },
            ],
    };
  }
  const questions = objects(item?.["questions"]);
  const first = questions[0];
  if (kind === "user_input" && first) {
    if (questions.length === 1 && first["multiSelect"] !== true) {
      const options = objects(first["options"]);
      const choices = options.flatMap((option): RequestChoice[] => {
        const label = nonempty(option["label"]);
        return label ? [{ id: nonempty(option["value"]) ?? label, label }] : [];
      });
      const allowsTextAnswer = allowsCustomAnswer(first, options);
      if (!allowsTextAnswer && choices.length === 0) return unsupported(id, "Request requires T3 Code");
      return {
        id,
        kind: "question",
        title: nonempty(first["header"]) ?? "Question",
        detail: text(first["question"]) ?? "",
        choices,
        allowsTextAnswer,
      };
    }
    const prompts = questions.map((question, index) => {
      const labels = list(question["options"]).flatMap((value) => {
        const label = text(asObject(value)?.["label"]);
        return label === undefined ? [] : [label];
      });
      return `${index + 1}. ${text(question["question"]) ?? ""}${labels.length > 0 ? ` (${labels.join(", ")})` : ""}`;
    });
    return {
      id,
      kind: "question",
      title: nonempty(first["header"]) ?? "Questions",
      detail: [...prompts, "Enter one answer per line. Separate multiple choices with commas."].join("\n"),
      choices: [],
    };
  }
  return unsupported(id, "Request requires T3 Code");
}

function unsupported(id: string, title: string, detail = ""): PendingRequest {
  return { id, kind: "unsupported", title, detail, choices: [] };
}

function allowsCustomAnswer(question: JsonObject, options: readonly JsonObject[]): boolean {
  const custom = question["allowCustomAnswer"];
  // Pinned T3 can omit this flag even when it supplies choices. In that case Botto
  // accepts only the offered choices, as it did before this capability reached the UI.
  return custom === true || (custom !== false && options.length === 0);
}

/** T3's answers for a question request, from the person's choice or typed lines. Undefined when they don't fit. */
export function requestAnswers(
  response: { readonly kind: "choice"; readonly choiceId: string } | { readonly kind: "text"; readonly text: string },
  questions: readonly JsonObject[],
): Record<string, string | string[]> | undefined {
  let lines: string[];
  if (response.kind === "choice") {
    if (questions.length !== 1) return undefined;
    lines = [response.choiceId];
  } else {
    lines = questions.length === 1 ? [response.text] : response.text.split(/\r\n|\r|\n/u);
  }
  if (questions.length === 0 || lines.length !== questions.length) return undefined;
  const result: Record<string, string | string[]> = {};
  for (const [index, question] of questions.entries()) {
    const id = nonempty(question["id"]);
    if (!id) return undefined;
    const options = objects(question["options"]);
    const multi = question["multiSelect"] === true;
    const values = multi ? (lines[index] ?? "").split(",") : [lines[index] ?? ""];
    const answers: string[] = [];
    for (const raw of values) {
      const value = raw.trim();
      if (!value && question["required"] === false) continue;
      if (!value) return undefined;
      const choice = options.find((option) => option["value"] === value || option["label"] === value);
      if (choice) answers.push(nonempty(choice["value"]) ?? value);
      else if (allowsCustomAnswer(question, options)) answers.push(value);
      else return undefined;
    }
    if (multi) result[id] = answers;
    else if (answers[0] !== undefined) result[id] = answers[0];
  }
  return result;
}

// Thread projection

interface TimelineRow {
  readonly item: JsonObject;
  readonly isLocal: boolean;
}

/**
 * A live turn outcome. It stays until the next turn starts or a request appears, as the fake service
 * keeps it, so a window can hold the avatar's reaction. A projection opened later never replays one.
 */
type Reaction = NonNullable<ConversationActivity["reaction"]>;

/**
 * One open Space's projection, kept current by the thread stream's events.
 * `conversation()` is what the window shows.
 */
export class ThreadProjection {
  private thread: JsonObject;
  private runs: JsonObject[];
  private messages: JsonObject[];
  private runtimeRequests: JsonObject[];
  private turnItems: JsonObject[];
  private timeline: TimelineRow[];
  private readonly oldestSnapshotLocalOrdinal: number | undefined;
  private readonly hasMoreHistory: boolean;
  sequence: number;
  activity: ConversationActivity = {};
  private signal: ConversationSignal | undefined;

  constructor(snapshot: JsonObject, sequence: number, hasMoreHistory: boolean) {
    this.thread = asObject(snapshot["thread"]) ?? {};
    this.runs = objects(snapshot["runs"]);
    this.messages = objects(snapshot["messages"]);
    this.runtimeRequests = objects(snapshot["runtimeRequests"]);
    this.turnItems = objects(snapshot["turnItems"]);
    const rows = snapshot["visibleTurnItems"];
    this.timeline = Array.isArray(rows)
      ? objects(rows)
          .sort((lhs, rhs) => integer(lhs["position"]) - integer(rhs["position"]))
          .map((row) => ({ item: asObject(row["item"]) ?? {}, isLocal: (text(row["visibility"]) ?? "local") === "local" }))
      : this.turnItems.map((item) => ({ item, isLocal: true }));
    this.oldestSnapshotLocalOrdinal = this.timeline.find((row) => row.isLocal && ordinal(row.item) !== undefined)?.item[
      "ordinal"
    ] as number | undefined;
    this.sequence = sequence;
    this.hasMoreHistory = hasMoreHistory;
    this.refreshActivity();
  }

  get threadID(): string | undefined {
    return nonempty(this.thread["id"]);
  }

  get projectID(): string | undefined {
    return nonempty(this.thread["projectId"]);
  }

  get worktreePath(): string | undefined {
    return nonempty(this.thread["worktreePath"]);
  }

  private get activeRun(): JsonObject | undefined {
    let best: JsonObject | undefined;
    for (const run of this.runs) {
      if (!activeStatuses.has(text(run["status"]) ?? "")) continue;
      if (!best || integer(run["ordinal"]) > integer(best["ordinal"])) best = run;
    }
    return best;
  }

  get activeRunID(): string | undefined {
    return nonempty(this.activeRun?.["id"]);
  }

  get hasUserMessages(): boolean {
    return (
      this.messages.some((message) => message["role"] === "user") ||
      this.turnItems.some((item) => item["type"] === "user_message") ||
      this.timeline.some((row) => row.item["type"] === "user_message")
    );
  }

  get pendingRequests(): PendingRequest[] {
    const runtime = this.runtimeRequests.flatMap((request) => {
      const pending = pendingRequest(request, this.requestItem(text(request["id"])));
      return pending ? [pending] : [];
    });
    const cards = this.turnItems.flatMap((item): PendingRequest[] => {
      const id = nonempty(item["id"]);
      if (!id) return [];
      if (item["type"] === "secret_request" && item["secretStatus"] === "pending") {
        return [unsupported(id, "Secret request requires T3 Code")];
      }
      if (item["type"] === "link_request" && item["linkStatus"] === "pending") {
        return [unsupported(id, "Environment link requires T3 Code")];
      }
      return [];
    });
    return [...runtime, ...cards];
  }

  /** The turn item a runtime request belongs to, which holds its options and questions. */
  requestItem(id: string | undefined): JsonObject | undefined {
    if (!id) return undefined;
    return (
      this.turnItems.findLast((item) => item["requestId"] === id) ??
      this.timeline.findLast((row) => row.item["requestId"] === id)?.item
    );
  }

  /** The host time of the newest change this projection shows, for marking the Space read. */
  visitMark(): string | undefined {
    const shown = this.shownItems();
    const undelivered = this.undeliveredRuns();
    const working = this.activeRunID !== undefined;
    const completions = this.runs.flatMap((run) => {
      const id = text(run["id"]);
      // While a run works, a hidden queued cancellation doesn't supersede it.
      if (working && id !== undefined && undelivered.has(id)) return [];
      return [run["completedAt"]];
    });
    let best: { time: number; text: string } | undefined;
    for (const value of [...shown.map((item) => item["updatedAt"]), ...completions, this.thread["createdAt"]]) {
      const raw = text(value);
      const parsed = date(value);
      if (raw === undefined || parsed === undefined) continue;
      if (!best || parsed > best.time) best = { time: parsed, text: raw };
    }
    return best?.text;
  }

  /** The conversation without its `selection`, which belongs to the opening that shows it. */
  conversation(): Omit<Conversation, "selection"> {
    const messagesByID = messageTextLookup(this.messages);
    const activeTurnId = this.activeRunID;
    const queuedMessages = this.queuedRuns().flatMap((run): QueuedMessage[] => {
      const id = nonempty(run["id"]);
      const messageId = nonempty(run["userMessageId"]);
      if (!id || !messageId) return [];
      const body =
        text(this.messages.find((message) => message["id"] === messageId)?.["text"]) ??
        text(this.turnItems.find((item) => item["messageId"] === messageId)?.["text"]) ??
        "";
      return [{ id, text: body, canEdit: true, isSteering: run["steerWhenReadyRunId"] != null }];
    });
    return {
      spaceId: this.threadID ?? "",
      messages: this.failuresShown(this.shownItems()).flatMap((item) => {
        const message = chatMessage(item, messagesByID);
        if (!message?.failure) return message ? [message] : [];
        const instance = nonempty(this.runs.find((run) => run["id"] === item["runId"])?.["providerInstanceId"]);
        return [instance ? { ...message, failure: { ...message.failure, providerInstanceId: instance } } : message];
      }),
      hasEarlierMessages: this.hasMoreHistory,
      pendingRequests: this.pendingRequests,
      queuedMessages,
      isWorking: activeTurnId !== undefined,
      ...(activeTurnId === undefined ? {} : { activeTurnId }),
      ...(this.signal && { signal: this.signal }),
      ...(Object.keys(this.activity).length > 0 ? { activity: this.activity } : {}),
    };
  }

  /**
   * Applies one stream event. Returns whether the projection moved to it.
   * `live` is false while replaying history, so a replayed completion gets no reaction.
   */
  apply(event: JsonObject, sequence: number, live: boolean): boolean {
    if (sequence <= this.sequence || event["threadId"] !== this.threadID) return false;
    this.sequence = sequence;
    const payload = asObject(event["payload"]) ?? {};
    const eventTime = date(event["occurredAt"]);
    const previousActive = this.activeRunID;
    const id = live ? nonempty(event["id"]) : undefined;
    let signal: ConversationSignal | undefined;
    let reaction: Reaction | undefined;
    switch (text(event["type"])) {
      case "run.created":
      case "run.updated": {
        const previous = text(this.runs.find((run) => run["id"] === payload["id"])?.["status"]);
        upsert(payload, this.runs);
        const runID = text(payload["id"]);
        if (previous === "queued" && payload["status"] !== "queued" && runID) {
          // A snapshot can keep a held prompt in turnItems but leave it out of the timeline.
          for (const item of this.turnItems) {
            if (item["runId"] === runID && isHeldInput(item)) this.updateTimeline(item, true);
          }
        }
        if (live && previous !== undefined && activeStatuses.has(previous)) {
          if (payload["status"] === "completed") reaction = "succeeded";
          else if (payload["status"] === "failed") reaction = "failed";
          if (id && runID) {
            if (reaction) signal = { id, kind: reaction };
            else if (payload["status"] === "cancelled" || payload["status"] === "interrupted") {
              signal = { id, kind: "stopped", turnId: runID };
            }
          }
        }
        break;
      }
      case "runtime-request.updated": {
        const wasPending = this.runtimeRequests.find((request) => request["id"] === payload["id"])?.["status"] === "pending";
        upsert(payload, this.runtimeRequests);
        if (id && !wasPending && payload["status"] === "pending" && this.pendingRequests.some((request) => request.id === payload["id"])) {
          signal = { id, kind: "request" };
        }
        break;
      }
      case "message.updated":
        upsert(payload, this.messages);
        break;
      case "turn-item.updated": {
        if (id && payload["type"] === "assistant_message") {
          const previous = this.turnItems.find((item) => item["id"] === payload["id"]);
          const messagesByID = messageTextLookup(this.messages);
          const nextText = resolvedText(payload, messagesByID);
          if (nextText && (!previous || nextText !== resolvedText(previous, messagesByID))) {
            signal = { id, kind: "replyText" };
          }
        }
        upsert(payload, this.turnItems);
        if (nonempty(payload["id"]) && chatMessage(payload)) this.updateTimeline(payload);
        break;
      }
      default: {
        const type = text(event["type"]) ?? "";
        if (type.startsWith("thread.") && payload["id"] === this.threadID) {
          this.thread = payload;
          break;
        }
        return true;
      }
    }
    const active = this.activeRunID;
    if (id && active && active !== previousActive && !signal) signal = { id, kind: "turnStarted" };
    if (signal) this.signal = signal;
    this.refreshActivity(eventTime, reaction, previousActive === active);
    return true;
  }

  private shownItems(): JsonObject[] {
    const removed = new Set(
      this.runs.flatMap((run) => (run["status"] === "rolled_back" && typeof run["id"] === "string" ? [run["id"]] : [])),
    );
    const undelivered = this.undeliveredRuns();
    return this.timeline
      .filter((row) => {
        const run = text(row.item["runId"]);
        if (!row.isLocal || run === undefined) return true;
        return !removed.has(run) && !(isHeldInput(row.item) && undelivered.has(run));
      })
      .map((row) => row.item);
  }

  /**
   * The errors that ended a turn: one per run, its last. An error the provider is retrying through
   * stays out unless its run then failed, and one in a run that finished or was stopped never shows.
   */
  private failuresShown(items: readonly JsonObject[]): JsonObject[] {
    const status = (run: string | undefined) => text(this.runs.find((candidate) => candidate["id"] === run)?.["status"]);
    const lastOfRun = new Map<string, JsonObject>();
    for (const item of items) {
      const run = text(item["runId"]);
      if (item["type"] === "error" && run !== undefined) lastOfRun.set(run, item);
    }
    return items.filter((item) => {
      if (item["type"] !== "error") return true;
      const run = text(item["runId"]);
      if (run !== undefined && lastOfRun.get(run) !== item) return false;
      const ended = status(run);
      if (ended === "failed") return true;
      return item["retry"] == null && !settledWithoutFailing.has(ended ?? "");
    });
  }

  private undeliveredRuns(): Set<string> {
    return new Set(
      this.runs.flatMap((run) =>
        (run["status"] === "queued" || (run["status"] === "cancelled" && run["startedAt"] == null)) &&
        typeof run["id"] === "string"
          ? [run["id"]]
          : [],
      ),
    );
  }

  private queuedRuns(): JsonObject[] {
    return this.runs
      .filter((run) => run["status"] === "queued")
      .sort((lhs, rhs) => {
        const first = integer(lhs["queuePosition"], Number.MAX_SAFE_INTEGER);
        const second = integer(rhs["queuePosition"], Number.MAX_SAFE_INTEGER);
        return first !== second ? first - second : integer(lhs["ordinal"]) - integer(rhs["ordinal"]);
      });
  }

  private updateTimeline(item: JsonObject, wasLoaded = false): void {
    const row: TimelineRow = { item, isLocal: true };
    const rowOrdinal = ordinal(item);
    const existing = this.timeline.findLastIndex((candidate) => candidate.item["id"] === item["id"]);
    if (existing >= 0) {
      const current = this.timeline[existing];
      if (current?.isLocal && ordinal(current.item) === rowOrdinal) {
        this.timeline[existing] = row;
        return;
      }
      this.timeline.splice(existing, 1);
    } else if (
      this.hasMoreHistory &&
      !wasLoaded &&
      rowOrdinal !== undefined &&
      this.oldestSnapshotLocalOrdinal !== undefined &&
      rowOrdinal < this.oldestSnapshotLocalOrdinal
    ) {
      // Older rows join the bounded window only while their run is still active.
      const status = text(this.runs.find((run) => run["id"] === item["runId"])?.["status"]) ?? "";
      if (status !== "queued" && !activeStatuses.has(status)) return;
    }
    const index =
      rowOrdinal === undefined
        ? -1
        : this.timeline.findIndex((candidate) => candidate.isLocal && (ordinal(candidate.item) ?? rowOrdinal) > rowOrdinal);
    if (index < 0) this.timeline.push(row);
    else this.timeline.splice(index, 0, row);
  }

  private refreshActivity(eventTime?: number, reaction?: Reaction, sameRun = true): void {
    const run = this.activeRun;
    const runID = text(run?.["id"]);
    const startedAt = run ? (date(run["workStartedAt"]) ?? date(run["startedAt"]) ?? date(run["requestedAt"])) : undefined;
    let phase: WorkPhase | undefined = runID === undefined ? undefined : "working";
    let phaseAt = eventTime ?? startedAt;
    if (runID !== undefined) {
      let newest: { phase: WorkPhase; time: number } | undefined;
      for (const item of [...this.turnItems].reverse()) {
        if (item["runId"] !== runID) continue;
        const kind = text(item["type"]);
        const at = date(item["updatedAt"]) ?? phaseAt ?? Number.NEGATIVE_INFINITY;
        let candidate: WorkPhase | undefined;
        if (item["streaming"] === true && kind === "reasoning") candidate = "thinking";
        else if (item["streaming"] === true && kind === "assistant_message") candidate = "replying";
        else if (kind !== undefined && toolTypes.has(kind) && item["status"] === "running") candidate = "tools";
        if (candidate && (!newest || at > newest.time)) newest = { phase: candidate, time: at };
      }
      if (newest) {
        phase = newest.phase;
        phaseAt = newest.time === Number.NEGATIVE_INFINITY ? undefined : newest.time;
      }
    }
    // The same phase of the same run keeps its start time.
    if (sameRun && phase !== undefined && phase === this.activity.phase && this.activity.phaseStartedAt !== undefined) {
      phaseAt = Date.parse(this.activity.phaseStartedAt);
    }
    // A new reaction always goes out once; an earlier one is held only while nothing runs or waits.
    const held = reaction ?? (phase === undefined && this.pendingRequests.length === 0 ? this.activity.reaction : undefined);
    this.activity = {
      ...(phase !== undefined ? { phase } : {}),
      ...(startedAt !== undefined ? { workStartedAt: new Date(startedAt).toISOString() } : {}),
      ...(phase !== undefined && phaseAt !== undefined ? { phaseStartedAt: new Date(phaseAt).toISOString() } : {}),
      ...(held !== undefined ? { reaction: held } : {}),
    };
  }
}

function isHeldInput(item: JsonObject): boolean {
  return item["type"] === "user_message" && item["inputIntent"] === "queued_turn";
}

function upsert(value: JsonObject, items: JsonObject[]): void {
  const id = nonempty(value["id"]);
  if (!id) return;
  const index = items.findLastIndex((item) => item["id"] === id);
  if (index >= 0) items[index] = value;
  else items.push(value);
}

// Values

/** A timestamp in milliseconds, from T3's ISO 8601 strings. */
export function date(value: unknown): number | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function nonempty(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function integer(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isInteger(value) ? value : fallback;
}

function ordinal(item: JsonObject): number | undefined {
  const value = item["ordinal"];
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
}
