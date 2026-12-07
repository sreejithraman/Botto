import type {
  Attachment,
  Bot,
  BotBrain,
  BotLook,
  Connection,
  Conversation,
  DownloadedFile,
  Engine,
  EngineRoutes,
  ModelOption,
  NotificationBridgeStatus,
  NotificationRoute,
  OutputFile,
  PendingRequest,
  PhonePairing,
  ProviderStatus,
  QueuedMessage,
  RequestResponse,
  Routine,
  RoutineSchedule,
  ServiceSnapshot,
  Space,
  SpaceIcon,
  WorkflowRoutine,
  WorkflowRoutineActivity,
  WorkflowRoutineProposal,
  WorkflowRoutineQuestion,
} from "./model.ts";
import type { RequestSignal } from "../platform.ts";
import type { AttachmentUploadOptions } from "./attachmentUpload.ts";

export interface AttachmentDownloadOptions {
  readonly spaceId?: string;
  /** Opening and canonical message captured by the file card or preview. */
  readonly origin?: { readonly selection: string; readonly messageId: string; readonly text: string };
  /** In-process cancellation for signing and reading the file. */
  readonly signal?: RequestSignal;
}

export function requireAttachmentOrigin(
  conversation: Conversation | null | undefined, origin: NonNullable<AttachmentDownloadOptions["origin"]>,
): void {
  const matches = conversation?.messages.filter((message) => message.id === origin?.messageId);
  if (!origin || conversation?.selection !== origin.selection || matches?.length !== 1 || matches[0]?.text !== origin.text) {
    throw new BottoServiceError({ code: "invalid", message: "That file’s originating message has changed. Open it again." });
  }
}

export type UpdateChannel = "stable" | "beta";

/** The running build, and whether it can update itself. */
export interface UpdateStatus {
  /** This build's version, such as `0.3.0` or `0.3.0-beta.2`. */
  readonly version: string;
  /** False for a build that can't update itself, such as one run from source. */
  readonly canCheck: boolean;
}

/** What a check for updates found. A newer build installs when Botto quits. */
export type UpdateCheck =
  | { readonly state: "upToDate" }
  /** A newer build was found and is downloading. */
  | { readonly state: "downloading"; readonly version: string }
  /** A newer build has downloaded. */
  | { readonly state: "ready"; readonly version: string };

/**
 * Everything Botto Desktop's UI asks of a bot host. It mirrors the operations
 * `Mac/MacBottoStore.swift` performs for BottoMac, so the desktop app reaches
 * parity without screens talking to T3 directly.
 *
 * The main process owns the one implementation (the in-memory fake now, the
 * T3 client later). Renderers reach it through the preload bridge. A change to
 * this interface goes through the program coordinator.
 *
 * Failures reject with a `BottoServiceError`. A rejection with code
 * `uncertain` means the host may have applied the change; callers must not
 * replay it automatically (ADR 0005).
 */
/**
 * A pin key the service wrote for a Space, so a screen can tell its own change
 * once the Spaces show it. No key: the Space was pinned without one.
 */
export interface PinWrite {
  readonly id: string;
  readonly orderKey: string | undefined;
}

export interface BottoService {
  getUpdateChannel(): Promise<UpdateChannel>;
  setUpdateChannel(channel: UpdateChannel): Promise<void>;
  updateStatus(): Promise<UpdateStatus>;
  /**
   * Looks for a newer build on the chosen channel now, even with automatic
   * checks off, and downloads one it finds. It only reads the release feed.
   * Rejects with `unavailable` when `updateStatus` says it can't check.
   */
  checkForUpdates(): Promise<UpdateCheck>;

  // Engine

  /**
   * Starts the local engine. The `engine` event reports when it is running or why it failed.
   * With `stopLeftover`, it first stops an engine an earlier Botto run left on the port
   * (`Engine.portHolder` kind `leftoverEngine`), checked again just before, and nothing else.
   */
  startEngine(options?: { readonly stopLeftover?: boolean }): Promise<void>;
  /** Stops the engine and every process it started. An engine launched outside Botto keeps running. */
  stopEngine(): Promise<void>;
  restartEngine(): Promise<void>;
  /** Saves the t3 executable override; empty finds it automatically. It applies from the next start. */
  setEngineExecutable(path: string): Promise<void>;
  /** Looks again for the LAN and Tailscale routes. */
  refreshEngineRoutes(): Promise<EngineRoutes>;
  /** The server log: which engine runs, then its recent output, with pairing credentials left out. */
  engineLog(): Promise<readonly string[]>;

  // Phone notifications

  notificationBridgeStatus(): Promise<NotificationBridgeStatus>;
  /** Generates a short-lived, device-specific code for the given network route. */
  createNotificationPairingCode(route: NotificationRoute): Promise<string>;

  // Phone pairing

  /**
   * Looks for routes again and mints a fresh one-time pairing link carrying
   * every route a phone can use. Without any route nothing is minted. When a
   * phone uses the link, a `phonePaired` event names it. Rejects with
   * `unavailable` while the engine isn't running.
   */
  pairPhone(): Promise<PhonePairing>;
  /**
   * Saves the HTTPS tunnel origin phones may also reach this computer by, such
   * as `https://botto.example.com`; empty removes it. Links minted afterwards
   * carry it. Rejects with `invalid` for anything but an HTTPS origin.
   */
  setPairingTunnel(origin: string): Promise<void>;
  /** The saved HTTPS tunnel origin; empty when there is none. Reads only, and mints nothing. */
  pairingTunnel(): Promise<string>;
  /**
   * Whether a phone is paired: T3 lists a live client session under the phone
   * label. Reads only. Rejects with `disconnected` while the window isn't
   * connected. A `phonePaired` event means it has become true.
   */
  hasPairedPhone(): Promise<boolean>;

  // Connection

  /** Current state for a window that has just loaded. Live changes follow as events. */
  snapshot(): Promise<ServiceSnapshot>;
  /** Connects to the local engine. `pairAgain` drops the saved pairing first. */
  connect(options?: { readonly pairAgain?: boolean }): Promise<void>;
  disconnect(): Promise<void>;

  // Spaces

  /** Selects a Space and opens its conversation; null shows the new-Space page. */
  selectSpace(spaceId: string | null): Promise<Conversation | null>;
  /** Creates a Space. Without a title, T3 names it from the first message. */
  createSpace(options?: { readonly title?: string }): Promise<Space>;
  renameSpace(spaceId: string, title: string): Promise<void>;
  setSpaceIcon(spaceId: string, icon: SpaceIcon | null): Promise<void>;
  /** Draws and saves an icon. Pass a palette colour staged on the first-letter tile. */
  redrawSpaceIcon(spaceId: string, description?: string, stagedColor?: SpaceIcon["color"]): Promise<void>;
  /**
   * Pins or unpins a Space. A pin goes after every pinned Space, or just before
   * the pinned Space `before` (as a drop between two pins asks), in one pin.
   * Returns the pin keys written, the pinned Space's last: none for an unpin, or
   * for a Space already as asked.
   */
  setSpacePinned(spaceId: string, pinned: boolean, options?: { readonly before?: string }): Promise<readonly PinWrite[]>;
  /**
   * Moves a pinned Space to just before another pinned Space, or to the end
   * without `before`. Returns the pin keys written: none when the order already
   * held, and the whole section's when its pins had no keys.
   */
  movePinnedSpace(spaceId: string, options: { readonly before?: string }): Promise<readonly PinWrite[]>;
  setSpaceArchived(spaceId: string, archived: boolean): Promise<void>;
  markSpaceRead(spaceId: string): Promise<void>;
  /** Sets the Space's own model. */
  setSpaceModel(spaceId: string, model: ModelOption): Promise<void>;

  // Conversation

  /** Marks a shown conversation read through its watermark, if its opening is still current. */
  markSpaceReadThrough(input: { readonly spaceId: string; readonly selection: string; readonly through: string }): Promise<void>;
  /** Sends a message with already uploaded attachments. */
  send(input: {
    readonly spaceId: string;
    /** The conversation's `selection` the message was written in. */
    readonly selection: string;
    readonly text: string;
    readonly attachments: readonly Attachment[];
    /** The model for this turn; the Space's or bot's model otherwise. */
    readonly model?: ModelOption;
  }): Promise<void>;
  /** Stops the running turn, if the Space is still open as `selection`. */
  stop(spaceId: string, selection: string): Promise<void>;
  /** Steers the turn shown when the person pressed the action. Resolves on the engine receipt. */
  steer(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly turnId: string;
    readonly text: string;
  }): Promise<void>;
  /** Interrupts the named turn, without interrupting a newer turn. */
  stopTurn(input: { readonly spaceId: string; readonly selection: string; readonly turnId: string }): Promise<void>;
  /** Replaces the queued revision the person opened for editing. */
  replaceQueuedMessage(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly message: QueuedMessage;
    readonly text: string;
  }): Promise<void>;
  /** Uploads a file for a later send, optionally fenced to the opening that chose it. */
  uploadAttachment(input: {
    readonly spaceId: string;
    readonly name: string;
    readonly mimeType: string;
    readonly data: Uint8Array;
  }, options?: AttachmentUploadOptions): Promise<Attachment>;
  /**
   * Downloads a message's file. With `spaceId`, it rejects with `invalid` unless
   * that Space is the open one. Pass the file and origin from the same parsed
   * message. An origin requires its opening, unique message ID and exact text
   * to remain current when signing, fetching and returning the file.
   */
  downloadAttachment(attachment: Attachment, options?: AttachmentDownloadOptions): Promise<DownloadedFile>;
  /** Answers a request. One whose ID shows more than once is refused with `invalid` (ADR 0015). */
  respondToRequest(input: {
    readonly spaceId: string;
    /** The conversation's `selection` the request was answered in. */
    readonly selection: string;
    readonly requestId: string;
    readonly response: RequestResponse;
    /**
     * The request as the person read it. When given, an answer to a request
     * that has changed since is refused with `conflict` and nothing is sent,
     * as BottoCore's `respond` does. The window always passes it.
     */
    readonly revision?: PendingRequest;
  }): Promise<void>;

  // Bot setup, name and look

  /**
   * Names the bot and saves its look in one `bot.json` edit, then gives the
   * Main Space the same name. First run proposes the look unsaved (a roll, or
   * the person's pick) and this is what saves it. A setup another device
   * already saved wins, and trying again is safe.
   */
  setUpBot(input: { readonly name: string; readonly look: BotLook }): Promise<Bot>;
  renameBot(name: string): Promise<Bot>;
  /**
   * Saves a whole look (a pick with origin `chosen`, or Surprise me with
   * `random`), with the v1 `avatar` mirror older clients draw. Rejects with
   * `invalid` for a definition, colour, texture or origin it can't save, and
   * with `conflict` when another device changed the look since this one read it.
   */
  setLook(look: BotLook): Promise<Bot>;

  // Bot brain: personality (soul), memory and skills

  loadBrain(): Promise<BotBrain>;
  /**
   * Saves the personality. With `expected`, the save succeeds only while the
   * host still holds that text, and otherwise rejects with code `conflict`.
   */
  saveSoul(markdown: string, options?: { readonly expected?: string }): Promise<void>;
  /** Saves memory, with the same expected-text rule as `saveSoul`. */
  saveMemory(markdown: string, options?: { readonly expected?: string }): Promise<void>;
  readSkill(relativePath: string): Promise<string>;

  // Outputs

  listOutputs(): Promise<readonly OutputFile[]>;
  downloadOutput(relativePath: string): Promise<DownloadedFile>;

  // Routines

  listRoutines(): Promise<readonly Routine[]>;
  createRoutine(input: {
    readonly name: string;
    readonly prompt: string;
    readonly schedule: RoutineSchedule;
    /** Omit to create a Space named after the routine. */
    readonly spaceId?: string;
  }): Promise<Routine>;
  setRoutineEnabled(routineId: string, enabled: boolean): Promise<void>;
  deleteRoutine(routineId: string): Promise<void>;

  // Workflow routines

  /** Empty when the host cannot run workflow routines. */
  listWorkflowRoutines(): Promise<readonly WorkflowRoutine[]>;
  proposeWorkflowRoutine(input: {
    readonly name: string;
    readonly prompt: string;
    readonly schedule: RoutineSchedule;
    readonly spaceId: string;
  }): Promise<WorkflowRoutineProposal>;
  turnOnWorkflowRoutine(proposal: WorkflowRoutineProposal): Promise<WorkflowRoutine>;
  setWorkflowRoutineEnabled(routine: WorkflowRoutine, enabled: boolean): Promise<WorkflowRoutine>;
  deleteWorkflowRoutine(routine: WorkflowRoutine): Promise<void>;
  /** Recent runs in a Space. Changes for the selected Space follow as events. */
  listWorkflowRoutineActivity(spaceId: string): Promise<readonly WorkflowRoutineActivity[]>;
  answerWorkflowRoutineQuestion(question: WorkflowRoutineQuestion, choice: string): Promise<void>;

  // Providers and models

  /** Asks the engine to look for model providers on this Mac. */
  checkProviders(): Promise<readonly ProviderStatus[]>;
  listModels(): Promise<readonly ModelOption[]>;
  /** Sets the bot's default model; null returns to automatic. */
  setDefaultModel(model: ModelOption | null): Promise<Bot>;

  /** Live changes. Returns a function that stops delivery. */
  subscribe(listener: (event: BottoEvent) => void): () => void;
}

/** One live change. Each carries the whole new value, never a patch. */
export type BottoEvent =
  | { readonly type: "engine"; readonly engine: Engine }
  /** The whole server log, as `engineLog` returns it. */
  | { readonly type: "engineLog"; readonly lines: readonly string[] }
  /** A phone paired with the link `pairPhone` minted as `linkId`. It carries no state to keep. */
  | { readonly type: "phonePaired"; readonly linkId: string }
  | { readonly type: "connection"; readonly connection: Connection }
  | { readonly type: "bot"; readonly bot: Bot | null }
  | { readonly type: "spaces"; readonly spaces: readonly Space[] }
  | { readonly type: "spaceIconChanged"; readonly spaceId: string; readonly icon: SpaceIcon | null }
  | { readonly type: "selection"; readonly spaceId: string | null }
  /** The selected Space's conversation changed. */
  | { readonly type: "conversation"; readonly conversation: Conversation }
  /** The selected Space's workflow routine runs changed. */
  | {
      readonly type: "workflowRoutineActivity";
      readonly spaceId: string;
      readonly activity: readonly WorkflowRoutineActivity[];
    };

export type BottoEventType = BottoEvent["type"];

export type BottoServiceErrorCode =
  /** Not connected, or the connection ended during the call. */
  | "disconnected"
  /** The host may have applied the change. Do not replay it (ADR 0005). */
  | "uncertain"
  /** An expected-text save found different text on the host, or a request changed since it was read. */
  | "conflict"
  /** The Space, file, routine or request no longer exists. */
  | "notFound"
  /** The input breaks a rule, such as an attachment over its limit. */
  | "invalid"
  /** The host cannot do this, such as workflow routines on an older engine. */
  | "unavailable"
  /** Anything else. `message` says what happened in plain words. */
  | "failed";

export interface BottoServiceErrorInfo {
  readonly code: BottoServiceErrorCode;
  readonly message: string;
  /** For `conflict`: the text the host holds now. */
  readonly currentText?: string;
}

export class BottoServiceError extends Error implements BottoServiceErrorInfo {
  readonly code: BottoServiceErrorCode;
  readonly currentText?: string;

  constructor(info: BottoServiceErrorInfo) {
    super(info.message);
    this.name = "BottoServiceError";
    this.code = info.code;
    if (info.currentText !== undefined) this.currentText = info.currentText;
  }

  static is(value: unknown, code?: BottoServiceErrorCode): value is BottoServiceError {
    return value instanceof BottoServiceError && (code === undefined || value.code === code);
  }

  toInfo(): BottoServiceErrorInfo {
    return this.currentText === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, currentText: this.currentText };
  }
}

export function validateUpdateChannel(channel: unknown): asserts channel is UpdateChannel {
  if (channel !== "stable" && channel !== "beta") {
    throw new BottoServiceError({ code: "invalid", message: "Choose stable or beta updates." });
  }
}

/** The request-response operations, everything but `subscribe`. */
export type BottoServiceMethod = Exclude<keyof BottoService, "subscribe">;

/**
 * Every request-response operation, in contract order. `satisfies` makes
 * typecheck fail when an operation is added to `BottoService` but not here,
 * so the bridge can never silently miss one.
 */
export const bottoServiceMethods = Object.keys({
  getUpdateChannel: true,
  setUpdateChannel: true,
  updateStatus: true,
  checkForUpdates: true,
  startEngine: true,
  stopEngine: true,
  restartEngine: true,
  setEngineExecutable: true,
  refreshEngineRoutes: true,
  engineLog: true,
  notificationBridgeStatus: true,
  createNotificationPairingCode: true,
  pairPhone: true,
  setPairingTunnel: true,
  pairingTunnel: true,
  hasPairedPhone: true,
  snapshot: true,
  connect: true,
  disconnect: true,
  selectSpace: true,
  createSpace: true,
  renameSpace: true,
  setSpaceIcon: true,
  redrawSpaceIcon: true,
  setSpacePinned: true,
  movePinnedSpace: true,
  setSpaceArchived: true,
  markSpaceRead: true,
  markSpaceReadThrough: true,
  setSpaceModel: true,
  send: true,
  stop: true,
  steer: true,
  stopTurn: true,
  replaceQueuedMessage: true,
  uploadAttachment: true,
  downloadAttachment: true,
  respondToRequest: true,
  setUpBot: true,
  renameBot: true,
  setLook: true,
  loadBrain: true,
  saveSoul: true,
  saveMemory: true,
  readSkill: true,
  listOutputs: true,
  downloadOutput: true,
  listRoutines: true,
  createRoutine: true,
  setRoutineEnabled: true,
  deleteRoutine: true,
  listWorkflowRoutines: true,
  proposeWorkflowRoutine: true,
  turnOnWorkflowRoutine: true,
  setWorkflowRoutineEnabled: true,
  deleteWorkflowRoutine: true,
  listWorkflowRoutineActivity: true,
  answerWorkflowRoutineQuestion: true,
  checkProviders: true,
  listModels: true,
  setDefaultModel: true,
} satisfies Record<BottoServiceMethod, true>) as readonly BottoServiceMethod[];

export function isBottoServiceMethod(value: unknown): value is BottoServiceMethod {
  return typeof value === "string" && (bottoServiceMethods as readonly string[]).includes(value);
}
