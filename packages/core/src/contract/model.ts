/**
 * Botto's domain values as the desktop UI sees them. Names follow GLOSSARY.md.
 *
 * Every value here is plain data (strings, numbers, booleans, arrays, plain
 * objects and `Uint8Array`), so it crosses Electron IPC and the context bridge
 * unchanged. Timestamps are ISO 8601 strings.
 *
 * The shapes mirror BottoCore's projections (`Sources/BottoCore`).
 */

export type IsoDate = string;

/** `BotStatus`: what the bot, or one Space, is doing. */
export type BotStatus = "idle" | "working" | "waiting";

/** An Open Bot Avatar v1 definition: a face's body outline and where its eyes sit. */
export interface AvatarDefinition {
  readonly version: 1;
  readonly id: string;
  readonly name: string;
  readonly body: { readonly path: string };
  readonly eyes: { readonly x: number; readonly y: number; readonly spacing: number; readonly scale: number };
}

/** The textures Botto ships (W20-D1). A stored look may name one a newer Botto added; it draws flat. */
export type TextureId = "flat" | "fluffy" | "glass" | "sticker" | "neon";

/** How a look was set: a roll (setup or Surprise me), a manual pick, or the v1 migration. Nothing on screen depends on it. */
export type LookOrigin = "random" | "chosen" | "migrated";

/**
 * Look v2, BottoCore's `BotLook`: the face every Botto client draws, as
 * `bot.json`'s `look` holds it. Read leniently, so a value from a newer
 * client keeps the fields this build knows; `src/core/look.ts` resolves what
 * to draw. Writers always send `definition`, a lowercase `#rrggbb` `color`, a
 * `texture` and an `origin`.
 */
export interface BotLook {
  /** Format version, 2 or later. */
  readonly v: number;
  /** A catalog id, or `"custom"` for a bot-specific definition. */
  readonly shape: string;
  readonly definition?: AvatarDefinition;
  readonly color?: string;
  readonly texture?: TextureId | (string & {});
  readonly mood?: "neutral" | "happy" | (string & {});
  readonly origin?: LookOrigin | (string & {});
}

/** A provider instance and model, as T3 names them on a thread or the bot. */
export interface ModelRef {
  readonly providerInstanceId: string;
  readonly model: string;
}

/** `T3ModelOption`: a model the person can choose. */
export interface ModelOption {
  readonly id: string;
  readonly providerInstanceId: string;
  readonly providerName: string;
  readonly modelId: string;
  readonly label: string;
}

/** `BotProfile`: the one Bot this Mac talks to. */
export interface Bot {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly status: BotStatus;
  /**
   * The saved look. Absent until someone sets the bot up (W21-D2: a fresh bot
   * never gets a look by being read) or while a read-only workspace waits for
   * a writer to save its migration.
   */
  readonly look?: BotLook;
  /** Counts look saves this session, so a face redraws even when a save repeats the same look. */
  readonly lookRevision?: number;
  /**
   * Nobody has named, drawn or talked to this bot yet (`T3FirstRun.needsBotSetup`),
   * so first run shows for it. The host decides, since only it sees a v1 avatar
   * that a read-only workspace hasn't migrated to a look.
   */
  readonly needsSetup?: true;
  /** The bot's default model, when one is set. */
  readonly defaultModel?: ModelRef;
  /** The Main Space's thread ID, when the bot has one. */
  readonly mainSpaceId?: string;
}

export interface SpaceIcon {
  readonly svg: string;
  readonly color: string;
  readonly origin: "auto" | "chosen";
  readonly prompt?: string;
}

/** `T3ChannelSummary`: one Space in the directory. The ID is the T3 thread ID (ADR 0015). */
export interface Space {
  readonly id: string;
  /** The wire title. T3 uses "New thread" until the first message names it. */
  readonly title: string;
  readonly icon?: SpaceIcon;
  /** This connection is drawing an icon for the Space. Never saved with the icon. */
  readonly isDrawingIcon?: true;
  readonly isMain: boolean;
  readonly isPinned: boolean;
  /** Where a pinned Space sits among pinned Spaces; compare as strings, lowest first (T3's pinOrderKey). */
  readonly pinOrder?: string;
  readonly isArchived: boolean;
  readonly isUnread: boolean;
  readonly status: BotStatus;
  readonly preview: string;
  readonly updatedAt?: IsoDate;
  /** The Space's own model, when the host reports one. */
  readonly model?: ModelRef;
  /** Someone, or Botto, has said something here. */
  readonly hasMessages: boolean;
  /** When the Space was made. Home lists Spaces in the order they were made. */
  readonly createdAt?: IsoDate;
  /**
   * What the bot is waiting on here, oldest first, so Home can show every
   * Space's requests. The full requests, with their choices, come with the
   * Space's conversation once `selectSpace` opens it (ADR 0003).
   */
  readonly pendingRequests: readonly PendingRequestSummary[];
}

/** `ChatAttachment`: a file on the host that a message carries. */
export interface Attachment {
  readonly name: string;
  /** Host path; the attachment's identity. */
  readonly path: string;
  readonly mimeType: string;
  readonly byteCount?: number;
}

/** `failure` is why a turn stopped: the engine's own words are its `text`, and `failure` classes them. */
export type MessageRole = "user" | "assistant" | "tool" | "system" | "failure";

/**
 * Why a turn failed, as the engine classes it (T3's provider failure class):
 * the provider's usage limit, the provider itself, the connection to it, its
 * permission, a request it refused, or something else.
 */
export type RunFailureReason = "usageLimit" | "provider" | "connection" | "permission" | "request" | "unknown";

/** A failed turn's reason. The engine's diagnostic words stay in the message's `text`, never the main words. */
export interface RunFailure {
  readonly reason: RunFailureReason;
  /** The provider instance the turn ran on, such as `claudeAgent`, when the host knows. */
  readonly providerInstanceId?: string;
  /** When a usage limit resets, when the provider said. */
  readonly resetAt?: IsoDate;
}

/** `ChatMessage`. `text` is canonical and never rewritten; replies render through the reply-content slot. */
export interface Message {
  readonly id: string;
  readonly role: MessageRole;
  readonly text: string;
  readonly timestamp?: IsoDate;
  readonly toolName?: string;
  readonly attachments: readonly Attachment[];
  /** Set exactly when `role` is `failure`. */
  readonly failure?: RunFailure;
}

export interface RequestChoice {
  readonly id: string;
  readonly label: string;
}

export interface RequestQuestion {
  readonly id: string;
  readonly header?: string;
  readonly prompt: string;
  readonly choices: readonly RequestChoice[];
  readonly allowsTextAnswer: boolean;
  readonly multiSelect: boolean;
  readonly required: boolean;
}

/** `PendingRequest`: an approval or question the bot is waiting on. */
export interface PendingRequest {
  readonly id: string;
  readonly kind: "approval" | "question" | "unsupported";
  readonly title: string;
  readonly detail: string;
  readonly choices: readonly RequestChoice[];
  /** Whether a standalone question offers text. Defaults to true without choices. */
  readonly allowsTextAnswer?: boolean;
  readonly questionId?: string;
  /** Questions answered together in one submission. */
  readonly questions?: readonly RequestQuestion[];
}

/** A request a Space is waiting on, as the Space list knows it without opening the Space. */
export interface PendingRequestSummary {
  /** The same ID as the full `PendingRequest`. */
  readonly id: string;
  readonly kind: PendingRequest["kind"];
  /** What is asked, in as many words as the host gives without opening the Space, such as "Run a command". */
  readonly title: string;
  readonly createdAt?: IsoDate;
}

/** Each entry contains a written answer or the IDs of the chosen options. */
export type QuestionAnswers = Readonly<Record<string, string | readonly string[]>>;

/** `RequestResponse`. */
export type RequestResponse =
  | { readonly kind: "choice"; readonly choiceId: string }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "answers"; readonly answers: QuestionAnswers };

/** `QueuedMessage`: a message waiting for the current turn to finish. */
export interface QueuedMessage {
  readonly id: string;
  readonly text: string;
  readonly canEdit: boolean;
  readonly isSteering: boolean;
}

/** `ConversationWorkPhase`: the Work phase of a running turn. */
export type WorkPhase = "working" | "thinking" | "tools" | "replying";

/** `TurnReaction`: how the last turn ended. */
export type TurnReaction = "succeeded" | "failed";

/** A live thread event. Restored history never publishes one. */
export type ConversationSignal =
  | { readonly id: string; readonly kind: "turnStarted" | "replyText" | "request" }
  | { readonly id: string; readonly kind: "succeeded" }
  | { readonly id: string; readonly kind: "failed" }
  | { readonly id: string; readonly kind: "stopped"; readonly turnId: string };

/** `ConversationActivity`: the Activity cue for the open Space. */
export interface ConversationActivity {
  readonly phase?: WorkPhase;
  readonly workStartedAt?: IsoDate;
  readonly phaseStartedAt?: IsoDate;
  readonly reaction?: TurnReaction;
}

/** `OpenedConversation`: the open Space's history and live state. */
export interface Conversation {
  readonly spaceId: string;
  /**
   * This opening of the Space. It changes whenever the Space opens again, by
   * switching back to it or by reconnecting. Send, stop and answers carry the
   * one they were taken on, and the host refuses an older one with `invalid`.
   */
  readonly selection: string;
  /** Engine time of the newest change shown by this conversation. */
  readonly visitMark?: IsoDate;
  readonly messages: readonly Message[];
  readonly hasEarlierMessages: boolean;
  readonly pendingRequests: readonly PendingRequest[];
  readonly queuedMessages: readonly QueuedMessage[];
  readonly isWorking: boolean;
  readonly activity?: ConversationActivity;
  readonly activeTurnId?: string;
  readonly signal?: ConversationSignal;
}

/** `DownloadedArtifact`: bytes of a host file. At most 25 MiB. */
export interface DownloadedFile {
  readonly name: string;
  readonly mimeType: string;
  readonly data: Uint8Array;
}

/** `T3BotBrainSnapshot`: the bot's personality, memory and skills. */
export interface BotBrain {
  readonly soulMarkdown: string;
  readonly memoryMarkdown: string;
  /** Skill paths relative to the workspace root. */
  readonly skills: readonly string[];
  readonly workspaceRoot: string;
}

/** `T3OutputFile`: a file Botto saved under outputs/. */
export interface OutputFile {
  readonly name: string;
  readonly relativePath: string;
  readonly mimeType: string;
}

/** `T3RoutineSchedule`. Days are 0 (Sunday) through 6. */
export interface RoutineSchedule {
  readonly hour: number;
  readonly minute: number;
  readonly days: readonly number[];
}

/** `T3ScheduledRoutine`: a scheduled prompt. */
export interface Routine {
  readonly id: string;
  readonly name: string;
  readonly prompt: string;
  readonly schedule?: RoutineSchedule;
  readonly enabled: boolean;
  readonly spaceId?: string;
  readonly nextRunAt?: IsoDate;
  readonly lastRunAt?: IsoDate;
}

/** `T3WorkflowRoutineProposal`: a workflow routine the person has not turned on yet. */
export interface WorkflowRoutineProposal {
  readonly id: string;
  readonly name: string;
  readonly prompt: string;
  readonly schedule: RoutineSchedule;
  readonly spaceId: string;
}

/** `T3WorkflowRoutine`. */
export interface WorkflowRoutine {
  readonly id: string;
  readonly proposal: WorkflowRoutineProposal;
  readonly enabled: boolean;
  /** The definition version the person saw when choosing to update the routine. */
  readonly version: number;
}

/** `T3WorkflowRoutineQuestion`: a choice a running workflow routine asks for. */
export interface WorkflowRoutineQuestion {
  readonly routineId: string;
  readonly runId: string;
  readonly title: string;
  readonly choices: readonly string[];
}

/** `T3WorkflowRoutineActivity`: one recent workflow routine run in a Space. */
export interface WorkflowRoutineActivity {
  readonly id: string;
  readonly routineName: string;
  readonly question?: WorkflowRoutineQuestion;
  readonly result?: string;
}

/** `T3ProviderStatus.State`. */
export type ProviderState = "ready" | "needsSignIn" | "notInstalled" | "notWorking" | "off";

/** `T3ProviderStatus`: one model provider on this Mac. */
export interface ProviderStatus {
  readonly id: string;
  /** T3's driver name, for example `claudeAgent` or `codex`. */
  readonly driver: string;
  readonly state: ProviderState;
  /**
   * The provider's home on the host (`CLAUDE_CONFIG_DIR` or `CODEX_HOME`), when
   * the host names one: Botto's own, or the one set in T3's provider settings.
   * Signing in must name it (ADR 0020).
   */
  readonly home?: string;
  /**
   * The engine's settings choose a home Botto can't name: a hidden variable, a
   * relative path, or a Codex whose sign-in T3 manages itself. A Terminal
   * sign-in could then land in the wrong home, so Botto doesn't offer one.
   */
  readonly homeUnknown?: true;
}

export type ConnectionState = "disconnected" | "connecting" | "connected";

export interface Connection {
  readonly state: ConnectionState;
  /** Why the last connection ended or failed, in plain words. */
  readonly reason?: string;
}

/** `LocalT3ServerManager.State`: the local T3 engine the app runs. */
export type EngineState = "stopped" | "starting" | "running" | "failed";

/** Addresses other devices can reach this computer's engine on, as `http://host:port` origins. */
export interface EngineRoutes {
  /** The local network address. */
  readonly lan?: string;
  /** The Tailscale address, when this computer is on a tailnet. */
  readonly tailscale?: string;
}

export type NotificationRoute = keyof EngineRoutes;

export type NotificationBridgeStatus =
  | { readonly state: "notConfigured" | "setupFailed" | "portUnavailable" | "waitingForConnection" }
  | { readonly state: "ready"; readonly routes: readonly NotificationRoute[] };

/**
 * What holds the engine's port when that is why the engine couldn't start.
 * `leftoverEngine` is an engine an earlier Botto run left behind on this data
 * folder after a crash, which `startEngine({ stopLeftover: true })` may stop.
 * `otherApp` is anything else, which Botto never stops.
 */
export interface EnginePortHolder {
  readonly kind: "leftoverEngine" | "otherApp";
  /** The holding app's name, when the system says. */
  readonly app?: string;
}

/** The local engine. Its server log is read with `engineLog` and follows as `engineLog` events. */
export interface Engine {
  readonly state: EngineState;
  /** Why the engine stopped or couldn't start, in plain words. Set when `failed`. */
  readonly reason?: string;
  /** Set when `failed` because something already listens on the engine's port. */
  readonly portHolder?: EnginePortHolder;
  /** The t3 executable chosen in Settings. Empty finds the bundled engine, then `t3` on PATH. */
  readonly executableOverride: string;
  readonly routes: EngineRoutes;
  /** The port the engine listens on, when Botto runs it. */
  readonly port?: number;
  /** The folder the engine keeps its data in, when Botto runs it. */
  readonly dataFolder?: string;
}

/** A way a phone reaches this computer: its local network, Tailscale, or an HTTPS tunnel. */
export type PairingRouteKind = "lan" | "tailscale" | "tunnel";

/** One route a phone pairing offers, in the link or with why not. */
export interface PairingRoute {
  readonly kind: PairingRouteKind;
  /** The origin the link carries for this route, such as `http://192.168.1.20:3774`. */
  readonly origin?: string;
  /**
   * Why the route isn't in the link, set exactly when `origin` isn't: `missing`
   * when this computer has no such address (or no tunnel is saved), `unusable`
   * when it has one a phone can't pair with (a LAN address that isn't on a
   * local network, a saved tunnel that isn't an HTTPS origin).
   */
  readonly problem?: "missing" | "unusable";
}

/** A fresh one-time pairing link for a phone. */
export interface PairingLink {
  /** Names this link in its `phonePaired` event. */
  readonly id: string;
  /**
   * What the QR code holds: the first route's pairing URL, then every other
   * route as a `route` item after the credential, as BottoCore's
   * `PairingRoutes.link` writes it. Phones try each route, HTTPS first.
   */
  readonly url: string;
  /** The one-time code inside the link, for typing beside an address on the phone. */
  readonly code: string;
  /** When the link stops working, as ISO 8601. It works once before then. */
  readonly expiresAt: string;
}

/** What pairing a phone can use right now. */
export interface PhonePairing {
  /** Local network, Tailscale and HTTPS tunnel, in that order. */
  readonly routes: readonly PairingRoute[];
  /** The HTTPS tunnel origin saved for pairing; empty when there is none. */
  readonly tunnel: string;
  /** Absent when no route reaches this computer, so nothing was minted. */
  readonly link?: PairingLink;
}

/** The label T3 lists a phone's pairing link and connection under. */
export const phonePairingLabel = "Botto phone";

/** Everything a freshly loaded window needs before live events take over. */
export interface ServiceSnapshot {
  readonly engine: Engine;
  readonly connection: Connection;
  readonly bot?: Bot;
  readonly spaces: readonly Space[];
  /** The selected Space; absent shows the new-Space page. */
  readonly selectedSpaceId?: string;
  readonly conversation?: Conversation;
}

/** The attachment budget shared by Botto clients. */
export const attachmentLimits = { count: 10, imageBytes: 10 * 1024 * 1024, fileBytes: 25 * 1024 * 1024, totalBytes: 50 * 1024 * 1024 } as const;
