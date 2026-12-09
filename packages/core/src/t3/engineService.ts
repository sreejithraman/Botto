/**
 * `BottoService` on a real T3 engine: Botto's local pairing, its bot project,
 * the Spaces directory, and the open Space's live conversation.
 *
 * Rules kept from BottoCore's `T3BotService`:
 * - ADR 0003: a conversation mutation or download needs the current selection
 *   of the current connection. Reconnecting or selecting again retires it.
 * - ADR 0005: once a mutation may have reached the engine, a failure is
 *   `uncertain` and nothing replays it.
 * - ADR 0014: the bot has one Main Space, adopted from `bot.json` or created
 *   once a model exists, restored if archived elsewhere, never archived here.
 * - ADR 0015: a Space is a T3 thread and its thread ID is its identity.
 *
 * The engine itself is the main process's supervisor, passed in as an
 * `EngineHost`: its operations and events pass straight through, and the
 * service connects whenever it reports `running`, a restart included.
 */
import { readSavedPairing, type SavedPairing } from "../pairing/savedPairing.ts";
import type { PairingConfirmation } from "../pairing/connectionRoutes.ts";
import { routeProbeTimeout } from "../pairing/routes.ts";
import type { Platform, RequestSignal } from "../platform.ts";
import { parseAddress, runtime } from "../runtime.ts";
import { checkAttachmentUploadCancellation } from "../contract/attachmentUpload.ts";

import {
  attachmentLimits,
  attachmentUploadIssue,
  attachmentUploadType,
  type AttachmentUploadOptions,
  OneOffModelCallError,
  type Attachment,
  type Bot,
  type BotBrain,
  type BotLook,
  type BotStatus,
  type Connection,
  type Conversation,
  type DownloadedFile,
  type Engine,
  type ModelOption,
  type OutputFile,
  type PendingRequest,
  type ProviderStatus,
  type RequestResponse,
  type Routine,
  type ServiceSnapshot,
  type Space,
  type SpaceIcon,
  type WorkflowRoutine,
  type WorkflowRoutineActivity,
  type WorkflowRoutineProposal,
  type WorkflowRoutineQuestion,
  planNewPin,
  type PinsAside,
  PinReservations,
  planPinnedMove,
  type AttachmentDownloadOptions,
  requireAttachmentOrigin,
  type BottoEvent,
  type BottoService,
  BottoServiceError,
  type BottoServiceErrorCode,
  type UpdateChannel,
  type UpdateCheck,
  type UpdateStatus,
  validateUpdateChannel,
  type PinWrite,
} from "../contract/index.ts";
import {
  type ValidateDefinition,
  mergeLook,
  migrateLook,
  mirrorV1,
  prepareLook,
  readLook,
  rollLook,
  operationID,
  stableID,
  hasSameWireRevision,
  decodeSpaceIcon,
  derivedTileColor,
  normalizeSpaceIconDescription,
  firstLetterIconChoice,
  spaceIconPrompt,
  readSpaceIcon,
  tileColorMatching,
  defaultManifest,
  defaultModel,
  defaultWorkspaceRoot,
  encodeManifest,
  type Manifest,
  manifestPath,
  readManifest,
  compareSpaces,
  readModelRef,
  spaceShellVisibility,
  requestAnswers,
  space as spaceFromShell,
  ThreadProjection,
  titleSeed,
  untitledWireTitle,
  uploadedAttachmentPrefix,
} from "../domain/index.ts";
import { hasPhoneSession, PhonePairingWatch } from "../pairing/phonePairing.ts";
import { isTextPreview, previewKind } from "../presentation/fileKinds.ts";
import { agentsMarkdown, failure, providerStatuses, requireName as name, Workspace, workspaceDownloadPath } from "./workspace.ts";
import {
  asObject,
  type Command,
  Http,
  type JsonObject,
  type Method,
  type ModelSelection,
  objects,
  pairingCode,
  type Payload,
  type Reply,
  type ThreadStreamItem,
  RpcClient,
  type Socket,
  type Subscription,
  text,
  WireError,
} from "../t3/wire.ts";
import { T3OneOffModelCalls, type ModelCalls } from "./oneOffModelCall.ts";

export type { ModelCalls } from "./oneOffModelCall.ts";

/** How the service reaches Botto's own engine. The engine's lifecycle is the host's (W2). */
export interface LocalEngineAccess {
  readonly kind: "local";
  readonly credentials: CredentialStore;
  /** The engine's loopback origin, for example `http://127.0.0.1:3774`. */
  readonly origin: string;
  /** The one-time pairing URL the engine printed at startup, once, if it is still unused. */
  startupPairing?(): string | undefined;
  /** Mints a one-time local pairing URL, as `t3 pair` prints it. */
  pair(): Promise<string>;
}

/** A phone receives a paired environment and route origins in review order. */
export interface RemoteEngineAccess {
  readonly kind: "remote";
  readonly routes: readonly string[];
  readonly pairing: SavedPairing;
}

export type EngineAccess = LocalEngineAccess | RemoteEngineAccess;

/** Where the local pairing credential lives. The main process backs it with Electron `safeStorage`. */
export interface CredentialStore {
  load(): Promise<string | undefined>;
  save(value: string): Promise<void>;
  clear(): Promise<void>;
}

export type EngineMethod =
  | "startEngine"
  | "stopEngine"
  | "restartEngine"
  | "setEngineExecutable"
  | "refreshEngineRoutes"
  | "engineLog"
  | "pairPhone"
  | "setPairingTunnel"
  | "pairingTunnel";
type Notifications = Pick<BottoService, "notificationBridgeStatus" | "createNotificationPairingCode"> & {
  /** Reports the active Space shells when they change, or undefined on disconnect. */
  onSpaceActivity(session: SpaceActivitySession | undefined): void;
};

/** The engine Botto runs: in the app, the main process's `EngineSupervisor`. */
export interface EngineHost extends Pick<BottoService, EngineMethod> {
  readonly engine: Engine;
  subscribe(listener: (event: Extract<BottoEvent, { type: "engine" | "engineLog" }>) => void): () => void;
}

/** An engine started outside the service (another client of it, or a check): always running, with nothing to control. */
const externalEngine: Engine = { state: "running", executableOverride: "", routes: {} };

/** A verified project on the current connection, for main-process activity consumers. */
export interface SpaceActivitySession {
  readonly scope: { readonly environmentID: string; readonly projectID: string };
  readonly shells: ReadonlyMap<string, Readonly<JsonObject>>;
  subscribeThread(spaceId: string): Subscription<Reply<"orchestration.subscribeThread">> | undefined;
}

export interface EngineServiceOptions {
  readonly platform: Platform;
  readonly http?: Http;
  readonly oneOffModelCalls?: ModelCalls;
  readonly validateAvatar?: ValidateDefinition;
  readonly access: EngineAccess;
  /** The engine to follow and control. Without one, the engine at `access.origin` is taken as running. */
  readonly engine?: EngineHost;
  readonly updates?: {
    read(): UpdateChannel;
    write(channel: UpdateChannel): void;
    /** A check the person asked for. Absent in a build that can't update itself. */
    checkNow?(): Promise<UpdateCheck>;
  };
  /** The running build's version. */
  readonly version?: string;
  /** The bot workspace a fresh pairing creates or adopts. */
  readonly workspaceRoot?: string;
  /** The host's home for each provider driver, which the engine runs it with (ADR 0020). */
  readonly providerHomes?: Readonly<Record<string, string>>;
  readonly clientLabel?: string;
  readonly reconnectDelaysMs?: readonly number[];
  /** How long a stream may take to send its first snapshot. */
  readonly subscribeTimeoutMs?: number;
  /** How long a pin or move may take to show in the Spaces before it's uncertain. */
  readonly pinConfirmTimeoutMs?: number;
  /** How long a provider check waits for T3's current settings before naming no sign-in home. */
  readonly settingsReadTimeoutMs?: number;
  readonly now?: () => Date;
  readonly notifications?: Notifications;
}

const defaultReconnectDelaysMs = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
/** How long a connection stays up before a later loss starts the backoff over. */
const steadyConnectionMs = 60_000;

/** One item of the Spaces stream, typed by T3's contracts so a pin bump that renames a field fails typecheck. */
type ShellStreamItem = Reply<"orchestration.subscribeShell">;
const spaceIconDirectory = ".botto-space-icons";

function spaceIconPath(spaceId: string, automatic = false): string {
  return `${spaceIconDirectory}/${stableID(spaceId)}${automatic ? ".auto" : ""}.json`;
}

class Session {
  readonly iconSweep = new runtime.AbortController();
  readonly drawingIcons = new Set<string>();
  readonly shells = new Map<string, JsonObject>();
  readonly archived = new Map<string, JsonObject>();
  readonly pins = new PinReservations();
  /** Pins and moves take turns, each planned from the pins the last one left (W19's pin-order turn). */
  pinTurn: Promise<unknown> = Promise.resolve();
  /** Moves past each pin or move that may have gone through unseen: the ones queued behind it are refused. */
  pinEra = 0;
  /**
   * Pin keys sent that T3 may have taken but the Spaces haven't shown: no later pin or move takes one until its
   * own Space shows it, so two Spaces never end up with one key. One never shown is kept clear of until the
   * connection ends; the next connection plans from what T3 says then.
   */
  readonly unshownPins = new Set<{ readonly id: string; readonly key: string }>();
  /** Heard after each change to the Spaces, by a pin or move waiting to see its keys. */
  readonly spacesHeard = new Set<() => void>();
  /** Settles the pin or move waiting to see its keys when the connection ends. */
  pinWaitEnds: (() => void) | undefined;
  readonly previews = new Map<string, string>();
  readonly uploads = new Map<string, { readonly attachment: Attachment; readonly wire: WireAttachment; readonly selection: Selection }>();
  configRead = 0;
  appliedConfigRead = 0;
  providerCheckVersion = 0;
  lookRevision = 0;
  attemptedLookMigration = false;
  look: BotLook | undefined;
  private storedManifest = defaultManifest;
  get manifest(): Manifest { return this.storedManifest; }
  set manifest(next: Manifest) {
    this.look = readLook(next.raw["look"]);
    if (next.displayName !== this.storedManifest.displayName ||
        !this.platform.deepEqual(next.raw["avatar"], this.storedManifest.raw["avatar"]) || this.look) {
      this.attemptedLookMigration = false;
    }
    this.storedManifest = next;
  }
  workspaceOperations: Workspace | undefined;
  shell: Subscription<Reply<"orchestration.subscribeShell">> | undefined;
  selection: Selection | undefined;
  ready = false;
  activity: SpaceActivitySession | undefined;
  failure: Error | undefined;
  /** Manifest edits apply one at a time, each to what the previous one saved. */
  manifestTail: Promise<unknown> = Promise.resolve();
  /** A bot.json re-read is queued. */
  manifestRefresh = false;
  readonly icons = new Map<string, SpaceIcon>();
  iconWrites: Promise<unknown> = Promise.resolve();
  iconRefresh: ReturnType<typeof runtime.setTimeout> | undefined;

  constructor(
    readonly platform: Platform,
    readonly rpc: RpcClient,
    readonly origin: string,
    readonly pairing: SavedPairing,
    readonly projectID: string,
    readonly workspace: string,
    public project: JsonObject,
    public config: JsonObject,
  ) {}
}

class Selection {
  /** Names this opening to the UI, which hands it back with each conversation action. */
  projection: ThreadProjection | undefined;
  synchronized = false;
  subscription: Subscription<Reply<"orchestration.subscribeThread">> | undefined;
  stopWorkflowActivity: (() => void) | undefined;
  constructor(
    readonly token: string,
    readonly spaceId: string,
    /** When this one reopened a Space whose stream ended, by the host's clock; it gets no second reopen soon after. */
    readonly reopenedAt?: number,
  ) {}
}

export class EngineBottoService implements BottoService {
  private readonly listeners = new Set<(event: BottoEvent) => void>();
  private readonly delivered = new Map<BottoEvent["type"], string>();
  private readonly http: Http;
  private readonly open: (origin: string, ticket: string) => Promise<Socket>;
  private readonly reconnectDelaysMs: readonly number[];
  private readonly subscribeTimeoutMs: number;
  private readonly now: () => Date;
  private session: Session | undefined;
  private connection: Connection = { state: "disconnected" };
  /** Bumped by every connect and disconnect; work for an older attempt stops. */
  private attempt = 0;
  /** Counts disconnects and engine stops, which end what a waiting `connect()` waits for. */
  private cancellations = 0;
  private connecting: Promise<void> | undefined;
  private reconnectTimer: ReturnType<typeof runtime.setTimeout> | undefined;
  /** The backoff step that made the current connection, and when it came up. */
  private reconnectStep = -1;
  private connectedAt = 0;
  /** The Space to reopen after a lost connection comes back. */
  private wantedSpaceId: string | undefined;
  private openAttempt = 0;
  private lastBot: Bot | undefined;
  private lastSpaces: Space[] = [];
  private lastSpaceWorkspace: readonly [environmentID: string, projectID: string, root: string] | undefined;
  /** The engine state last heard, so only a change into `running` connects. */
  private engineState: Engine["state"] | undefined;
  /** Credential reads and writes, one at a time, so a superseded attempt can't overwrite a newer pairing. */
  private credentialWork: Promise<unknown> = Promise.resolve();
  private readonly unsettledPrompts = new Set<string>();
  /** Phone links this app minted, until a phone uses them or they expire. */
  private readonly phoneWatch: PhonePairingWatch;
  /** The session whose access stream is followed for phone links. */
  private accessWatch: { readonly session: Session; readonly stop: () => void } | undefined;
  private accessWatchTimer: ReturnType<typeof runtime.setTimeout> | undefined;
  private pairingsInFlight = 0;
  private readonly oneOffModelCalls: ModelCalls;

  constructor(private readonly options: EngineServiceOptions) {
    this.http = options.http ?? new Http(options.platform.fetchWithTimeout);
    this.open = options.platform.openSocket;
    this.oneOffModelCalls = options.oneOffModelCalls ?? new T3OneOffModelCalls(options.platform);
    this.reconnectDelaysMs = options.reconnectDelaysMs ?? defaultReconnectDelaysMs;
    this.subscribeTimeoutMs = options.subscribeTimeoutMs ?? 30_000;
    this.now = options.now ?? (() => new Date());
    this.engineState = options.engine?.engine.state;
    this.phoneWatch = new PhonePairingWatch(
      (linkId) => {
        for (const listener of this.listeners) listener({ type: "phonePaired", linkId });
      },
      () => this.now().getTime(),
    );
    options.engine?.subscribe((event) => {
      for (const listener of this.listeners) listener(event);
      if (event.type === "engine") this.engineChanged(event.engine);
    });
  }

  async getUpdateChannel(): Promise<UpdateChannel> {
    return this.options.updates?.read() ?? "stable";
  }

  async setUpdateChannel(channel: UpdateChannel): Promise<void> {
    validateUpdateChannel(channel);
    if (!this.options.updates) throw failure("unavailable", "Updates are unavailable on this platform.");
    this.options.updates.write(channel);
  }

  async updateStatus(): Promise<UpdateStatus> {
    return { version: this.options.version ?? "", canCheck: this.options.updates?.checkNow !== undefined };
  }

  async checkForUpdates(): Promise<UpdateCheck> {
    const checkNow = this.options.updates?.checkNow;
    if (!checkNow) throw failure("unavailable", "This copy of Botto can’t update itself. Updates come with the released app.");
    return checkNow();
  }

  // Engine

  async startEngine(options?: { readonly stopLeftover?: boolean }): Promise<void> {
    return this.host().startEngine(options);
  }
  async stopEngine(): Promise<void> {
    return this.host().stopEngine();
  }
  async restartEngine(): Promise<void> {
    return this.host().restartEngine();
  }
  async setEngineExecutable(path: string): Promise<void> {
    return this.host().setEngineExecutable(path);
  }
  async refreshEngineRoutes(): ReturnType<BottoService["refreshEngineRoutes"]> {
    return this.host().refreshEngineRoutes();
  }
  async engineLog(): Promise<readonly string[]> {
    return this.host().engineLog();
  }

  async notificationBridgeStatus(): ReturnType<BottoService["notificationBridgeStatus"]> {
    return this.options.notifications?.notificationBridgeStatus() ?? { state: "notConfigured" };
  }

  async createNotificationPairingCode(
    route: Parameters<BottoService["createNotificationPairingCode"]>[0],
  ): Promise<string> {
    const notifications = this.options.notifications;
    if (!notifications) throw failure("unavailable", "Phone notifications are unavailable.");
    return notifications.createNotificationPairingCode(route);
  }

  // Phone pairing

  async pairPhone(): ReturnType<BottoService["pairPhone"]> {
    const host = this.host();
    // Following T3's access stream from before the mint catches the phone as it pairs.
    this.followAccess();
    this.pairingsInFlight += 1;
    try {
      const pairing = await host.pairPhone();
      if (pairing.link) {
        this.phoneWatch.mint(pairing.link);
        // The connection may have come back while the link was minted.
        this.followAccess();
      }
      return pairing;
    } finally {
      this.pairingsInFlight -= 1;
      this.scheduleAccessRelease();
    }
  }
  async setPairingTunnel(origin: string): Promise<void> {
    return this.host().setPairingTunnel(origin);
  }
  async pairingTunnel(): Promise<string> {
    return this.host().pairingTunnel();
  }

  /** Read from T3's access stream, which opens with its snapshot of client sessions; bounded like any first read. */
  async hasPairedPhone(): Promise<boolean> {
    const session = this.requireSession();
    const first = asObject(
      await this.firstStreamValue(session, "subscribeAuthAccess", {}).catch((error: unknown) => {
        // A read that ran out of time on a live connection is its own failure, not a lost connection.
        if (BottoServiceError.is(error, "disconnected") && this.session === session && session.ready) {
          throw failure("failed", "The engine didn't list its paired devices in time.");
        }
        throw error;
      }),
    );
    if (first?.["type"] !== "snapshot") throw failure("failed", "The engine's access list didn't open with its snapshot.");
    return hasPhoneSession(asObject(first["payload"])?.["clientSessions"], this.now().getTime());
  }

  /** Follows the session's access stream while a phone link can still be used. Without it, phones still pair; nothing says so. */
  private watchAccess(session: Session): void {
    if (this.accessWatch?.session === session) return;
    this.accessWatch?.stop();
    const stream = session.rpc.subscribe("subscribeAuthAccess", {});
    const watch = { session, stop: () => stream.close() };
    this.accessWatch = watch;
    void (async () => {
      try {
        for await (const item of stream) {
          if (this.accessWatch !== watch) return;
          this.phoneWatch.apply(item as unknown as JsonObject);
        }
      } catch {
        // An older engine, or a session that ended; a later pairing or connection tries again.
      } finally {
        stream.close();
        if (this.accessWatch === watch) this.accessWatch = undefined;
      }
    })();
  }

  private followAccess(): void {
    const session = this.session?.ready ? this.session : undefined;
    if (session) this.watchAccess(session);
  }

  /** Lets the access stream go once no pairing is being made and no minted link can still be used. */
  private scheduleAccessRelease(): void {
    runtime.clearTimeout(this.accessWatchTimer);
    this.accessWatchTimer = undefined;
    if (this.pairingsInFlight > 0 || !this.accessWatch) return;
    const lastExpiry = this.phoneWatch.lastExpiry;
    if (lastExpiry === undefined) {
      this.accessWatch.stop();
      this.accessWatch = undefined;
      return;
    }
    this.accessWatchTimer = runtime.setTimeout(() => this.scheduleAccessRelease(), Math.max(0, lastExpiry - this.now().getTime()) + 1_000);
    if (typeof this.accessWatchTimer === "object") this.accessWatchTimer.unref?.();
  }

  private host(): EngineHost {
    const host = this.options.engine;
    if (!host) throw failure("unavailable", "Botto doesn't run this engine.");
    return host;
  }

  /** Connects whenever the engine comes up, and stops trying while it is down. */
  private engineChanged(engine: Engine): void {
    const was = this.engineState;
    this.engineState = engine.state;
    if (engine.state === "running") {
      // Routes and settings also arrive as `running`; only the engine coming up connects.
      if (was === "running") return;
      // After the supervisor's other listeners have heard it.
      runtime.queueMicrotask(() => {
        if (!this.session?.ready && this.engineState === "running") void this.connect().catch(() => {});
      });
      return;
    }
    if (engine.state === "starting") return;
    this.cancellations += 1;
    this.attempt += 1;
    this.connecting = undefined;
    this.stopConnection();
    this.setConnection({ state: "disconnected", reason: engine.reason ?? "Botto's engine stopped." });
  }

  // Connection

  async snapshot(): Promise<ServiceSnapshot> {
    // A look save that fails here never keeps a window from loading; the bot draws the placeholder.
    if (this.session?.ready) await this.ensureLook(this.session).catch(() => {});
    return this.current();
  }

  /** The verified route and workspace after a remote connection is ready. */
  pairingConfirmation(): PairingConfirmation | undefined {
    const session = this.session;
    if (this.options.access.kind !== "remote" || !session?.ready || session.failure) return undefined;
    return {
      route: session.origin,
      environmentID: session.pairing.environmentID,
      projectID: session.projectID,
      workspaceRoot: session.workspace,
    };
  }

  connect(options?: { readonly pairAgain?: boolean }): Promise<void> {
    if (options?.pairAgain && this.options.access.kind === "remote") return Promise.reject(this.serviceError(new PairAgain()));
    if (this.session?.ready && !options?.pairAgain) return Promise.resolve();
    const engine = this.options.engine?.engine;
    if (engine && engine.state !== "running") {
      // The engine's `running` event connects; until then there is nothing to reach.
      return Promise.reject(failure("disconnected", engine.reason ?? "Botto's engine isn't running."));
    }
    // A caller waits for a connection already under way, then tries once more if it failed,
    // unless a disconnect or an engine stop came in between.
    if (this.connecting && this.options.access.kind === "remote") return this.connecting;
    if (this.connecting && !options?.pairAgain) {
      const cancellations = this.cancellations;
      return this.connecting
        .catch(() => {})
        .then(() => {
          if (this.cancellations !== cancellations) throw failure("disconnected", "Botto stopped connecting.");
          // Every waiter shares one retry: the first starts it, the rest join it, and none retries again.
          return this.session?.ready ? undefined : (this.connecting ?? this.connect());
        });
    }
    this.stopConnection();
    const attempt = ++this.attempt;
    this.reconnectStep = -1;
    this.setConnection({ state: "connecting" });
    return this.begin(attempt, options?.pairAgain === true, 0);
  }

  /** One connection attempt. On failure it reports the reason and, when worth it, schedules backoff step `retryStep`. */
  private begin(attempt: number, pairAgain: boolean, retryStep: number): Promise<void> {
    const connecting = this.establish(attempt, pairAgain)
      .catch((error: unknown) => {
        if (this.attempt !== attempt) throw this.serviceError(error);
        this.stopConnection();
        this.setConnection({ state: "disconnected", reason: reason(error) });
        if (shouldRetry(error, this.options.access.kind)) this.scheduleReconnect(attempt, retryStep);
        throw this.serviceError(error);
      })
      .finally(() => {
        if (this.connecting === connecting) this.connecting = undefined;
      });
    this.connecting = connecting;
    return connecting;
  }

  async disconnect(): Promise<void> {
    this.cancellations += 1;
    this.attempt += 1;
    this.connecting = undefined;
    this.stopConnection();
    // Connecting again starts fresh, without reopening the Space that was open.
    this.wantedSpaceId = undefined;
    this.lastBot = undefined;
    this.lastSpaces = [];
    this.lastSpaceWorkspace = undefined;
    this.setConnection({ state: "disconnected" });
  }

  // Spaces

  async selectSpace(spaceId: string | null): Promise<Conversation | null> {
    const session = this.requireSession();
    const attempt = ++this.openAttempt;
    if (spaceId === null) {
      this.closeSelection(session);
      this.wantedSpaceId = undefined;
      this.sync();
      // A bare open restores a missing Main Space, or says why it can't (ADR 0014).
      if (!this.currentMain(session)) await this.ensureMain(session).catch((error: unknown) => Promise.reject(this.serviceError(error)));
      return null;
    }
    this.requireListed(session, spaceId);
    const selection = await this.attach(session, spaceId, attempt);
    const conversation = this.conversationOf(selection);
    this.sync();
    // Opening counts as a visit, by the host's clock, through what was shown.
    void this.visit(session, spaceId, conversation?.visitMark, true).catch(() => {});
    return conversation;
  }

  async createSpace(options?: { readonly title?: string }): Promise<Space> {
    const session = this.requireSession();
    const title = options?.title === undefined ? undefined : name(options.title);
    const id = await this.createThread(session, title);
    const created = this.spaces(session).find((candidate) => candidate.id === id);
    if (!created) throw failure("failed", "Botto's engine didn't list the new Space.");
    if (title) void this.drawSpaceIcon(session, id, { title }).catch(() => {});
    return created;
  }

  async renameSpace(spaceId: string, title: string): Promise<void> {
    await this.spaceCommand(spaceId, { type: "thread.metadata.update", title: name(title) });
  }

  async setSpaceIcon(spaceId: string, icon: SpaceIcon | null): Promise<void> {
    const session = this.requireSession();
    const path = spaceIconPath(spaceId);
    const clean = readSpaceIcon(icon);
    if (icon !== null && clean?.origin !== "chosen") throw failure("invalid", "Choose a valid Space icon.");
    const write = async () => {
      this.requireListed(session, spaceId);
      if (spaceId === session.manifest.mainThreadID) throw failure("invalid", "The Main Space uses the bot's face.");
      // The first line is the complete record, even if an overlapping host write leaves trailing bytes.
      await this.writeFile(session, path, (clean ? JSON.stringify(clean) : firstLetterIconChoice) + "\n");
      this.publishSpaceIcons(session, [[spaceId, clean]]);
    };
    await this.queueIconWrite(session, write);
  }

  async redrawSpaceIcon(spaceId: string, description?: string, stagedColor?: SpaceIcon["color"]): Promise<void> {
    const session = this.requireSession();
    await this.drawSpaceIcon(session, spaceId, undefined, normalizeSpaceIconDescription(description), tileColorMatching(stagedColor)?.hex);
  }

  async setSpacePinned(spaceId: string, pinned: boolean, options: { readonly before?: string } = {}): Promise<readonly PinWrite[]> {
    // An unpin takes its turn too: a pin asked after it plans from the pins once it shows.
    if (!pinned) return this.changePins(() => [{ write: { id: spaceId, orderKey: undefined }, kind: "unpin" }], false);
    // T3 keeps a pin's place only when the pin carries a key. The pin goes where the phone's would (W19's
    // pinChannel): older pins without a key are keyed first, then one pin carries its own key, so it never
    // lands somewhere and moves after. After a corrupt key, it goes without one, as T3's own clients do.
    return this.changePins((spaces, aside) => {
      const space = spaces.find((candidate) => candidate.id === spaceId);
      // Archived meanwhile, perhaps on another device: nothing is keyed for a pin T3 would refuse.
      if (!space || space.isArchived) throw failure("invalid", "That Space is archived or gone, so it can't be pinned.");
      if (space.isPinned) return [];
      const { keyFirst, orderKey } = planNewPin(spaces, spaceId, options.before, aside);
      return [...keyFirst.map((write) => ({ write, kind: "reorder" as const })), { write: { id: spaceId, orderKey }, kind: "pin" }];
    });
  }

  async movePinnedSpace(spaceId: string, options: { readonly before?: string }): Promise<readonly PinWrite[]> {
    // Usually one key, for the moved Space; T3 rewrites the section only when its neighbours have no usable key.
    return this.changePins((spaces, aside) => planPinnedMove(spaces, spaceId, options.before, aside).map((write) => ({ write, kind: "reorder" })));
  }

  /**
   * One pin, unpin or move at a time, planned from the pins the last one left: a plan made before an earlier
   * write shows would take a key that write took. Each is done once the Spaces show all it wrote. One that may
   * have gone through unseen is uncertain (ADR 0005), and the ones already queued behind it, planned by someone
   * who saw an order that may no longer hold, are refused, as W19's pin-order turn does. Its keys stay taken
   * until their Spaces' pins show a change. Returns the keys written; an unpin writes none.
   */
  private changePins(plan: (spaces: readonly Space[], aside: PinsAside) => readonly PinStep[], needsArchive = true): Promise<readonly PinWrite[]> {
    const session = this.requireSession();
    const era = session.pinEra;
    const turn = session.pinTurn.then(async () => {
      this.checkSession(session);
      if (session.pinEra !== era) {
        throw failure("uncertain", "An earlier pin or move may not have gone through. Check the order before trying again.");
      }
      if (needsArchive && !session.pins.hasArchive) {
        await this.refreshArchive(session);
        this.checkSession(session);
      }
      const spaces = this.spaces(session);
      const steps = plan(spaces, session.pins.aside(spaces, this.unshownPinKeys(session, spaces)));
      let sent = false;
      try {
        for (const { write, kind } of steps) {
          const { orderKey } = write;
          // Each preceding write yielded to the stream. A pin outside the original plan may now hold this key.
          if (sent && orderKey !== undefined && session.pins.aside(spaces, []).reservedKeys.includes(orderKey)) throw uncertain();
          // Taken before it's sent: once sent, T3 may take it even if no good reply comes.
          const held = orderKey === undefined ? undefined : { id: write.id, key: orderKey };
          if (held) session.unshownPins.add(held);
          try {
            await this.spaceCommand(
              write.id,
              kind === "unpin"
                ? { type: "thread.unpin" }
                : kind === "pin"
                  ? { type: "thread.pin", ...(orderKey === undefined ? {} : { orderKey }) }
                  : { type: "thread.pin.reorder", orderKey: orderKey! },
            );
          } catch (error) {
            // T3 answered no, so it took nothing.
            if (held && !BottoServiceError.is(error, "uncertain")) session.unshownPins.delete(held);
            throw error;
          }
          sent = true;
        }
        if (steps.length > 0) await this.pinsShow(session, steps);
      } catch (error) {
        // Past the first write T3 took, the order may have changed: what's queued was asked of the old one.
        if (sent || BottoServiceError.is(error, "uncertain")) {
          session.pinEra += 1;
          throw BottoServiceError.is(error, "uncertain") ? error : uncertain();
        }
        throw error;
      }
      return steps.filter(({ kind }) => kind !== "unpin").map(({ write }) => write);
    });
    session.pinTurn = turn.catch(() => undefined);
    return turn;
  }

  /**
   * Keys sent that may be taken: each until its own Space shows it. A later key for the same Space, or any other
   * change to it, says nothing of whether this write still lands, since T3 may apply it after.
   */
  private unshownPinKeys(session: Session, spaces: readonly Space[]): string[] {
    const byId = new Map(spaces.map((space) => [space.id, space]));
    for (const held of session.unshownPins) {
      const space = byId.get(held.id);
      if (space?.isPinned && space.pinOrder === held.key) session.unshownPins.delete(held);
    }
    return [...session.unshownPins].map(({ key }) => key);
  }

  private pinsShow(session: Session, steps: readonly PinStep[]): Promise<void> {
    const shows = () => {
      const spaces = new Map(this.spaces(session).map((space) => [space.id, space]));
      return steps.every(({ write, kind }) => {
        const space = spaces.get(write.id);
        return kind === "unpin" ? !space?.isPinned : space?.isPinned === true && space.pinOrder === write.orderKey;
      });
    };
    if (shows()) return Promise.resolve();
    // A connection that ended already can't show it: it may have gone through, so it's uncertain now.
    if (this.session !== session) return Promise.reject(uncertain());
    return new Promise((resolve, reject) => {
      const done = () => {
        runtime.clearTimeout(timer);
        session.spacesHeard.delete(heard);
        session.pinWaitEnds = undefined;
      };
      const heard = () => {
        if (!shows()) return;
        done();
        resolve();
      };
      const unseen = () => {
        done();
        reject(uncertain());
      };
      const timer = runtime.setTimeout(unseen, this.options.pinConfirmTimeoutMs ?? 10_000);
      session.spacesHeard.add(heard);
      // A connection that ends first can't show it either.
      session.pinWaitEnds = unseen;
    });
  }

  async setSpaceArchived(spaceId: string, archived: boolean): Promise<void> {
    const session = this.requireSession();
    // Another Botto may have replaced the Main Space since connecting, so the guard reads bot.json fresh.
    if (archived) await this.refreshManifest(session).catch(() => {});
    this.checkSession(session);
    if (archived && spaceId === session.manifest.mainThreadID) {
      throw failure("invalid", "The Main Space stays. You can rename it instead.");
    }
    // On the session whose bot.json was just checked.
    this.requireListed(session, spaceId);
    await changeArchiveWithOneOffCleanup(spaceId,
      () => this.dispatch(session, spaceId, { type: archived ? "thread.archive" : "thread.unarchive" }));
    await this.refreshArchive(session).catch(() => {});
  }

  async markSpaceRead(spaceId: string): Promise<void> {
    const session = this.requireSession();
    this.requireListed(session, spaceId);
    const open = session.selection?.spaceId === spaceId ? session.selection : undefined;
    // In the open Space, read means read through what is shown, so a reply after it stays unread.
    if (open?.projection) await this.visit(session, spaceId, open.projection.visitMark(), false);
    else await this.visit(session, spaceId, undefined, true);
  }

  async setSpaceModel(spaceId: string, model: ModelOption): Promise<void> {
    await this.spaceCommand(spaceId, {
      type: "thread.model-selection.set",
      modelSelection: selection(model.providerInstanceId, model.modelId),
    });
  }

  // Conversation

  async markSpaceReadThrough(input: { readonly spaceId: string; readonly selection: string; readonly through: string }): Promise<void> {
    const { spaceId, selection, through } = input;
    const { session, selection: open } = this.requireOpening(spaceId, selection);
    const mark = typeof through === "string" ? Date.parse(through) : NaN;
    const latest = Date.parse(open.projection?.visitMark() ?? "");
    if (!(mark <= latest)) throw failure("invalid", "That read position is outside the conversation.");
    await this.visit(session, spaceId, through, false);
  }

  /** A conversation action from the UI: it must name the current opening, so one taken on an earlier opening is refused (W3-F11). */
  private requireOpening(spaceId: string, token: unknown): { session: Session; selection: Selection } {
    const opened = this.requireSelection(spaceId);
    if (typeof token !== "string" || opened.selection.token !== token) throw stale();
    return opened;
  }

  async send(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly text: string;
    readonly attachments: readonly Attachment[];
    readonly model?: ModelOption;
  }): Promise<void> {
    await this.dispatchMessage(input);
  }

  async steer(input: Parameters<BottoService["steer"]>[0]): Promise<void> {
    await this.dispatchMessage({ ...input, attachments: [] }, input.turnId);
  }

  private async dispatchMessage(input: Parameters<BottoService["send"]>[0], steerTurn?: string): Promise<void> {
    const { session, selection: open } = this.requireOpening(input.spaceId, input.selection);
    const message = input.text.trim();
    if (!message && input.attachments.length === 0) throw failure("invalid", "Write a message or attach a file.");
    if (this.listed(session, input.spaceId)?.["archivedAt"] != null) throw failure("invalid", "Unarchive this Space to send.");
    const projection = open.projection;
    if (!projection) throw stale();
    const shell = this.listed(session, input.spaceId);
    const startsUntitledSpace = !projection.hasUserMessages && shell?.["title"] === untitledWireTitle
      && shell["titleRenamed"] !== true;
    let bytes = 0;
    const attachments = input.attachments.map((attachment) => {
      const staged = session.uploads.get(attachment.path);
      if (!staged || staged.selection !== open) throw failure("invalid", `Attach ${attachment.name} again.`);
      bytes += staged.attachment.byteCount ?? 0;
      return staged.wire;
    });
    if (attachments.length > attachmentLimits.count || bytes > attachmentLimits.totalBytes) {
      throw failure("invalid", "That's more than one message can carry.");
    }
    const active = projection.activeRunID;
    if (steerTurn !== undefined && active !== steerTurn) throw failure("conflict", "That turn has changed.");
    const messageId = operationID(this.options.platform);
    const seed = projection.hasUserMessages ? undefined : (titleSeed(message) ?? text(attachments[0]?.["name"]));
    await this.dispatch(session, input.spaceId, {
      type: "message.dispatch",
      messageId,
      text: message,
      attachments,
      dispatchMode: steerTurn === undefined
        ? { type: active === undefined ? "start_immediately" : "queue_after_active" }
        : { type: "steer_active", targetRunId: steerTurn },
      createdBy: "user",
      creationSource: "mobile",
      // T3 titles an untitled Space from this seed and its first message, and ignores it afterwards.
      ...(seed ? { titleSeed: seed } : {}),
      ...(input.model ? { modelSelection: selection(input.model.providerInstanceId, input.model.modelId) } : {}),
    });
    for (const attachment of input.attachments) session.uploads.delete(attachment.path);
    if (startsUntitledSpace) {
      void this.drawSpaceIcon(session, input.spaceId, { ...(seed ? { title: seed } : {}), firstMessage: message }).catch(() => {});
    }
  }

  async stop(spaceId: string, selection: string): Promise<void> {
    const { session, selection: open } = this.requireOpening(spaceId, selection);
    const run = open.projection?.activeRunID;
    if (run === undefined) return;
    await this.dispatch(session, spaceId, { type: "run.interrupt", runId: run });
  }

  async stopTurn({ spaceId, selection, turnId }: Parameters<BottoService["stopTurn"]>[0]): Promise<void> {
    const { session, selection: open } = this.requireOpening(spaceId, selection);
    if (open.projection?.activeRunID !== turnId) throw failure("conflict", "That turn has changed.");
    await this.dispatch(session, spaceId, { type: "run.interrupt", runId: turnId });
  }

  async replaceQueuedMessage(input: Parameters<BottoService["replaceQueuedMessage"]>[0]): Promise<void> {
    const { spaceId, selection, message } = input;
    const { session, selection: open } = this.requireOpening(spaceId, selection);
    const body = input.text.trim();
    if (!body) throw failure("invalid", "Write a message first.");
    if (this.listed(session, spaceId)?.["archivedAt"] != null) throw failure("invalid", "Unarchive this Space to edit its queue.");
    const matches = open.projection?.conversation().queuedMessages.filter(({ id }) => id === message.id);
    const queued = matches?.[0];
    if (matches?.length !== 1 || !queued?.canEdit || queued.isSteering || queued.text !== message.text) {
      throw failure("conflict", "That queued message has changed.");
    }
    await this.dispatch(session, spaceId, { type: "queued-run.edit", runId: queued.id, text: body });
  }

  async uploadAttachment(input: {
    readonly spaceId: string;
    readonly name: string;
    readonly mimeType: string;
    readonly data: Uint8Array;
  }, options?: AttachmentUploadOptions): Promise<Attachment> {
    const { session, selection: open } = options?.origin === undefined
      ? this.requireSelection(input.spaceId) : this.requireOpening(input.spaceId, options.origin.selection);
    const checkCancelled = () => checkAttachmentUploadCancellation(options?.signal);
    checkCancelled();
    const mimeType = input.mimeType.toLowerCase();
    const issue = attachmentUploadIssue(input.name, mimeType, input.data.byteLength);
    if (issue) throw failure("invalid", issue);
    const request: Payload<"attachments.createUploadUrl"> = attachmentUploadType(mimeType) === "image"
      ? { type: "image", name: input.name, mimeType: mimeType as "image/png", sizeBytes: input.data.byteLength }
      : { type: "file", name: input.name, mimeType, sizeBytes: input.data.byteLength };
    const issued = await this.call(session, "attachments.createUploadUrl", request);
    checkCancelled();
    this.requireSelection(input.spaceId, open);
    const id = text(issued.attachmentId);
    if (!id) throw failure("failed", "Botto's engine didn't accept the file.");
    await this.wire(() => this.http.upload(session.origin, issued.relativeUrl, input.data, input.mimeType));
    checkCancelled();
    this.requireSelection(input.spaceId, open);
    const attachment: Attachment = {
      name: input.name,
      path: uploadedAttachmentPrefix + id,
      mimeType: input.mimeType,
      byteCount: input.data.byteLength,
    };
    const wire = { ...request, type: request.type ?? "image", id } as WireAttachment;
    session.uploads.set(attachment.path, { attachment, wire, selection: open });
    return attachment;
  }

  async downloadAttachment(attachment: Attachment, options?: AttachmentDownloadOptions): Promise<DownloadedFile> {
    const session = this.requireSession();
    const open = session.selection;
    if (!open?.synchronized) throw stale();
    if (options?.spaceId !== undefined && options.spaceId !== open.spaceId) throw failure("invalid", "That file isn't in the open Space.");
    const origin = options?.origin;
    const signal = options?.signal;
    const checkOrigin = () => {
      if (origin !== undefined) requireAttachmentOrigin(this.conversationOf(open), origin);
    };
    const replyWorkspace = () => {
      const { projection } = open;
      if (projection?.projectID !== session.projectID) throw stale();
      return projection.worktreePath ?? session.workspace;
    };
    checkOrigin();
    const upload = attachment.path.startsWith(uploadedAttachmentPrefix)
      ? attachment.path.slice(uploadedAttachmentPrefix.length)
      : undefined;
    if (upload === "") throw failure("invalid", "That attachment can't be downloaded.");
    // ADR 0003: an upload downloads from the conversation that shows it; a file a reply names resolves in the open Space.
    const shown =
      upload === undefined ||
      this.conversationOf(open)?.messages.some((message) => message.attachments.some((candidate) => candidate.path === attachment.path));
    if (!shown) throw failure("invalid", "That file isn't in the open Space.");
    let resource: Payload<"assets.createUrl">["resource"];
    if (upload !== undefined) {
      resource = { _tag: "attachment", attachmentId: upload, fileName: attachment.name, mimeType: attachment.mimeType };
    } else if (isTextPreview(previewKind(attachment.name, attachment.mimeType))) {
      // T3's workspace preview excludes text. Its attachment route preserves the original bytes.
      this.requireSelection(open.spaceId, open);
      const cwd = replyWorkspace();
      resource = { _tag: "draft-workspace-file", cwd, path: workspaceDownloadPath(cwd, attachment.path), disposition: "attachment" };
    } else {
      resource = { _tag: "workspace-file", threadId: open.spaceId, path: attachment.path };
    }
    const checkAccess = () => {
      this.requireSelection(open.spaceId, open);
      checkOrigin();
      if (resource._tag === "draft-workspace-file" && replyWorkspace() !== resource.cwd) throw stale();
    };
    const signed = await this.call(session, "assets.createUrl", { resource }, signal);
    checkAccess();
    const data = await this.wire(() => this.http.asset(session.origin, signed.relativeUrl, { signal }));
    if (signal?.aborted) throw this.serviceError(new WireError({ kind: "interrupted" }));
    checkAccess();
    return { name: attachment.name, mimeType: attachment.mimeType, data };
  }

  async respondToRequest(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly requestId: string;
    readonly response: RequestResponse;
    readonly revision?: PendingRequest;
  }): Promise<void> {
    const { session, selection: open } = this.requireOpening(input.spaceId, input.selection);
    const projection = open.projection;
    const matches = projection?.pendingRequests.filter((candidate) => candidate.id === input.requestId) ?? [];
    const request = matches[0];
    if (!projection || !request) throw failure("notFound", "That request was already answered.");
    // ADR 0015: a repeated ID can't say which request it answers.
    if (matches.length > 1) throw ambiguousRequest();
    if (input.revision && !hasSameWireRevision(input.revision, request)) throw changedRequest();
    switch (request.kind) {
      case "approval": {
        const { response } = input;
        if (response.kind !== "choice" || !request.choices.some((choice) => choice.id === response.choiceId)) {
          throw failure("invalid", "That choice isn't offered.");
        }
        await this.dispatch(session, input.spaceId, {
          type: "runtime-request.respond",
          requestId: request.id,
          decision: response.choiceId as NonNullable<Respond["decision"]>,
        });
        return;
      }
      case "question": {
        const answers = requestAnswers(input.response, request);
        if (!answers) throw failure("invalid", "Those answers don't fit the questions.");
        await this.dispatch(session, input.spaceId, {
          type: "runtime-request.respond",
          requestId: request.id,
          answers,
        });
        return;
      }
      case "unsupported":
        throw failure("unavailable", "Answer this one in T3 Code.");
    }
  }

  // Providers and models

  async listModels(): Promise<readonly ModelOption[]> {
    const session = this.requireSession();
    const read = ++session.configRead;
    const checked = session.providerCheckVersion;
    const config = (await this.call(session, "server.getConfig", {})) as unknown as JsonObject;
    if (read > session.appliedConfigRead) {
      session.appliedConfigRead = read;
      // A provider check can finish while this read is out. Keep its newer provider list.
      session.config = session.providerCheckVersion === checked ? config : { ...config, providers: session.config["providers"] };
    }
    if (!this.currentMain(session)) await this.ensureMain(session).catch(() => {});
    this.checkSession(session);
    this.syncWorkflowActivity();
    return modelOptions(session.config).map((entry) => entry.option);
  }

  async checkProviders(): Promise<readonly ProviderStatus[]> {
    const session = this.requireSession();
    const [{ providers }, settings] = await Promise.all([
      this.call(session, "server.refreshProviders", {}),
      this.currentSettings(session),
    ]);
    this.checkSession(session);
    session.providerCheckVersion += 1;
    session.config = { ...session.config, providers };
    return providerStatuses(providers, this.options.providerHomes, settings);
  }

  /**
   * T3's settings as they are now, for the sign-in homes a check names: someone
   * may have changed a provider's home since the last model read. Kept out of
   * `session.config`, whose reads apply in order. Null when they can't be read
   * in a few seconds, so the check names no home rather than an old one.
   */
  private async currentSettings(session: Session): Promise<JsonObject | undefined | null> {
    let timer: ReturnType<typeof runtime.setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = runtime.setTimeout(() => resolve(null), this.options.settingsReadTimeoutMs ?? 5_000);
    });
    const read = this.call(session, "server.getConfig", {}).then(
      (config) => asObject((config as unknown as JsonObject)["settings"]),
      () => null,
    );
    try {
      return await Promise.race([read, late]);
    } finally {
      runtime.clearTimeout(timer);
    }
  }

  async setDefaultModel(model: ModelOption | null): Promise<Bot> {
    const session = this.requireSession();
    return this.editManifest(session, ({ providerInstanceID: _provider, model: _model, ...manifest }) => (
      model ? { ...manifest, providerInstanceID: model.providerInstanceId, model: model.modelId } : manifest
    ));
  }

  // Bot workspace

  async setUpBot(input: { readonly name: string; readonly look: BotLook }): Promise<Bot> {
    const session = this.requireSession();
    const displayName = name(input.name);
    const known = session.manifest;
    return this.editManifest(session, (manifest) => {
      if (known.displayName !== manifest.displayName || !sameLookSource(this.options.platform, known, manifest)) return manifest;
      const edit = prepareLook(input.look, readLook(manifest.raw["look"]), this.options.validateAvatar);
      if (!edit) throw failure("invalid", "That look isn't valid.");
      return { ...manifest, displayName, raw: { ...manifest.raw, ...mergeLook(manifest.raw, edit.look, edit.mirror) } };
    }, async (manifest) => {
      const main = this.currentMain(session);
      if (main) {
        await this.dispatch(session, main, { type: "thread.metadata.update", title: manifest.displayName });
      }
    });
  }

  async renameBot(value: string): Promise<Bot> {
    const session = this.requireSession();
    const displayName = name(value);
    return this.editManifest(session, (manifest) => ({ ...manifest, displayName }));
  }

  async setLook(look: BotLook): Promise<Bot> {
    const session = this.requireSession();
    const known = session.manifest;
    const edit = prepareLook(look, readLook(known.raw["look"]), this.options.validateAvatar);
    if (!edit) throw failure("invalid", "That look isn't valid.");
    return this.editManifest(session, (manifest) => {
      if (!sameLookSource(this.options.platform, known, manifest)) {
        this.sync();
        throw failure("conflict", "The bot's look changed on the host.");
      }
      return { ...manifest, raw: { ...manifest.raw, ...mergeLook(manifest.raw, edit.look, edit.mirror) } };
    });
  }

  async loadBrain(): Promise<BotBrain> {
    const session = this.requireSession();
    await this.refreshManifest(session);
    return this.workspaceFor(session).loadBrain();
  }
  async saveSoul(markdown: string, options?: { readonly expected?: string }): Promise<void> {
    return this.workspaceFor().save("SOUL.md", markdown, options?.expected);
  }
  async saveMemory(markdown: string, options?: { readonly expected?: string }): Promise<void> {
    return this.workspaceFor().save("MEMORY.md", markdown, options?.expected);
  }
  async readSkill(relativePath: string): Promise<string> {
    return this.workspaceFor().readSkill(relativePath);
  }

  async listOutputs(): Promise<readonly OutputFile[]> {
    return this.workspaceFor().listOutputs();
  }
  async downloadOutput(relativePath: string): Promise<DownloadedFile> {
    return this.workspaceFor().downloadOutput(relativePath);
  }
  async listRoutines(): Promise<readonly Routine[]> {
    return this.workspaceFor().listRoutines();
  }
  async createRoutine(input: Parameters<BottoService["createRoutine"]>[0]): Promise<Routine> {
    const session = this.requireSession();
    const model = modelSelection(session);
    if (!model) throw failure("unavailable", "Set up a model before creating a routine.");
    return this.workspaceFor(session).createRoutine(input, model, runtimeMode(session), (title) => this.createThread(session, title));
  }
  async setRoutineEnabled(routineId: string, enabled: boolean): Promise<void> {
    return this.workspaceFor().setRoutineEnabled(routineId, enabled);
  }
  async deleteRoutine(routineId: string): Promise<void> {
    return this.workspaceFor().deleteRoutine(routineId);
  }
  async listWorkflowRoutines(): Promise<readonly WorkflowRoutine[]> {
    const session = this.session;
    return session?.ready ? this.workspaceFor(session).listWorkflowRoutines() : [];
  }
  async proposeWorkflowRoutine(input: Omit<WorkflowRoutineProposal, "id">): Promise<WorkflowRoutineProposal> {
    return this.workspaceFor().proposeWorkflowRoutine(input);
  }
  async turnOnWorkflowRoutine(proposal: WorkflowRoutineProposal): Promise<WorkflowRoutine> {
    return this.workspaceFor().turnOnWorkflowRoutine(proposal);
  }
  async setWorkflowRoutineEnabled(routine: WorkflowRoutine, enabled: boolean): Promise<WorkflowRoutine> {
    return this.workspaceFor().setWorkflowRoutineEnabled(routine, enabled);
  }
  async deleteWorkflowRoutine(routine: WorkflowRoutine): Promise<void> {
    return this.workspaceFor().deleteWorkflowRoutine(routine);
  }
  async listWorkflowRoutineActivity(spaceId: string): Promise<readonly WorkflowRoutineActivity[]> {
    const session = this.session;
    return session?.ready ? this.workspaceFor(session).listWorkflowRoutineActivity(spaceId) : [];
  }
  async answerWorkflowRoutineQuestion(question: WorkflowRoutineQuestion, choice: string): Promise<void> {
    const open = this.requireSession().selection;
    if (!open) throw stale();
    const { session, selection } = this.requireSelection(open.spaceId, open);
    await this.workspaceFor(session).answerWorkflowRoutineQuestion(selection.spaceId, question, choice, () => {
      this.requireSelection(selection.spaceId, selection);
    });
  }

  private workspaceFor(session = this.requireSession()): Workspace {
    return session.workspaceOperations ??= new Workspace(this.options.platform, {
      root: session.workspace,
      projectId: session.projectID,
      environmentId: session.pairing.environmentID,
      hasActiveSpace: (spaceId) => session.shells.has(spaceId),
      workflowsEnabled: () => asObject(session.config["settings"])?.["workflowsEnabled"] === true,
      subscribe: (method, payload) => session.rpc.subscribe(method, payload),
      call: (method, payload) => this.call(session, method, payload),
      mutate: (method, payload) => this.mutate(session, method, payload),
      first: (method, payload) => this.firstStreamValue(session, method, payload),
      read: (path, allowMissing = false) => this.readFile(session, path, allowMissing),
      write: (path, contents) => this.writeFile(session, path, contents),
      asset: async (signedPath) => {
        const data = await this.wire(() => this.http.asset(session.origin, signedPath));
        this.checkSession(session);
        return data;
      },
    });
  }

  private async editManifest(
    session: Session,
    update: (manifest: Manifest) => Manifest,
    afterSave?: (manifest: Manifest) => Promise<void>,
  ): Promise<Bot> {
    await this.queueManifest(session, async () => {
      const previous = await this.readManifestFile(session);
      session.manifest = previous;
      const next = update(previous);
      const instructions = agentsMarkdown(next);
      const workspace = JSON.stringify([session.pairing.environmentID, session.projectID]);
      // A later edit also repairs an interrupted pair of provider instruction writes.
      if (instructions !== agentsMarkdown(previous) || this.unsettledPrompts.has(workspace)) {
        this.unsettledPrompts.add(workspace);
        await this.writeFile(session, "AGENTS.md", instructions);
        await this.writeFile(session, "CLAUDE.md", instructions);
      }
      if (next !== previous || this.unsettledPrompts.has(workspace)) {
        await this.writeFile(session, manifestPath, encodeManifest(next));
      }
      this.checkSession(session);
      this.unsettledPrompts.delete(workspace);
      if (next.raw["look"] !== previous.raw["look"]) session.lookRevision++;
      session.manifest = next;
      this.sync();
      await afterSave?.(next);
    });
    this.checkSession(session);
    return this.bot(session);
  }

  subscribe(listener: (event: BottoEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Establishing a connection

  private async establish(attempt: number, pairAgain: boolean): Promise<void> {
    const { access } = this.options;
    if (access.kind === "remote") {
      return this.start(attempt, access.pairing, access.routes);
    }
    const { credentials } = access;
    const saved = await this.credential(attempt, async () => {
      if (!pairAgain) return readSavedPairing(await credentials.load());
      await credentials.clear();
      return undefined;
    });
    this.check(attempt);
    if (saved) {
      try {
        await this.start(attempt, saved, [access.origin]);
        return;
      } catch (error) {
        // Botto's own engine re-pairs for free, so a refused or foreign pairing is replaced, keeping the bot's workspace.
        if (this.attempt !== attempt || !needsFreshPairing(error)) throw error;
        this.stopConnection();
      }
    }
    const environment = await this.wire(() => this.http.environment(access.origin));
    this.check(attempt);
    const exchange = async (url: string) => {
      const code = pairingCode(url);
      if (!code) throw failure("failed", "Botto's engine didn't give a pairing code.");
      this.check(attempt);
      const token = await this.wire(() => this.http.exchange(access.origin, code, this.options.clientLabel ?? "Botto Desktop"));
      this.check(attempt);
      return token;
    };
    const startup = access.startupPairing?.();
    let accessToken: string;
    try {
      accessToken = await exchange(startup ?? (await access.pair()));
    } catch (error) {
      // The startup link may have expired or been used; a fresh `t3 pair` replaces it.
      if (!startup || this.attempt !== attempt || !spentPairingCode(error)) throw error;
      accessToken = await exchange(await access.pair());
    }
    const workspaceRoot = saved?.workspaceRoot ?? this.options.workspaceRoot;
    await this.start(attempt, {
      environmentID: environment.environmentId,
      label: environment.label,
      accessToken,
      ...(saved?.environmentID === environment.environmentId && saved.projectID ? { projectID: saved.projectID } : {}),
      ...(workspaceRoot ? { workspaceRoot } : {}),
    }, [access.origin]);
  }

  private async openRoute(attempt: number, pairing: SavedPairing, origin: string, timeoutMs: number) {
    // The token goes out only once the engine has answered as the paired environment.
    const environment = await this.wire(() => this.http.environment(origin, { timeoutMs }));
    if (environment.environmentId !== pairing.environmentID) throw new DifferentEnvironment();
    this.check(attempt);
    const ticket = await this.wire(() => this.http.socketTicket(origin, pairing.accessToken));
    this.check(attempt);
    const rpc = new RpcClient(await this.wire(() => this.open(origin, ticket)));
    try {
      this.check(attempt);
      const config = (await this.wire(() => rpc.call("server.getConfig", {}))) as unknown as JsonObject;
      if (text(asObject(config["environment"])?.["environmentId"]) !== pairing.environmentID) throw new DifferentEnvironment();
      this.check(attempt);
      const projects = await this.wire(() => this.http.projects(origin, pairing.accessToken));
      this.check(attempt);
      return { rpc, environment, origin, config, projects };
    } catch (error) {
      rpc.close();
      throw error;
    }
  }

  /** Try only the read-only handshake on alternate routes. Workspace writes begin after this returns. */
  private async reach(attempt: number, pairing: SavedPairing, routes: readonly string[]) {
    if (routes.length === 0) throw new PairAgain();
    const failures: string[] = [];
    for (const [index, origin] of routes.entries()) {
      this.check(attempt);
      try {
        const timeoutMs = routeProbeTimeout(origin, index === routes.length - 1);
        return await this.openRoute(attempt, pairing, origin, timeoutMs);
      } catch (error) {
        if (this.options.access.kind === "local") throw error;
        if (WireError.is(underlying(error), "credentialRefused")) throw new PairAgain();
        this.check(attempt);
        if (routes.length === 1) throw error;
        failures.push(`${parseAddress(origin)?.origin ?? "Route"}: ${reason(error)}`);
      }
    }
    throw failure("disconnected", failures.join("\n"));
  }

  private async start(attempt: number, pairing: SavedPairing, routes: readonly string[]): Promise<void> {
    const { rpc, environment, origin, config, projects } = await this.reach(attempt, pairing, routes);
    const wanted = this.wantedSpaceId;
    try {
      this.check(attempt);
      const project = await this.resolveProject(rpc, attempt, projects as unknown as JsonObject[], pairing);
      const projectID = text(project["id"]);
      const workspace = text(project["workspaceRoot"]);
      if (!projectID || !workspace) throw failure("failed", "Botto's engine returned an invalid bot project.");
      const session = new Session(
        this.options.platform, rpc,
        origin,
        { ...pairing, label: environment.label, projectID, workspaceRoot: workspace },
        projectID,
        workspace,
        project,
        config,
      );
      if (this.options.platform.deepEqual(this.lastSpaceWorkspace, [pairing.environmentID, projectID, workspace])) {
        for (const space of this.lastSpaces) if (space.icon) session.icons.set(space.id, space.icon);
      }
      this.session = session;
      rpc.onClose((error) => this.connectionLost(session, error));
      await this.subscribeShell(session);
      this.check(attempt);
      await this.bootstrap(session);
      await this.refreshArchive(session).catch(() => {});
      await this.ensureLook(session);
      // A host that can't hold a Main Space yet (no model, a refused command) still connects.
      await this.ensureMain(session).catch(() => {});
      this.check(attempt);
      // The steps above swallow their errors, so a session that ended meanwhile stops here, keeping its Space wanted.
      this.requireAlive(session);
      if (wanted && !this.listed(session, wanted) && !session.pins.hasArchive) {
        // A failed archive read cannot tell us whether the Space was removed or moved to the archive.
        await this.refreshArchive(session).catch(() => {});
        this.check(attempt);
        this.requireAlive(session);
      }
      if (wanted && this.listed(session, wanted)) {
        // A Space that fails to open is retired (and forgotten) in `attach`; a lost session keeps it wanted.
        await this.attach(session, wanted, ++this.openAttempt).catch(() => {});
      } else if (session.pins.hasArchive) {
        this.wantedSpaceId = undefined;
      }
      this.check(attempt);
      // A session that already ended doesn't save its pairing (its project may be gone).
      this.requireAlive(session);
      const access = this.options.access;
      if (access.kind === "local") {
        const saved = JSON.stringify(session.pairing);
        await this.credential(attempt, () => access.credentials.save(saved).catch(() => {}));
      }
      this.check(attempt);
      if (this.session !== session) throw session.failure ?? new WireError({ kind: "closed" });
      if (session.failure) throw session.failure;
      // Ready and connected together, after the last step that can wait.
      session.ready = true;
      this.clearReconnect();
      this.connectedAt = this.now().getTime();
      // A phone may still use a link minted before the connection dropped.
      if (this.phoneWatch.waiting) {
        this.watchAccess(session);
        this.scheduleAccessRelease();
      }
      this.setConnection({ state: "connected" });
      if (this.session === session) void this.refreshSpaceIcons(session);
      if (this.session === session) void this.oneOffModelCalls.sweep(this.oneOffHost(session),
        () => this.firstStreamValue(session, "orchestration.subscribeShell", { requestCompletionMarker: true }),
        session.iconSweep.signal).catch(() => {});
      if (this.session === session && this.options.notifications) {
        session.activity = {
          scope: { environmentID: session.pairing.environmentID, projectID: session.projectID },
          shells: session.shells,
          subscribeThread: (spaceId) => {
            if (this.session !== session || !session.shells.has(spaceId)) return undefined;
            return this.threadStream(session, spaceId);
          },
        };
        this.options.notifications.onSpaceActivity(session.activity);
      }
    } catch (error) {
      if (this.session?.rpc === rpc) this.stopConnection();
      // A failed connection never takes ownership of the previous Space selection.
      if (this.attempt === attempt) this.wantedSpaceId = wanted;
      rpc.close();
      throw error;
    }
  }

  private async resolveProject(rpc: RpcClient, attempt: number, projects: readonly JsonObject[], pairing: SavedPairing): Promise<JsonObject> {
    const available = projects.filter((project) => project["deletedAt"] == null);
    if (pairing.projectID) {
      const project = available.find((candidate) => candidate["id"] === pairing.projectID);
      if (!project || (pairing.workspaceRoot && project["workspaceRoot"] !== pairing.workspaceRoot)) {
        throw new WorkspaceGone("Botto's saved workspace changed. Pair again to open it.");
      }
      return project;
    }
    const root = pairing.workspaceRoot;
    const byRoot = root ? available.find((candidate) => candidate["workspaceRoot"] === root) : undefined;
    if (byRoot) return byRoot;
    const projectID = stableID(`botto-main-project:${pairing.environmentID}`);
    const known = available.find((candidate) => candidate["id"] === projectID);
    if (known) return known;
    const create = async (id: string, commandId: string, workspaceRoot: string) => {
      const project = await this.wire(() =>
        rpc.call("projects.mutate", {
          type: "project.create",
          commandId,
          projectId: id,
          title: defaultManifest.displayName,
          workspaceRoot,
          createWorkspaceRootIfMissing: true,
        }),
      );
      this.check(attempt);
      return project as unknown as JsonObject;
    };
    const project = await create(projectID, stableID(`botto-main-project-create:${pairing.environmentID}`), root ?? defaultWorkspaceRoot);
    if (project["deletedAt"] == null) return project;
    // A fresh pairing can recover a removed project. T3 keeps one live project per workspace root.
    const previousRoot = text(project["workspaceRoot"]);
    if (project["id"] !== projectID || !previousRoot) throw failure("failed", "Botto's engine returned an invalid bot project.");
    const replacement = available.find((candidate) => candidate["workspaceRoot"] === previousRoot);
    if (replacement) return replacement;
    const id = operationID(this.options.platform);
    const created = await create(id, operationID(this.options.platform), previousRoot);
    if (created["deletedAt"] != null || created["id"] !== id) throw failure("failed", "Botto's engine returned an invalid bot project.");
    return created;
  }

  /** Reads the bot's manifest, writing a new bot's first one. */
  private async bootstrap(session: Session): Promise<void> {
    const source = await this.readFile(session, manifestPath, true);
    if (source === undefined) {
      await this.writeFile(session, manifestPath, encodeManifest(defaultManifest));
    } else {
      session.manifest = readManifest(source) ?? failureOf("failed", "The bot's bot.json can't be read.");
    }
    await this.workspaceFor(session).bootstrapBrain(session.manifest);
  }

  private async subscribeShell(session: Session): Promise<void> {
    const stream = session.rpc.subscribe("orchestration.subscribeShell", { requestCompletionMarker: true });
    session.shell = stream;
    let sawSnapshot = false;
    const synchronized = deferred<void>();
    void (async () => {
      try {
        for await (const item of stream) {
          if (this.session !== session) return;
          if (item.kind === "snapshot" && item.resolvedRepositoryIdentityRoots == null) sawSnapshot = true;
          if (item.kind === "synchronized") {
            if (!sawSnapshot) throw failure("failed", "Botto's engine sent its Spaces out of order.");
            synchronized.resolve();
          }
          this.applyShell(session, item);
        }
        throw new WireError({ kind: "closed" });
      } catch (error) {
        synchronized.reject(error);
        if (this.session !== session) return;
        session.failure = error instanceof Error ? error : new Error(String(error));
        if (session.ready) this.connectionLost(session, error);
      }
    })();
    await this.within(synchronized.promise);
  }

  private applyShell(session: Session, item: ShellStreamItem): void {
    let changed = false;
    let waitingForSetup = false;
    switch (item.kind) {
      case "snapshot": {
        const { snapshot } = item;
        // The stream isn't validated at runtime, so a malformed snapshot still reads as one without the bot's project.
        const project = (snapshot?.projects ?? []).map(asObject).find((candidate) => candidate?.["id"] === session.projectID);
        if (item.resolvedRepositoryIdentityRoots == null) {
          if (!project) throw new WorkspaceGone();
          index(session, session.shells, snapshot?.threads);
          session.pins.resetActive(objects(snapshot?.threads));
          if (!session.pins.hasArchive) index(session, session.archived, snapshot?.archivedThreads);
          changed = true;
        }
        if (project) {
          if (project["workspaceRoot"] !== session.workspace) throw new WorkspaceGone();
          session.project = project;
        }
        break;
      }
      case "thread.updated": {
        const shell = asObject(item.thread);
        const id = text(shell?.["id"]);
        if (!shell || !id) return;
        session.pins.update(shell, item.sequence);
        if (shell["projectId"] !== session.projectID) {
          // A thread moved to another project leaves this one's Spaces.
          changed = session.shells.delete(id) || session.archived.delete(id);
          break;
        }
        if (spaceShellVisibility(shell) === "hidden") {
          const active = session.shells.delete(id);
          const archived = session.archived.delete(id);
          changed = active || archived;
        } else {
          waitingForSetup = session.ready && !session.manifestRefresh && this.needsBotSetup(session);
          if (shell["archivedAt"] == null) {
            session.shells.set(id, shell);
            session.archived.delete(id);
          } else {
            session.archived.set(id, shell);
            session.shells.delete(id);
          }
          changed = true;
        }
        break;
      }
      case "thread.removed": {
        const id = text(item.threadId);
        if (!id) return;
        session.pins.remove(id, item.location, item.sequence);
        if (item.location === "archive") {
          changed = session.archived.delete(id);
        } else {
          changed = session.shells.delete(id);
          // Even during connection, a pin leaving the active list can be on its way into the archive.
          void this.refreshArchive(session).catch(() => {});
        }
        break;
      }
      case "project.updated": {
        const project = asObject(item.project);
        if (project?.["id"] !== session.projectID) return;
        if (project["workspaceRoot"] !== session.workspace) throw new WorkspaceGone();
        session.project = project;
        changed = true;
        break;
      }
      case "project.removed":
        if (item.projectId === session.projectID) throw new WorkspaceGone();
        return;
      case "snapshot-required":
        throw failure("failed", "Botto's engine asked Botto to reload its Spaces.");
      default:
        return;
    }
    if (!changed) return;
    for (const heard of session.spacesHeard) heard();
    // A Main Space change or first-run rename can be another Botto's edit to bot.json.
    if (session.ready && !session.manifestRefresh && (!this.currentMain(session) || waitingForSetup)) {
      session.manifestRefresh = true;
      void this.refreshManifest(session)
        .catch(() => {})
        .finally(() => (session.manifestRefresh = false));
    }
    this.retireUnlistedSpace(session);
    if (session.ready) {
      if (session.activity) this.options.notifications?.onSpaceActivity(session.activity);
      this.sync();
    }
  }

  private async refreshArchive(session: Session): Promise<void> {
    const snapshot = (await this.call(session, "orchestration.getArchivedShellSnapshot", {})) as unknown as JsonObject;
    const sequence = snapshot["snapshotSequence"];
    if (typeof sequence !== "number" || !Array.isArray(snapshot["threads"])) {
      throw failure("failed", "Botto's engine sent an invalid archive.");
    }
    if (!session.pins.readArchive(sequence, objects(snapshot["threads"]))) return;
    index(session, session.archived, snapshot["threads"]);
    // A pin waiting to see its key may see it here: on a Space archived just after T3 took the pin.
    for (const heard of session.spacesHeard) heard();
    this.retireUnlistedSpace(session);
    if (session.ready) this.sync();
  }

  private retireUnlistedSpace(session: Session): void {
    const open = session.selection;
    // ADR 0015: a Space missing from the directory loses live access, including while connecting.
    // It stays wanted, so it reopens if the next connection lists it again.
    if (open && !this.listed(session, open.spaceId)) this.retire(session, open, { keep: true });
  }

  // The Main Space

  private needsBotSetup(session: Session, manifest = session.manifest): boolean {
    return manifest.displayName === defaultManifest.displayName && !readLook(manifest.raw["look"]) && !asObject(manifest.raw["avatar"])
      && !this.spaces(session).some((space) => space.hasMessages);
  }

  private currentMain(session: Session): string | undefined {
    const id = session.manifest.mainThreadID;
    return id && session.shells.has(id) ? id : undefined;
  }

  /** Adopts the bot's Main Space, or creates one named after the bot. Its name is the person's from then on. */
  private ensureMain(session: Session): Promise<void> {
    return this.queueManifest(session, async () => {
      let manifest = await this.readManifestFile(session);
      const savedID = manifest.mainThreadID;
      if (savedID && (await this.mainExists(session, savedID))) {
        session.manifest = manifest;
        if (!session.shells.has(savedID)) await this.refreshArchive(session);
        if (!session.shells.has(savedID) && !session.archived.has(savedID)) {
          throw failure("failed", "The Main Space is still syncing. Try again.");
        }
        await this.restoreMain(session, savedID);
        if (session.ready) this.sync();
        return;
      }
      // T3 reserves a thread ID on create, so two clients repairing the same anchor target one thread.
      const generation = savedID ? `replacement:${savedID}` : "initial";
      const id = stableID(`botto-main:${session.projectID}:${generation}`);
      if (!session.shells.has(id) && !session.archived.has(id)) {
        if (modelSelection(session, false) === undefined) return;
        const title = manifest.displayName.trim() || defaultManifest.displayName;
        try {
          await this.createThread(session, title, id);
        } catch (error) {
          const cause = underlying(error);
          if (WireError.is(cause, "remote") && cause.message === `Thread ${id} already exists. Use a new thread id.`) {
            if (await this.mainExists(session, id)) throw failure("failed", "The Main Space is still syncing. Try again.");
            throw failure(
              "failed",
              "Botto's engine has reserved the Main Space's replacement ID. Set mainThreadID in the bot's bot.json to an active Space's ID, then reopen Botto.",
            );
          }
          throw error;
        }
      }
      manifest = await this.readManifestFile(session);
      if (manifest.mainThreadID !== savedID && manifest.mainThreadID !== id) {
        // Another Botto chose the Main Space meanwhile; adopt its choice.
        session.manifest = manifest;
        if (session.ready) this.sync();
        return;
      }
      manifest = { ...manifest, mainThreadID: id };
      await this.restoreMain(session, id);
      await this.writeFile(session, manifestPath, encodeManifest(manifest));
      session.manifest = manifest;
      if (session.ready) this.sync();
    });
  }

  private async mainExists(session: Session, id: string): Promise<boolean> {
    const rows = asObject(await this.call(session, "orchestration.getThreadLinkMetadata", { threadIds: [id] }));
    if (!rows) throw failure("failed", "Botto's engine sent an invalid reply.");
    const row = asObject(rows[id]);
    if (!row) return false;
    if (row["projectId"] !== session.projectID) throw failure("failed", "The Main Space belongs to another project.");
    return true;
  }

  /** The anchor stays live, and never keeps the `#general` earlier builds gave it. */
  private async restoreMain(session: Session, id: string): Promise<void> {
    const archived = session.archived.get(id);
    if (!session.shells.has(id) && archived) {
      await this.dispatch(session, id, { type: "thread.unarchive" });
      session.archived.delete(id);
      session.shells.set(id, { ...archived, archivedAt: null });
    }
    if (session.shells.get(id)?.["title"] === "#general") {
      const title = name(session.manifest.displayName);
      await this.dispatch(session, id, { type: "thread.metadata.update", title });
      const shell = session.shells.get(id);
      if (shell) session.shells.set(id, { ...shell, title });
    }
  }

  /** Reads bot.json again, after the work already queued on it. */
  private async refreshManifest(session: Session): Promise<void> {
    await this.queueManifest(session, async () => {
      const manifest = await this.readManifestFile(session);
      if (this.options.platform.deepEqual(manifest, session.manifest)) return;
      session.manifest = manifest;
      if (session.ready) this.sync();
    });
    await this.ensureLook(session);
  }

  private async ensureLook(session: Session): Promise<void> {
    const source = session.manifest;
    if (session.attemptedLookMigration || session.look || this.needsBotSetup(session)) return;
    session.attemptedLookMigration = true;
    try {
      const look = migrateLook(source.raw["avatar"], this.options.validateAvatar) ?? rollLook();
      const mirror = mirrorV1(look, look.definition!);
      await this.editManifest(session, (fresh) => {
        if (fresh.displayName !== source.displayName || !this.options.platform.deepEqual(fresh.raw["avatar"], source.raw["avatar"]) ||
            readLook(fresh.raw["look"]) || this.needsBotSetup(session, fresh)) return fresh;
        return { ...fresh, raw: { ...fresh.raw, ...mergeLook(fresh.raw, look, mirror) } };
      });
    } catch {
      this.checkSession(session);
      // A write may have reached the host. Read it back without starting another migration.
      await this.queueManifest(session, async () => {
        session.manifest = await this.readManifestFile(session);
        if (session.ready) this.sync();
      });
    }
  }

  private queueManifest(session: Session, work: () => Promise<void>): Promise<void> {
    const run = session.manifestTail.then(work, work);
    session.manifestTail = run.catch(() => {});
    return run;
  }

  private async readManifestFile(session: Session): Promise<Manifest> {
    const source = await this.readFile(session, manifestPath, false);
    return (source !== undefined ? readManifest(source) : undefined) ?? failureOf("failed", "The bot's bot.json can't be read.");
  }

  // Selection

  private async attach(session: Session, spaceId: string, attempt: number, reopenedAt?: number): Promise<Selection> {
    this.closeSelection(session);
    const selection = new Selection(operationID(this.options.platform), spaceId, reopenedAt);
    session.selection = selection;
    this.wantedSpaceId = spaceId;
    try {
      await this.subscribeThread(session, selection);
      if (this.session !== session || this.openAttempt !== attempt) throw stale();
      // The engine ended it right after it synchronized, and `streamEnded` has dealt with it.
      if (session.selection !== selection) throw failure("failed", "Botto's engine closed that Space.");
      return selection;
    } catch (error) {
      // The Space shown before was retired when this one began opening, so windows hear that nothing is open.
      this.retire(session, selection);
      selection.subscription?.close();
      if (this.openAttempt !== attempt || this.session !== session) throw stale();
      throw this.serviceError(error);
    }
  }

  /**
   * The engine ended the open Space's stream after it synchronized. Once the service is ready it reopens
   * once in place; otherwise, or if the reopened stream also ends soon after, the Space is retired.
   */
  private streamEnded(session: Session, selection: Selection): void {
    const now = this.now().getTime();
    const reopen = session.ready && (selection.reopenedAt === undefined || now - selection.reopenedAt >= steadyConnectionMs);
    if (!reopen) return this.retire(session, selection);
    void this.attach(session, selection.spaceId, ++this.openAttempt, now)
      .then(() => this.sync())
      .catch(() => {});
  }

  /**
   * The one way an open Space closes on its own. Unless `keep`, it is forgotten, so no reconnect reopens it.
   * Windows hear that nothing is open once the service is ready.
   */
  private retire(session: Session, selection: Selection, options?: { readonly keep?: boolean }): void {
    // A session that ended keeps its Space wanted, so the next connection reopens it.
    if (this.session !== session || session.selection !== selection) return;
    this.closeSelection(session);
    if (options?.keep) this.wantedSpaceId = selection.spaceId;
    else if (this.wantedSpaceId === selection.spaceId) this.wantedSpaceId = undefined;
    if (session.ready) this.sync();
  }

  private closeSelection(session: Session): void {
    const selection = session.selection;
    if (!selection) return;
    session.selection = undefined;
    selection.subscription?.close();
    selection.stopWorkflowActivity?.();
    for (const [path, upload] of session.uploads) if (upload.selection === selection) session.uploads.delete(path);
  }

  private threadStream(session: Session, spaceId: string): Subscription<Reply<"orchestration.subscribeThread">> {
    return session.rpc.subscribe("orchestration.subscribeThread", {
      threadId: spaceId,
      requestCompletionMarker: true,
      acceptBoundedSnapshot: session.config["threadSnapshotPagination"] === true,
    });
  }

  private async subscribeThread(session: Session, selection: Selection): Promise<void> {
    const stream = this.threadStream(session, selection.spaceId);
    selection.subscription = stream;
    const synchronized = deferred<void>();
    void (async () => {
      try {
        for await (const raw of stream) {
          if (this.session !== session || session.selection !== selection) return;
          const item = raw as ThreadStreamItem;
          switch (item.kind) {
            case "snapshot": {
              const projection = new ThreadProjection(
                asObject(item.projection) ?? {},
                typeof item.snapshotSequence === "number" ? item.snapshotSequence : 0,
                item.hasMoreHistory === true,
              );
              if (projection.threadID !== selection.spaceId) throw failure("failed", "Botto's engine opened another Space.");
              selection.projection = projection;
              this.conversationChanged(session, selection);
              break;
            }
            case "synchronized":
              if (!selection.projection) throw failure("failed", "Botto's engine sent a Space out of order.");
              selection.synchronized = true;
              synchronized.resolve();
              break;
            case "event": {
              const { sequence } = item;
              const event = asObject(item.event);
              if (typeof sequence !== "number" || !selection.projection || !event) {
                throw failure("failed", "Botto's engine sent a Space out of order.");
              }
              if (selection.projection.apply(event, sequence, selection.synchronized)) this.conversationChanged(session, selection);
              break;
            }
            default:
              break;
          }
        }
        throw new WireError({ kind: "closed" });
      } catch (error) {
        synchronized.reject(error);
        // Closing locally clears ownership first, so anything that gets here ended on the engine's side.
        if (this.session !== session || session.selection !== selection) return;
        // A lost socket has already ended the session (its close listeners run before any stream's catch),
        // so this is the engine ending this one Space, and the connection stays up. Before it synchronized,
        // the rejection above reaches `attach`, which retires it.
        if (selection.synchronized) this.streamEnded(session, selection);
      }
    })();
    await this.within(synchronized.promise);
  }

  private conversationChanged(session: Session, selection: Selection): void {
    const conversation = this.conversationOf(selection);
    if (conversation) {
      const latest = [...conversation.messages].reverse().find((message) => message.role !== "tool" && message.role !== "failure" && message.text.trim());
      if (latest) session.previews.set(selection.spaceId, latest.text.trim().split("\n")[0]?.slice(0, 200) ?? "");
    }
    if (session.ready && selection.synchronized) this.sync();
  }

  private conversationOf(selection: Selection | undefined): Conversation | null {
    if (!selection?.projection) return null;
    const visitMark = selection.projection.visitMark();
    return {
      ...selection.projection.conversation(),
      spaceId: selection.spaceId,
      selection: selection.token,
      ...(visitMark === undefined ? {} : { visitMark }),
    };
  }

  // Commands

  private async createThread(session: Session, title: string | undefined, threadID?: string): Promise<string> {
    const commandId = operationID(this.options.platform);
    const id = threadID ?? stableID(`botto-channel:${commandId}`);
    const model = modelSelection(session);
    if (model === undefined) throw failure("unavailable", "Set up a model before starting a Space.");
    const runtime = runtimeMode(session);
    await this.dispatch(
      session,
      id,
      {
        type: "thread.create",
        createdBy: "user",
        creationSource: "mobile",
        projectId: session.projectID,
        title: title ?? untitledWireTitle,
        titleRenamed: title !== undefined,
        modelSelection: model,
        runtimeMode: runtime,
        interactionMode: "default",
        branch: null,
        worktreePath: null,
      },
      commandId,
    );
    if (!session.shells.has(id)) {
      // Dated now, so a new Space takes its place by creation before the engine's own shell arrives.
      const now = this.now().toISOString();
      session.shells.set(id, {
        id,
        projectId: session.projectID,
        title: title ?? untitledWireTitle,
        status: "idle",
        modelSelection: model as JsonObject,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (session.ready) this.sync();
    return id;
  }

  private async spaceCommand(spaceId: string, command: DistributiveOmit<Command, "commandId" | "threadId">): Promise<void> {
    const session = this.requireSession();
    this.requireListed(session, spaceId);
    await this.dispatch(session, spaceId, command);
  }

  /** As in T3's own clients, opening sets `opened`, which the host counts by its own clock; a visit to an open Space only moves the watermark. */
  private visit(session: Session, spaceId: string, through: string | undefined, opened: boolean): Promise<void> {
    return this.dispatch(session, spaceId, {
      type: "thread.visit",
      visitedAt: through ?? this.now().toISOString(),
      ...(opened ? { opened: true } : {}),
    });
  }

  /** Dispatches one orchestration command. Past this point a lost reply is `uncertain` (ADR 0005). */
  private async dispatch(
    session: Session,
    threadId: string,
    command: DistributiveOmit<Command, "commandId" | "threadId">,
    commandId = operationID(this.options.platform),
  ): Promise<void> {
    const reply = asObject(await this.mutate(session, "orchestration.dispatchCommand", { ...command, commandId, threadId } as Command));
    const sequence = reply?.["sequence"];
    if (typeof sequence !== "number" || !Number.isInteger(sequence) || sequence < 0) throw uncertain();
  }

  private async mutate<M extends Method>(session: Session, method: M, payload: Payload<M>): Promise<Reply<M>> {
    this.checkSession(session);
    try {
      return await session.rpc.call(method, payload);
    } catch (error) {
      if (WireError.is(error, "remote")) throw this.serviceError(error);
      throw uncertain();
    }
  }

  private async call<M extends Method>(
    session: Session, method: M, payload: Payload<M>, signal?: RequestSignal,
  ): Promise<Reply<M>> {
    this.checkSession(session);
    const reply = await this.wire(() => session.rpc.call(method, payload, signal));
    this.checkSession(session);
    return reply;
  }

  private async firstStreamValue<M extends Method>(session: Session, method: M, payload: Payload<M>): Promise<Reply<M>> {
    this.checkSession(session);
    const stream = session.rpc.subscribe(method, payload);
    try {
      const first = await this.wire(() => this.within(stream[Symbol.asyncIterator]().next()));
      this.checkSession(session);
      if (first.done) throw failure("failed", "The engine closed the stream without a snapshot.");
      return first.value;
    } finally {
      stream.close();
    }
  }

  private async readFile(session: Session, path: string, allowMissing: boolean): Promise<string | undefined> {
    const reply = asObject(
      await this.call(session, "projects.readFile", { cwd: session.workspace, relativePath: path, allowMissing }),
    );
    if (allowMissing && reply?.["exists"] === false) return undefined;
    const contents = text(reply?.["contents"]);
    if (reply?.["truncated"] === true || contents === undefined) throw failure("failed", `Botto couldn't read ${path}.`);
    return contents;
  }

  private async writeFile(session: Session, path: string, contents: string): Promise<void> {
    const reply = asObject(
      await this.mutate(session, "projects.writeFile", { cwd: session.workspace, relativePath: path, contents }),
    );
    if (reply?.["relativePath"] !== path) throw uncertain();
  }

  private async queueIconWrite(session: Session, write: () => Promise<void>): Promise<void> {
    const pending = session.iconWrites.then(write, write);
    session.iconWrites = pending;
    await pending;
  }

  private oneOffHost(session: Session) {
    return { rpc: session.rpc, projectId: session.projectID, config: session.config };
  }

  private async drawSpaceIcon(
    session: Session, id: string, created?: { readonly title?: string; readonly firstMessage?: string }, description?: string,
    stagedColor?: SpaceIcon["color"],
  ): Promise<void> {
    this.checkSession(session);
    const shell = this.listed(session, id);
    if (!shell) throw failure("notFound", "This Space is no longer available.");
    if (id === session.manifest.mainThreadID) throw failure("invalid", "The Main Space uses the bot's face.");
    if (session.drawingIcons.has(id)) throw failure("conflict", "An icon is already being drawn for this Space.");
    session.drawingIcons.add(id);
    try {
      this.sync();
      const choicePath = spaceIconPath(id);
      const generatedPath = spaceIconPath(id, true);
      const original = (await this.readFile(session, choicePath, true))?.split("\n", 1)[0];
      const choice = decodeSpaceIcon(original);
      if (created && (choice !== undefined || await this.readFile(session, generatedPath, true) !== undefined)) return;
      const model = readModelRef(shell["modelSelection"]) ?? readModelRef(modelSelection(session, false));
      const title = created?.title ?? text(shell["title"]) ?? untitledWireTitle;
      let firstMessage = created?.firstMessage;
      if (!created) {
        const projection = await this.call(session, "orchestration.getThreadProjection",
          { threadId: id } as Payload<"orchestration.getThreadProjection">);
        firstMessage = text(objects(projection.messages).find((message) => message["role"] === "user")?.["text"]);
      }
      const host = this.oneOffHost(session);
      const svg = await this.oneOffModelCalls.run({
        ...host, parentThreadId: id, ...(model ? { model } : {}),
      }, spaceIconPrompt(title, firstMessage, description));
      const clean = readSpaceIcon({
        svg, color: stagedColor ?? choice?.color ?? session.icons.get(id)?.color ?? derivedTileColor(id).hex,
        origin: "auto", prompt: description,
      });
      if (!clean) throw failure("invalid", "The drawing could not be used as a Space icon.");
      await this.queueIconWrite(session, async () => {
        this.checkSession(session);
        this.requireListed(session, id);
        const current = (await this.readFile(session, choicePath, true))?.split("\n", 1)[0];
        if (created) {
          // A generated image has its own path. A glyph or first-letter choice remains authoritative.
          if (decodeSpaceIcon(current) !== undefined) return;
          await this.writeFile(session, generatedPath, JSON.stringify(clean) + "\n");
          const latest = decodeSpaceIcon(await this.readFile(session, choicePath, true));
          this.publishSpaceIcons(session, [[id, latest === undefined ? clean : latest ?? undefined]]);
        } else {
          if (current !== original) throw failure("conflict", "Someone changed this Space's icon while it was being drawn.");
          await this.writeFile(session, choicePath, JSON.stringify(clean) + "\n");
          this.publishSpaceIcons(session, [[id, clean]]);
        }
      });
    } catch (error) {
      if (BottoServiceError.is(error, "uncertain")) throw error;
      this.checkSession(session);
      if (error instanceof OneOffModelCallError && error.code === "providerUnavailable") {
        throw failure("unavailable", error.message);
      }
      throw this.serviceError(error);
    } finally {
      session.drawingIcons.delete(id);
      if (this.session === session) this.sync();
    }
  }

  private async refreshSpaceIcons(session: Session): Promise<void> {
    try {
      const writes = session.iconWrites;
      await writes.catch(() => {});
      const ids = [...session.shells.keys(), ...session.archived.keys()]
        .filter((id) => id !== session.manifest.mainThreadID && this.listed(session, id));
      if (ids.length === 0) return;
      const directory = await this.call(session, "projects.listEntries", { cwd: session.workspace, directoryPath: spaceIconDirectory })
        .catch(() => undefined);
      const paths = new Set(directory?.entries.filter((entry) => entry.kind === "file").map((entry) => entry.path));
      const changes: [string, SpaceIcon | undefined][] = [];
      for (const id of new Set(ids)) {
        const path = spaceIconPath(id);
        const automatic = spaceIconPath(id, true);
        if (!directory?.truncated && !paths.has(path) && !paths.has(automatic) && !session.icons.has(id)) continue;
        try {
          const choice = decodeSpaceIcon(await this.readFile(session, path, true));
          const icon = choice === undefined
            ? decodeSpaceIcon(await this.readFile(session, automatic, true))
            : choice;
          changes.push([id, icon ?? undefined]);
        } catch {
          // A failed read cannot establish that an icon disappeared.
        }
      }
      if (writes === session.iconWrites) this.publishSpaceIcons(session, changes);
    } catch {
      // A background icon refresh cannot end the connection.
    } finally {
      if (this.session === session && session.ready) {
        session.iconRefresh = runtime.setTimeout(() => void this.refreshSpaceIcons(session), 5000);
      }
    }
  }

  private publishSpaceIcons(session: Session, values: readonly (readonly [string, SpaceIcon | undefined])[]): void {
    if (this.session !== session || !session.ready) return;
    const events: BottoEvent[] = [];
    for (const [spaceId, icon] of values) {
      if (spaceId === session.manifest.mainThreadID || !this.listed(session, spaceId)
        || this.options.platform.deepEqual(session.icons.get(spaceId), icon)) continue;
      if (icon) session.icons.set(spaceId, icon);
      else session.icons.delete(spaceId);
      events.push({ type: "spaceIconChanged", spaceId, icon: icon ?? null });
    }
    if (!events.length) return;
    this.sync();
    for (const event of events) for (const listener of this.listeners) {
      if (this.session !== session) return;
      listener(event);
    }
  }

  // Connection state

  private connectionLost(session: Session, error: unknown): void {
    if (this.session !== session) return;
    const attempt = this.attempt;
    const wasReady = session.ready;
    session.failure ??= error instanceof Error ? error : new Error(String(error));
    this.stopConnection();
    this.setConnection({ state: "disconnected", reason: reason(error) });
    if (!wasReady || !shouldRetry(error, this.options.access.kind)) return;
    // A dropped connection starts the backoff over, as BottoCore does. An error the engine reports soon
    // after a reconnect keeps backing off instead, so a failure that repeats on every reconnect ends.
    const steady = isDrop(error) || this.now().getTime() - this.connectedAt >= steadyConnectionMs;
    this.scheduleReconnect(attempt, steady ? 0 : this.reconnectStep + 1);
  }

  private scheduleReconnect(attempt: number, step: number): void {
    const delay = this.reconnectDelaysMs[step];
    if (delay === undefined || this.attempt !== attempt) return;
    this.clearReconnect();
    this.reconnectStep = step;
    this.reconnectTimer = runtime.setTimeout(() => {
      this.reconnectTimer = undefined;
      if (this.attempt !== attempt) return;
      this.setConnection({ state: "connecting" });
      void this.begin(attempt, false, step + 1).catch(() => {});
    }, delay);
  }

  private clearReconnect(): void {
    runtime.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  /** Closes the current connection without saying so; callers set the state. */
  private stopConnection(): void {
    this.clearReconnect();
    runtime.clearTimeout(this.accessWatchTimer);
    this.accessWatchTimer = undefined;
    this.accessWatch?.stop();
    this.accessWatch = undefined;
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    session.ready = false;
    runtime.clearTimeout(session.iconRefresh);
    session.pinWaitEnds?.();
    session.iconSweep.abort();
    if (session.activity) this.options.notifications?.onSpaceActivity(undefined);
    if (session.selection) this.wantedSpaceId = session.selection.spaceId;
    this.closeSelection(session);
    session.shell?.close();
    session.rpc.close();
  }

  private setConnection(connection: Connection): void {
    this.connection = connection;
    this.sync();
  }

  private current(): ServiceSnapshot {
    const session = this.session?.ready ? this.session : undefined;
    if (!session) {
      // While the connection is down the window keeps the last Spaces it saw, without live access to any.
      return {
        engine: this.options.engine?.engine ?? externalEngine,
        connection: this.connection,
        spaces: this.lastSpaces,
        ...(this.lastBot ? { bot: this.lastBot } : {}),
      };
    }
    const conversation = this.conversationOf(session.selection?.synchronized ? session.selection : undefined);
    const selected = session.selection?.synchronized ? session.selection.spaceId : undefined;
    this.lastSpaces = this.spaces(session);
    this.lastSpaceWorkspace = [session.pairing.environmentID, session.projectID, session.workspace];
    this.lastBot = this.bot(session, this.lastSpaces);
    return {
      engine: this.options.engine?.engine ?? externalEngine,
      connection: this.connection,
      bot: this.lastBot,
      spaces: this.lastSpaces.map((space) => session.drawingIcons.has(space.id)
        ? { ...space, isDrawingIcon: true }
        : space),
      ...(selected ? { selectedSpaceId: selected } : {}),
      ...(conversation ? { conversation } : {}),
    };
  }

  /** Sends windows each value that differs from what they were last told. A new connection is announced after its data. */
  private sync(): void {
    const snapshot = this.current();
    const connection: BottoEvent = { type: "connection", connection: snapshot.connection };
    const values: BottoEvent[] = [
      { type: "bot", bot: snapshot.bot ?? null },
      { type: "spaces", spaces: snapshot.spaces },
      { type: "selection", spaceId: snapshot.selectedSpaceId ?? null },
      ...(snapshot.conversation ? [{ type: "conversation", conversation: snapshot.conversation } as const] : []),
    ];
    const events = snapshot.connection.state === "connected" ? [...values, connection] : [connection, ...values];
    for (const event of events) {
      const value = JSON.stringify(event);
      if (this.delivered.get(event.type) === value) continue;
      this.delivered.set(event.type, value);
      // A window drops its conversation on every selection change, so the next one goes out whole.
      if (event.type === "selection") this.delivered.delete("conversation");
      for (const listener of this.listeners) listener(event);
    }
    this.syncWorkflowActivity();
  }

  private syncWorkflowActivity(): void {
    const session = this.session;
    const selection = session?.selection;
    if (!session?.ready || !selection?.synchronized) return;
    const workspace = this.workspaceFor(session);
    const publish = (activity: readonly WorkflowRoutineActivity[]) => {
      const event: BottoEvent = { type: "workflowRoutineActivity", spaceId: selection.spaceId, activity };
      for (const listener of this.listeners) listener(event);
    };
    if (!workspace.canWatchWorkflowRoutineActivity(selection.spaceId)) {
      if (selection.stopWorkflowActivity) {
        selection.stopWorkflowActivity();
        selection.stopWorkflowActivity = undefined;
        publish([]);
      }
      return;
    }
    if (selection.stopWorkflowActivity) return;

    let last: string | undefined;
    selection.stopWorkflowActivity = workspace.watchWorkflowRoutineActivity(selection.spaceId, (activity) => {
      if (this.session !== session || session.selection !== selection) return;
      const projected = JSON.stringify(activity);
      if (projected === last) return;
      last = projected;
      publish(activity);
    });
  }

  private spaces(session: Session): Space[] {
    const shells = new Map([...session.archived, ...session.shells]);
    return [...shells.values()]
      .flatMap((shell) => {
        const value = spaceFromShell(shell, session.manifest.mainThreadID, session.previews);
        if (!value) return [];
        const icon = value.isMain ? undefined : session.icons.get(value.id);
        return [icon ? { ...value, icon } : value];
      })
      .sort(compareSpaces);
  }

  private bot(session: Session, spaces = this.spaces(session)): Bot {
    const status: BotStatus = spaces.some((space) => space.status === "waiting")
      ? "waiting"
      : spaces.some((space) => space.status === "working")
        ? "working"
        : "idle";
    const model = defaultModel(session.manifest);
    const look = session.look;
    const main = this.currentMain(session) ?? (session.manifest.mainThreadID && session.archived.has(session.manifest.mainThreadID) ? session.manifest.mainThreadID : undefined);
    return {
      id: session.projectID,
      name: session.manifest.displayName,
      description: session.manifest.description,
      status,
      ...(look && { look }),
      lookRevision: session.lookRevision,
      ...(this.needsBotSetup(session) ? { needsSetup: true as const } : {}),
      ...(model ? { defaultModel: model } : {}),
      ...(main ? { mainSpaceId: main } : {}),
    };
  }

  // Checks

  /** Credential work runs one at a time, and only while `attempt` is still the current one when its turn comes. */
  private credential<T>(attempt: number, work: () => Promise<T>): Promise<T> {
    const run = () => {
      this.check(attempt);
      return work();
    };
    const next = this.credentialWork.then(run, run);
    this.credentialWork = next.catch(() => {});
    return next;
  }

  /** A connecting session that ended, or failed, ends its attempt with that failure. */
  private requireAlive(session: Session): void {
    if (this.session !== session) throw session.failure ?? new WireError({ kind: "closed" });
    if (session.failure) throw session.failure;
  }

  private check(attempt: number): void {
    if (this.attempt !== attempt) throw failure("disconnected", "Botto stopped connecting.");
  }

  private checkSession(session: Session): void {
    if (this.session !== session) throw failure("disconnected", "Botto lost its connection to the engine.");
    if (session.failure) throw failure("disconnected", reason(session.failure));
  }

  private requireSession(): Session {
    const session = this.session;
    if (!session?.ready) throw failure("disconnected", "Botto isn't connected to its engine.");
    return session;
  }

  private listed(session: Session, spaceId: string): JsonObject | undefined {
    const shell = session.shells.get(spaceId) ?? session.archived.get(spaceId);
    return shell && spaceShellVisibility(shell) !== "hidden" ? shell : undefined;
  }

  private requireListed(session: Session, spaceId: string): void {
    if (!this.listed(session, spaceId)) throw failure("notFound", "This Space is no longer available.");
  }

  /** ADR 0003: the current, synchronized selection of the current connection, and only for its own Space. */
  /** ADR 0003: the open Space's current, synchronized selection, and `expected` when given. */
  private requireSelection(spaceId: string, expected?: Selection): { session: Session; selection: Selection } {
    const session = this.requireSession();
    const selection = session.selection;
    if (!selection?.synchronized || selection.spaceId !== spaceId || (expected && selection !== expected)) throw stale();
    this.requireListed(session, spaceId);
    return { session, selection };
  }

  /** Runs a read; wire failures become service errors. */
  private async wire<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw this.serviceError(error);
    }
  }

  private within<T>(promise: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = runtime.setTimeout(() => reject(new WireError({ kind: "timeout" })), this.subscribeTimeoutMs);
      promise.then(
        (value) => {
          runtime.clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          runtime.clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  /** The error a caller sees, keeping what went wrong underneath as its `cause`. */
  private serviceError(error: unknown): BottoServiceError {
    if (error instanceof BottoServiceError) return error;
    let mapped: BottoServiceError;
    if (error instanceof WireError) {
      const failed = error.failure;
      if (failed.kind === "remote" || failed.kind === "defect") mapped = failure("failed", failed.message);
      else if (failed.kind === "tooLarge") mapped = failure("invalid", error.message);
      else if (failed.kind === "credentialRefused" || failed.kind === "codeMayBeUsed" || failed.kind === "http" || failed.kind === "redirected") {
        mapped = failure("failed", error.message);
      } else mapped = failure("disconnected", error.message);
    } else {
      mapped = failure("failed", error instanceof Error && error.message ? error.message : "Something went wrong.");
    }
    Object.defineProperty(mapped, "cause", { value: error });
    return mapped;
  }
}

class PairAgain extends Error {
  constructor() {
    super("Pair again to connect this phone to your Mac.");
  }
}

class DifferentEnvironment extends Error {
  constructor() {
    super("Botto's engine is a different T3 environment than the one it paired with.");
    this.name = "DifferentEnvironment";
  }
}

class WorkspaceGone extends Error {
  constructor(message = "Botto's bot workspace moved or was removed on the engine.") {
    super(message);
    this.name = "WorkspaceGone";
  }
}

type WireAttachment = Extract<Command, { readonly type: "message.dispatch" }>["attachments"][number];
type Respond = Extract<Command, { readonly type: "runtime-request.respond" }>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** What went wrong underneath a service error. */
function underlying(error: unknown): unknown {
  return error instanceof BottoServiceError && error.cause !== undefined ? error.cause : error;
}

/** The engine refused the saved pairing, or is another environment: pairing again fixes it. */
function needsFreshPairing(error: unknown): boolean {
  const cause = underlying(error);
  if (cause instanceof DifferentEnvironment) return true;
  if (!(cause instanceof WireError)) return false;
  const failed = cause.failure;
  return failed.kind === "credentialRefused" || (failed.kind === "http" && (failed.status === 401 || failed.status === 403));
}

/** The connection itself went away, rather than the engine reporting a failure. */
function isDrop(error: unknown): boolean {
  const cause = underlying(error);
  return cause instanceof WireError && ["closed", "timeout", "interrupted", "transport"].includes(cause.failure.kind);
}

/** A pairing code the engine refused or may already have taken: a fresh one is needed. */
function spentPairingCode(error: unknown): boolean {
  const cause = underlying(error);
  return cause instanceof WireError && (cause.failure.kind === "credentialRefused" || cause.failure.kind === "codeMayBeUsed");
}

/** BottoCore's rule: try again unless pairing or the engine itself has to change first. */
function shouldRetry(error: unknown, access: EngineAccess["kind"]): boolean {
  const cause = underlying(error);
  if (cause instanceof PairAgain || cause instanceof DifferentEnvironment || cause instanceof WorkspaceGone) return false;
  if (!(cause instanceof WireError)) return true;
  const failed = cause.failure;
  if (failed.kind === "credentialRefused") return false;
  if (failed.kind === "http") return access === "remote" || (failed.status !== 401 && failed.status !== 403);
  return !(failed.kind === "remote" && failed.tag === "IncompatibleProtocol");
}

function reason(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Botto lost its connection to the engine.";
}

function failureOf(code: BottoServiceErrorCode, message: string): never {
  throw failure(code, message);
}

function uncertain(): BottoServiceError {
  return failure("uncertain", "Botto may have done this already. Check before trying again.");
}

/** Like BottoCore's `respond`: an answer goes only to the request the person read. */
function changedRequest(): BottoServiceError {
  return failure("conflict", "This request changed since you read it, so your answer wasn't sent.");
}

function ambiguousRequest(): BottoServiceError {
  return failure("invalid", "This request shows up twice, so Botto can't tell which one to answer.");
}

function stale(): BottoServiceError {
  return failure("invalid", "Open this Space again to continue.");
}

/** One write of a pin, unpin or move. */
interface PinStep {
  readonly write: PinWrite;
  readonly kind: "pin" | "reorder" | "unpin";
}

function index(session: Session, target: Map<string, JsonObject>, rows: unknown): void {
  target.clear();
  for (const row of objects(rows)) {
    const id = text(row["id"]);
    if (id && row["projectId"] === session.projectID && spaceShellVisibility(row) !== "hidden") target.set(id, row);
  }
}

function selection(providerInstanceId: string, model: string): ModelSelection {
  return { instanceId: providerInstanceId, model } as ModelSelection;
}

interface ModelEntry {
  readonly option: ModelOption;
  readonly isDefault: boolean;
}

/** Models from installed, enabled, signed-in providers. A signed-out provider can't answer, so it never becomes a Space's model. */
export function modelOptions(config: JsonObject): ModelEntry[] {
  const providers = (Array.isArray(config["providers"]) ? config["providers"] : []).flatMap((raw) => {
    const provider = asObject(raw);
    return provider ? [provider] : [];
  });
  return providers
    .filter((provider) => provider["enabled"] === true && provider["installed"] === true && !isSignedOut(provider))
    .flatMap((provider) => {
      const instance = text(provider["instanceId"]);
      if (!instance) return [];
      const providerName = text(provider["displayName"]) || text(provider["driver"]) || instance;
      return (Array.isArray(provider["models"]) ? provider["models"] : []).flatMap((raw): ModelEntry[] => {
        const model = asObject(raw);
        const slug = text(model?.["slug"]);
        if (!model || !slug) return [];
        return [
          {
            option: {
              id: `${new runtime.TextEncoder().encode(instance).byteLength}:${instance}${slug}`,
              providerInstanceId: instance,
              providerName,
              modelId: slug,
              label: text(model["name"]) || slug,
            },
            isDefault: model["isDefault"] === true,
          },
        ];
      });
    });
}

/** BottoCore's `T3ProviderStatus.isSignedOut`: installed, and its sign-in is known to be missing. */
function isSignedOut(provider: JsonObject): boolean {
  return provider["installed"] === true && asObject(provider["auth"])?.["status"] === "unauthenticated";
}

function runtimeMode(session: Session): Extract<Command, { type: "thread.create" }>["runtimeMode"] {
  return (text(asObject(session.config["settings"])?.["defaultRuntimeMode"]) ?? "approval-required") as Extract<
    Command, { type: "thread.create" }
  >["runtimeMode"];
}

/**
 * The model a new Space starts with: the bot's, the project's, then the
 * engine's default, skipping signed-out providers, then any working model.
 * When nothing works, the chosen one waits for its sign-in unless `allowingSignedOut` is false.
 */
function modelSelection(session: Session, allowingSignedOut = true): ModelSelection | undefined {
  const fromManifest =
    session.manifest.providerInstanceID && session.manifest.model
      ? { instanceId: session.manifest.providerInstanceID, model: session.manifest.model }
      : undefined;
  const settings = asObject(session.config["settings"]);
  const defaults = [fromManifest, asObject(session.project["defaultModelSelection"]), asObject(settings?.["defaultModelSelection"])]
    .flatMap((candidate) => (candidate && text(candidate["instanceId"]) && text(candidate["model"]) ? [candidate] : []));
  const providers = (Array.isArray(session.config["providers"]) ? session.config["providers"] : []).flatMap((raw) => {
    const provider = asObject(raw);
    return provider ? [provider] : [];
  });
  const signedOut = new Set(providers.filter(isSignedOut).flatMap((provider) => text(provider["instanceId"]) ?? []));
  const chosen = defaults.find((candidate) => !signedOut.has(text(candidate["instanceId"]) ?? ""));
  if (chosen) return selection(text(chosen["instanceId"]) ?? "", text(chosen["model"]) ?? "");
  const options = modelOptions(session.config);
  const candidate = options.find((entry) => entry.isDefault)?.option ?? options[0]?.option;
  if (candidate) return selection(candidate.providerInstanceId, candidate.modelId);
  const first = defaults[0];
  return allowingSignedOut && first ? selection(text(first["instanceId"]) ?? "", text(first["model"]) ?? "") : undefined;
}

/** A promise to settle later. A stream that fails after `within` gave up on it is not an unhandled rejection. */
function deferred<T>(): PromiseWithResolvers<T> {
  let resolve!: PromiseWithResolvers<T>["resolve"];
  let reject!: PromiseWithResolvers<T>["reject"];
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function sameLookSource(platform: Platform, left: Manifest, right: Manifest): boolean {
  return platform.deepEqual(left.raw["look"], right.raw["look"]) && platform.deepEqual(left.raw["avatar"], right.raw["avatar"]);
}

/** The pinned engine reads its archive or restore cascade before locking each child. */
async function changeArchiveWithOneOffCleanup(spaceId: string, change: () => Promise<void>): Promise<void> {
  try {
    await change();
  } catch (error) {
    const wire = error instanceof Error ? error.cause : undefined;
    if (!(wire instanceof WireError) || wire.failure.kind !== "remote"
        || wire.failure.tag !== "OrchestrationV2DispatchCommandError") throw error;
    const deleted = /^Thread ([^\s]+) is deleted\.$/.exec(wire.failure.message)?.[1];
    if (!deleted || deleted === spaceId) throw error;
    // Only a confirmed rejection naming a different thread can be the cascade losing a
    // child. Another Botto may own the cleanup, so let the host rebuild the cascade once.
    await change();
  }
}
