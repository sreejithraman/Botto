import {
  attachmentByteLimit, attachmentUploadIssue, checkAttachmentUploadCancellation, type AttachmentUploadOptions,
} from "../contract/attachmentUpload.ts";
import { runtime } from "../runtime.ts";
import type {
  Attachment,
  Bot,
  BotBrain,
  BotLook,
  Connection,
  Conversation,
  DownloadedFile,
  Engine,
  EnginePortHolder,
  EngineRoutes,
  Message,
  ModelOption,
  NotificationBridgeStatus,
  NotificationRoute,
  OutputFile,
  PairingLink,
  PendingRequest,
  PendingRequestSummary,
  PhonePairing,
  ProviderStatus,
  RequestResponse,
  Routine,
  RunFailure,
  RoutineSchedule,
  ServiceSnapshot,
  Space,
  SpaceIcon,
  WorkflowRoutine,
  WorkflowRoutineActivity,
  WorkflowRoutineProposal,
  WorkflowRoutineQuestion,
} from "../contract/model.ts";
import {
  type AttachmentDownloadOptions,
  requireAttachmentOrigin,
  type BottoEvent,
  type BottoService,
  BottoServiceError,
  type BottoServiceErrorInfo,
  type BottoServiceMethod,
  bottoServiceMethods,
  type UpdateChannel,
  type UpdateCheck,
  type UpdateStatus,
  validateUpdateChannel,
  type PinWrite,
} from "../contract/service.ts";
import { validateAvatar } from "open-bot-avatar";
import { hasSameWireRevision, resolveQuestionAnswers } from "../domain/requests.ts";
import { derivedTileColor, normalizeSpaceIconDescription, readSpaceIcon, tileColorMatching } from "../domain/spaceIcon.ts";
import { type AvatarMirror, mergeLook, migrateLook, mirrorV1, prepareLook, readLook, rollLook } from "../domain/look.ts";
import { pairingLinkCode, pairingOrigin, phonePairingLink, phonePairingRoutes } from "../pairing/routes.ts";
import { pinOrderKeyBetween, planNewPin, planPinnedMove } from "../contract/pinOrder.ts";
import { compareSpaces } from "../domain/projection.ts";
import { type FakeSeed, type FakeSeedName, fakeSeeds } from "./seed.ts";
import type { SeedFile } from "./richSeed.ts";
import { makeMiloSeed } from "./miloSeed.ts";

const fakeRoutes: EngineRoutes = { lan: "http://192.168.1.20:3774", tailscale: "http://100.101.102.103:3774" };
const fakeBundledEngine = "T3 engine: bundled v0.0.27 (5f1e2d3c4b5a, Node.js 24.11.1)";
const fakeEngineLog = [fakeBundledEngine, "T3 Code server is ready."];
const fakeVersion = "0.4.0";
/** Calls that only read, left out of the mutation log. */
const reads: ReadonlySet<BottoServiceMethod> = new Set<BottoServiceMethod>([
  "snapshot",
  "getUpdateChannel",
  "updateStatus",
  "pairingTunnel",
  "engineLog",
  "hasPairedPhone",
  "refreshEngineRoutes",
  "downloadAttachment",
  "loadBrain",
  "readSkill",
  "listOutputs",
  "downloadOutput",
  "listRoutines",
  "listWorkflowRoutines",
  "listWorkflowRoutineActivity",
  "checkProviders",
  "listModels",
]);

/** A conversation as the fake keeps it; each opening adds its `selection`. */
type StoredConversation = Omit<Conversation, "selection">;

/** One call that may change something, as the fake received it. */
export interface FakeMutation {
  readonly method: BottoServiceMethod;
  readonly args: readonly unknown[];
}

const pairingMs = 5 * 60_000;
const pairingAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export interface FakeOptions {
  readonly seed?: FakeSeedName;
  /** How long the fake bot takes to reply. */
  readonly replyDelayMs?: number;
  /** Let an isolated demo exercise pending uploads before they can stage. */
  readonly waitForAttachmentUpload?: (signal: AttachmentUploadOptions["signal"]) => Promise<void>;
  /** Start connected, as if the engine were already running. */
  readonly connected?: boolean;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Date;
  /** Optional scripted drawing response, including delays and invalid SVGs. */
  readonly drawSpaceIcon?: (title: string, description?: string) => Promise<string>;
}

/**
 * Test hooks beyond the contract. Playwright reaches them in the main process
 * as `globalThis.bottoFake` when the app runs on the fake.
 */
export interface FakeControls {
  /** The next call to `method` rejects with `error` instead of running. */
  failNext(method: BottoServiceMethod, error: BottoServiceErrorInfo): void;
  /** Replaces the whole world with a seed. */
  reset(seed?: FakeSeedName | FakeSeed): void;
  /** A deep copy of the look and avatar values in bot.json. */
  botFile(): NonNullable<FakeSeed["botFile"]>;
  /** Number of look writes since the most recent reset, including migration. */
  lookWrites(): number;
  /** Drops or restores the connection, as the engine stopping would. */
  setConnection(connection: Connection): void;
  /**
   * Puts the engine in a state, as if it got there itself: running connects,
   * anything else disconnects. `failed` with a reason is an engine that couldn't start.
   */
  setEngine(state: Engine["state"], reason?: string): void;
  /** The engine prints a line to its server log. */
  appendEngineLog(line: string): void;
  /**
   * Something holds the engine's port, or nothing does (undefined). While it
   * is held the engine fails to start, as the supervisor's does, and only
   * `startEngine({ stopLeftover: true })` frees a leftover engine (W2-F5).
   * Holding it now stops a running engine, as a crash and relaunch would leave it.
   */
  holdEnginePort(holder: EnginePortHolder | undefined): void;
  /** What the next `checkProviders` finds, as when someone signs in or installs one. */
  setProviders(providers: readonly ProviderStatus[]): void;
  /** What the next `listModels` finds, as when a provider starts working and brings its models. */
  setModels(models: readonly ModelOption[]): void;
  /**
   * The next turn to start fails instead of replying, as the engine's would:
   * `text` is the engine's own words, and `failure` says why.
   */
  failNextTurn(failure: RunFailure & { readonly text: string }): void;
  /** The bot says something in a Space, as a reply or a routine would. */
  receiveReply(spaceId: string, text: string): void;
  /** The bot asks for an approval or an answer in a Space, and waits. */
  ask(spaceId: string, request: PendingRequest): void;
  /** The bot asks a waiting request again in new words, under the same ID, as the engine can. */
  changeRequest(spaceId: string, request: PendingRequest): void;
  /** A Space's workflow routine runs are now `runs`, as a run that asks or finishes would leave them. */
  setWorkflowActivity(spaceId: string, runs: readonly WorkflowRoutineActivity[]): void;
  /**
   * A Space leaves the list for now, as T3 moving it out of the archive can
   * make it, and an open one closes, as the engine's does (ADR 0015). False
   * brings it back, and nothing opens it again on its own.
   */
  setSpaceAway(spaceId: string, away: boolean): void;
  /**
   * The Main Space is gone and T3 has reserved its replacement's ID, as when
   * someone deletes an unsaved replacement (ADR 0014). A bare open
   * (`selectSpace(null)`) then fails with the recovery steps, as the engine's does.
   */
  reserveMainSpace(): void;
  /**
   * The next call to `method` runs, but its acknowledgment is lost: it rejects
   * with `uncertain` (ADR 0005). With `disconnect`, the connection drops with it,
   * so the window can't see the change until it reconnects.
   */
  loseNextAck(method: BottoServiceMethod, options?: { readonly disconnect?: boolean }): void;
  /** Every call that may change something, oldest first, failed ones included. */
  mutationLog(): readonly FakeMutation[];
  /** The routes the next `pairPhone` or `refreshEngineRoutes` finds, as route discovery would. */
  setPairingRoutes(routes: EngineRoutes): void;
  /** Route discovery finishes on its own, as Tailscale can answer after the engine starts: the engine's routes change now. */
  discoverRoutes(routes: EngineRoutes): void;
  /** How long links from the next `pairPhone` work. */
  setPairingLifetime(ms: number): void;
  /** A phone uses the newest pairing link that still works. False when none does. */
  phoneScans(): boolean;
  /** A phone paired before this window opened, with no event. */
  pairedPhone(): void;
  /**
   * Personality or memory changes elsewhere, as another device or the bot itself
   * would change it. `workspaceRoot` puts the bot's folder somewhere real.
   */
  changeBrain(change: { readonly soulMarkdown?: string; readonly memoryMarkdown?: string; readonly workspaceRoot?: string }): void;
  /**
   * The running build and what the next `checkForUpdates` finds. `canCheck`
   * false is a build that can't update itself.
   */
  setUpdates(updates: { readonly version?: string; readonly canCheck?: boolean; readonly found?: UpdateCheck }): void;
  /** What `notificationBridgeStatus` reports instead of its own reading; undefined goes back to it. */
  setNotificationBridge(status: NotificationBridgeStatus | undefined): void;
  /** Moves the engine's data folder, as another `BOTTO_HOME` would. */
  setDataFolder(folder: string): void;
  /** Replaces what the bot has made, each with its text. */
  setOutputs(outputs: readonly (OutputFile & { readonly text: string })[]): void;
}

/** The fake's engine as it starts: running, on BottoMac's port and folder. */
function freshEngine(): Engine {
  return { state: "running", executableOverride: "", routes: {}, port: 3774, dataFolder: "/Users/fake/.botto/t3-server" };
}

/** The engine's words for a Main Space it can't replace (ADR 0014). */
export const reservedMainMessage =
  "Botto's engine has reserved the Main Space's replacement ID. Set mainThreadID in the bot's bot.json to an active Space's ID, then reopen Botto.";

/** An in-memory `BottoService` that drives every screen without an engine. */
export class FakeBottoService implements BottoService, FakeControls {
  private readonly listeners = new Set<(event: BottoEvent) => void>();
  private readonly failures = new Map<BottoServiceMethod, BottoServiceErrorInfo[]>();
  private readonly lostAcks = new Map<BottoServiceMethod, { readonly disconnect: boolean }[]>();
  private mutations: FakeMutation[] = [];
  /** While set, changes reach no window; the next delivery catches them up. */
  private muted = false;
  private readonly replyDelayMs: number;
  private readonly startsConnected: boolean;
  private readonly now: () => Date;
  private nextID = 1;

  private channel: UpdateChannel = "stable";
  private updates: { version: string; canCheck: boolean; found: UpdateCheck } = {
    version: fakeVersion,
    canCheck: true,
    found: { state: "upToDate" },
  };
  private notificationBridge: NotificationBridgeStatus | undefined;
  private engine: Engine = freshEngine();
  private portHeldBy: EnginePortHolder | undefined;
  private engineLines: string[] = [];
  private connection: Connection = { state: "disconnected" };
  private bot: Bot | undefined;
  private stored: NonNullable<FakeSeed["botFile"]> = {};
  private writes = 0;
  private attemptedLookMigration = false;
  private spaces: Space[] = [];
  private conversations = new Map<string, StoredConversation>();
  private selectedSpaceId: string | undefined;
  /** Spaces off the list for now (`setSpaceAway`). */
  private readonly away = new Set<string>();
  private mainReserved = false;
  /** The open Space's current opening; a new one on every select and reconnect. */
  private selection = "";
  private brain!: BotBrain;
  private skills = new Map<string, string>();
  private files = new Map<string, DownloadedFile>();
  private outputs: OutputFile[] = [];
  private routines: Routine[] = [];
  private workflowRoutines: WorkflowRoutine[] = [];
  private workflowActivity = new Map<string, WorkflowRoutineActivity[]>();
  private providers: ProviderStatus[] = [];
  private models: ModelOption[] = [];
  private pairingRoutes: EngineRoutes = fakeRoutes;
  private savedTunnel = "";
  private pairingLifetimeMs = pairingMs;
  private pairingLinks: PairingLink[] = [];
  /** Whether a phone has paired, by a link or by `pairedPhone`. */
  private phonePaired = false;
  /** The running turn's pending reply, per Space. */
  private replies = new Map<string, ReturnType<typeof runtime.setTimeout>>();
  private turnFailures: (RunFailure & { readonly text: string })[] = [];
  /** Attachments of queued messages, by queued message ID. */
  private queuedAttachments = new Map<string, readonly Attachment[]>();
  /**
   * What the windows were last told, per event type, as JSON. `sync` sends only
   * what differs, so the windows match the host whenever the fake is connected.
   */
  private readonly delivered = new Map<BottoEvent["type"], string>();
  private readonly waitForAttachmentUpload: FakeOptions["waitForAttachmentUpload"];
  private readonly drawSpaceIcon: FakeOptions["drawSpaceIcon"];
  private readonly iconDrawings = new Map<string, object>();
  private readonly iconChoices = new Map<string, SpaceIcon | null>();

  constructor(options: FakeOptions = {}) {
    this.replyDelayMs = options.replyDelayMs ?? 400;
    this.waitForAttachmentUpload = options.waitForAttachmentUpload;
    this.startsConnected = options.connected ?? true;
    this.now = options.now ?? (() => new Date());
    this.drawSpaceIcon = options.drawSpaceIcon;
    this.load(options.seed ?? "default");
    this.sync();
    this.recordCalls();
  }

  /** Wraps every operation to log mutations and lose acknowledgments on request. */
  private recordCalls(): void {
    for (const method of bottoServiceMethods) {
      const run = (this[method] as (...args: unknown[]) => Promise<unknown>).bind(this);
      Object.defineProperty(this, method, {
        writable: true,
        configurable: true,
        value: async (...args: unknown[]) => {
          if (!reads.has(method)) this.mutations.push({ method, args: clone(args) });
          const lost = this.lostAcks.get(method)?.shift();
          // A connection lost with the reply: the windows hear nothing of the change until they reconnect.
          this.muted = lost?.disconnect ?? false;
          let running: Promise<unknown>;
          try {
            // The fake's work happens before its first await, so muting ends as soon as it is called.
            running = run(...args);
          } finally {
            this.muted = false;
          }
          const result = await running;
          if (!lost) return result;
          if (lost.disconnect) this.setConnection({ state: "disconnected", reason: "The connection dropped." });
          throw new BottoServiceError({ code: "uncertain", message: "Botto may have done this already. Check before trying again." });
        },
      });
    }
  }

  // Test controls

  failNext(method: BottoServiceMethod, error: BottoServiceErrorInfo): void {
    const queued = this.failures.get(method) ?? [];
    queued.push(error);
    this.failures.set(method, queued);
  }

  loseNextAck(method: BottoServiceMethod, options?: { readonly disconnect?: boolean }): void {
    const queued = this.lostAcks.get(method) ?? [];
    queued.push({ disconnect: options?.disconnect ?? false });
    this.lostAcks.set(method, queued);
  }

  mutationLog(): readonly FakeMutation[] {
    return clone(this.mutations);
  }

  botFile(): NonNullable<FakeSeed["botFile"]> {
    return clone(this.stored);
  }

  lookWrites(): number {
    return this.writes;
  }

  changeBrain(change: { readonly soulMarkdown?: string; readonly memoryMarkdown?: string; readonly workspaceRoot?: string }): void {
    this.brain = { ...this.brain, ...change };
  }

  /** Replaces what the bot has made, each with its text. */
  setOutputs(outputs: readonly (OutputFile & { readonly text: string })[]): void {
    for (const output of this.outputs) this.files.delete(output.relativePath);
    this.outputs = outputs.map(({ text: _text, ...output }) => output);
    for (const output of outputs) {
      this.files.set(output.relativePath, { name: output.name, mimeType: output.mimeType, data: new runtime.TextEncoder().encode(output.text) });
    }
  }

  reset(seed: FakeSeedName | FakeSeed = "default"): void {
    this.load(seed);
    // A new world: windows may hold any earlier state, so tell them everything.
    this.delivered.clear();
    this.sync();
  }

  setConnection(connection: Connection): void {
    this.reopenIfReconnecting(connection);
    this.connection = connection;
    this.sync();
  }

  /** Like the engine, a connection that comes back opens the selected Space again. */
  private reopenIfReconnecting(next: Connection): void {
    if (next.state === "connected" && this.connection.state !== "connected") this.selection = this.makeID("selection");
  }

  receiveReply(spaceId: string, text: string): void {
    this.reply(spaceId, text);
  }

  ask(spaceId: string, request: PendingRequest): void {
    const conversation = this.conversation(spaceId);
    this.setConversation({
      ...conversation, pendingRequests: [...conversation.pendingRequests, request],
      signal: { id: this.makeID("event"), kind: "request" },
    });
    this.updateSpace(spaceId, { status: "waiting", isUnread: spaceId !== this.selectedSpaceId, updatedAt: this.now().toISOString() });
  }

  changeRequest(spaceId: string, request: PendingRequest): void {
    const conversation = this.conversation(spaceId);
    if (!conversation.pendingRequests.some((candidate) => candidate.id === request.id)) throw notFound("That request isn't waiting.");
    this.setConversation({
      ...conversation,
      pendingRequests: conversation.pendingRequests.map((candidate) => (candidate.id === request.id ? request : candidate)),
    });
  }

  setWorkflowActivity(spaceId: string, runs: readonly WorkflowRoutineActivity[]): void {
    this.space(spaceId);
    this.workflowActivity.set(spaceId, clone([...runs]));
    this.sync();
  }

  setSpaceAway(spaceId: string, away: boolean): void {
    this.space(spaceId);
    if (away) {
      this.away.add(spaceId);
      if (this.selectedSpaceId === spaceId) this.selectedSpaceId = undefined;
    } else {
      this.away.delete(spaceId);
    }
    this.sync();
  }

  reserveMainSpace(): void {
    const main = this.spaces.find((space) => space.isMain);
    if (main) {
      this.spaces = this.spaces.filter((space) => space !== main);
      this.conversations.delete(main.id);
      if (this.selectedSpaceId === main.id) this.selectedSpaceId = undefined;
    }
    this.mainReserved = true;
    this.sync();
  }

  setDataFolder(folder: string): void {
    this.engine = { ...this.engine, dataFolder: folder };
    this.sync();
  }

  setEngine(state: Engine["state"], reason?: string): void {
    if (state !== "running") this.interruptTurns();
    const resumes = state === "running" && this.engine.state !== "running";
    const { reason: _previous, portHolder: _holder, ...engine } = this.engine;
    this.engine = state === "failed" && reason !== undefined ? { ...engine, state, reason } : { ...engine, state };
    const connection: Connection = { state: state === "running" ? "connected" : "disconnected" };
    this.reopenIfReconnecting(connection);
    this.connection = connection;
    this.sync();
    if (resumes) this.resumeQueuedTurns();
  }

  setPairingRoutes(routes: EngineRoutes): void {
    this.pairingRoutes = clone(routes);
  }

  discoverRoutes(routes: EngineRoutes): void {
    this.pairingRoutes = clone(routes);
    this.engine = { ...this.engine, routes: clone(routes) };
    this.sync();
  }

  setPairingLifetime(ms: number): void {
    this.pairingLifetimeMs = ms;
  }

  phoneScans(): boolean {
    const now = this.now().getTime();
    const link = this.pairingLinks.findLast((candidate) => Date.parse(candidate.expiresAt) > now);
    if (!link) return false;
    this.pairingLinks = this.pairingLinks.filter((candidate) => candidate !== link);
    this.phonePaired = true;
    for (const listener of this.listeners) listener({ type: "phonePaired", linkId: link.id });
    return true;
  }

  pairedPhone(): void {
    this.phonePaired = true;
  }

  setProviders(providers: readonly ProviderStatus[]): void {
    this.providers = clone([...providers]);
  }

  setModels(models: readonly ModelOption[]): void {
    this.models = clone([...models]);
  }

  failNextTurn(failure: RunFailure & { readonly text: string }): void {
    this.turnFailures.push(clone(failure));
  }

  holdEnginePort(holder: EnginePortHolder | undefined): void {
    this.portHeldBy = holder;
    if (holder) this.failForHeldPort();
  }

  private failForHeldPort(): void {
    const holder = this.portHeldBy;
    if (!holder) return;
    this.interruptTurns();
    const reason =
      holder.kind === "leftoverEngine"
        ? "An engine from an earlier Botto run is still using port 3774. It was left running when Botto quit unexpectedly."
        : `${holder.app ?? "Another app"} is using port 3774, which Botto’s engine needs.`;
    this.engine = { ...this.engine, state: "failed", reason, portHolder: holder };
    this.connection = { state: "disconnected" };
    this.engineLines = [reason];
    this.sync();
  }

  setUpdates(updates: { readonly version?: string; readonly canCheck?: boolean; readonly found?: UpdateCheck }): void {
    this.updates = { ...this.updates, ...clone(updates) };
  }

  setNotificationBridge(status: NotificationBridgeStatus | undefined): void {
    this.notificationBridge = clone(status);
  }

  appendEngineLog(line: string): void {
    this.engineLines = [...this.engineLines, line].slice(-100);
    this.sync();
  }

  async getUpdateChannel(): Promise<UpdateChannel> {
    this.take("getUpdateChannel");
    return this.channel;
  }

  async setUpdateChannel(channel: UpdateChannel): Promise<void> {
    this.take("setUpdateChannel");
    validateUpdateChannel(channel);
    this.channel = channel;
  }

  async updateStatus(): Promise<UpdateStatus> {
    this.take("updateStatus");
    return { version: this.updates.version, canCheck: this.updates.canCheck };
  }

  async checkForUpdates(): Promise<UpdateCheck> {
    this.take("checkForUpdates");
    if (!this.updates.canCheck) {
      throw new BottoServiceError({ code: "unavailable", message: "This copy of Botto can’t update itself. Updates come with the released app." });
    }
    const found = clone(this.updates.found);
    // What downloads now is ready the next time anyone looks.
    if (found.state === "downloading") this.updates = { ...this.updates, found: { state: "ready", version: found.version } };
    return found;
  }

  // Engine

  async startEngine(options?: { readonly stopLeftover?: boolean }): Promise<void> {
    this.take("startEngine");
    if (this.engine.state === "running" || this.engine.state === "starting") return;
    this.startLog();
    if (options?.stopLeftover === true && this.portHeldBy?.kind === "leftoverEngine") {
      this.portHeldBy = undefined;
      // As the supervisor does: the engine's name first, then what Botto did before starting it.
      this.engineLines = [this.engineLines[0]!, "Stopped the engine an earlier Botto run left on port 3774.", ...this.engineLines.slice(1)];
    }
    if (this.portHeldBy) return this.failForHeldPort();
    this.setEngine("running");
  }

  async stopEngine(): Promise<void> {
    this.take("stopEngine");
    this.setEngine("stopped");
  }

  async restartEngine(): Promise<void> {
    this.take("restartEngine");
    this.interruptTurns();
    if (this.portHeldBy) return this.failForHeldPort();
    this.startLog();
    this.setEngine("running");
    this.resumeQueuedTurns();
  }

  async setEngineExecutable(path: string): Promise<void> {
    this.take("setEngineExecutable");
    if (typeof path !== "string") throw invalid("That isn't a path.");
    const override = path.trim();
    if (override && !["/opt/t3", "/opt/homebrew/bin/t3"].includes(override)) {
      throw invalid("The t3 path in Botto Settings must point to an executable file.");
    }
    this.engine = { ...this.engine, executableOverride: override };
    this.sync();
  }

  async refreshEngineRoutes(): Promise<EngineRoutes> {
    this.take("refreshEngineRoutes");
    this.engine = { ...this.engine, routes: clone(this.pairingRoutes) };
    this.sync();
    return clone(this.pairingRoutes);
  }

  async engineLog(): Promise<readonly string[]> {
    this.take("engineLog");
    return clone(this.engineLines);
  }

  async notificationBridgeStatus(): Promise<NotificationBridgeStatus> {
    this.take("notificationBridgeStatus");
    if (this.notificationBridge) return clone(this.notificationBridge);
    if (this.connection.state !== "connected") return { state: "waitingForConnection" };
    const routes = (["lan", "tailscale"] as const).filter((route) => this.engine.routes[route]);
    return { state: "ready", routes };
  }

  async createNotificationPairingCode(route: NotificationRoute): Promise<string> {
    this.begin("createNotificationPairingCode");
    const address = (route === "lan" || route === "tailscale") && this.engine.routes[route];
    if (!address) throw invalid("That notification route is unavailable.");
    const code = {
      host: new runtime.URL(address).hostname,
      port: 3775,
      scope: { environmentID: "fake-environment", projectID: this.bot?.id ?? "fake-project" },
      deviceID: "0".repeat(32),
      expiresAt: Math.floor(this.now().getTime() / 1_000) + 300,
      secret: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    };
    return "botto-push-v1." + runtime.btoa(JSON.stringify(code));
  }

  // Phone pairing

  async hasPairedPhone(): Promise<boolean> {
    this.take("hasPairedPhone");
    if (this.connection.state !== "connected") {
      throw new BottoServiceError({ code: "disconnected", message: "Botto isn't connected to its engine." });
    }
    return this.phonePaired;
  }

  async pairPhone(): Promise<PhonePairing> {
    this.take("pairPhone");
    if (this.engine.state !== "running") {
      throw new BottoServiceError({ code: "unavailable", message: "Start Botto’s engine to pair a phone." });
    }
    this.engine = { ...this.engine, routes: clone(this.pairingRoutes) };
    this.sync();
    const routes = phonePairingRoutes(this.pairingRoutes, this.savedTunnel);
    const origins = routes.flatMap((route) => (route.origin !== undefined ? [route.origin] : []));
    if (origins.length === 0) return { routes, tunnel: this.savedTunnel };
    const token = Array.from({ length: 12 }, () => pairingAlphabet[Math.floor(Math.random() * pairingAlphabet.length)]).join("");
    const url = phonePairingLink(`http://192.168.1.20:3774/pair#token=${token}`, origins);
    const code = url && pairingLinkCode(url);
    if (!url || !code) throw new BottoServiceError({ code: "failed", message: "T3 couldn’t generate a pairing link." });
    const link: PairingLink = {
      id: `pairing-${this.nextID++}`,
      url,
      code,
      expiresAt: new Date(this.now().getTime() + this.pairingLifetimeMs).toISOString(),
    };
    this.pairingLinks.push(link);
    return clone({ routes, tunnel: this.savedTunnel, link });
  }

  async setPairingTunnel(origin: string): Promise<void> {
    this.take("setPairingTunnel");
    if (typeof origin !== "string") throw invalid("That isn't an address.");
    const trimmed = origin.trim();
    const normalized = trimmed === "" ? "" : pairingOrigin(trimmed);
    if (normalized === undefined) {
      throw invalid("Enter the tunnel’s HTTPS address, such as https://botto.example.com, with nothing after it.");
    }
    this.savedTunnel = normalized;
  }

  async pairingTunnel(): Promise<string> {
    this.take("pairingTunnel");
    return this.savedTunnel;
  }

  // Connection

  async snapshot(): Promise<ServiceSnapshot> {
    this.ensureLook();
    // Like the engine, a window that loads without a connection gets no open Space.
    const conversation = this.connection.state === "connected" ? this.openConversation() : undefined;
    return clone({
      engine: this.engine,
      connection: this.connection,
      spaces: this.listedSpaces(),
      ...(this.bot ? { bot: this.shownBot(this.bot) } : {}),
      ...(this.selectedSpaceId && conversation ? { selectedSpaceId: this.selectedSpaceId } : {}),
      ...(conversation ? { conversation } : {}),
    });
  }

  async connect(_options?: { readonly pairAgain?: boolean }): Promise<void> {
    this.take("connect");
    if (this.engine.state !== "running") {
      throw new BottoServiceError({ code: "disconnected", message: "Start the engine first." });
    }
    this.setConnection({ state: "connected" });
  }

  async disconnect(): Promise<void> {
    this.take("disconnect");
    // Like a real engine, running turns finish on the host; the window hears nothing until it reconnects.
    this.setConnection({ state: "disconnected" });
  }

  // Spaces

  async selectSpace(spaceId: string | null): Promise<Conversation | null> {
    this.begin("selectSpace");
    if (spaceId !== null) this.conversation(spaceId);
    if (spaceId !== null && this.away.has(spaceId)) throw notFound("This Space is no longer available.");
    this.selectedSpaceId = spaceId ?? undefined;
    this.selection = this.makeID("selection");
    this.sync();
    // Opening a Space is a visit, so it reads as seen, as the engine's does.
    if (spaceId !== null && this.space(spaceId).isUnread) this.updateSpace(spaceId, { isUnread: false });
    if (spaceId === null && this.mainReserved) throw new BottoServiceError({ code: "failed", message: reservedMainMessage });
    return clone(this.openConversation() ?? null);
  }

  async createSpace(options?: { readonly title?: string }): Promise<Space> {
    this.begin("createSpace");
    const created = this.addSpace(options?.title);
    if (options?.title?.trim()) void this.drawIcon(created.id, undefined, undefined, true).catch(() => {});
    return clone(created);
  }

  private addSpace(title: string | undefined): Space {
    const created: Space = {
      id: this.makeID("thread"),
      title: title?.trim() || "New thread",
      isMain: false,
      isPinned: false,
      isArchived: false,
      isUnread: false,
      status: "idle",
      preview: "",
      updatedAt: this.now().toISOString(),
      hasMessages: false,
      createdAt: this.now().toISOString(),
      pendingRequests: [],
    };
    this.spaces = [created, ...this.spaces];
    this.conversations.set(created.id, {
      spaceId: created.id,
      messages: [],
      hasEarlierMessages: false,
      pendingRequests: [],
      queuedMessages: [],
      isWorking: false,
    });
    this.sync();
    return created;
  }

  async renameSpace(spaceId: string, title: string): Promise<void> {
    this.begin("renameSpace");
    this.listed(spaceId);
    const trimmed = title.trim();
    if (!trimmed) throw invalid("A Space needs a name.");
    this.updateSpace(spaceId, { title: trimmed });
  }

  async setSpaceIcon(spaceId: string, icon: SpaceIcon | null): Promise<void> {
    this.begin("setSpaceIcon");
    this.listed(spaceId);
    const clean = readSpaceIcon(icon);
    if (icon !== null && clean?.origin !== "chosen") throw invalid("Choose a valid Space icon.");
    const space = this.space(spaceId);
    if (space.isMain) throw invalid("The Main Space uses the bot's face.");
    this.iconChoices.set(spaceId, clean ?? null);
    if (JSON.stringify(space.icon) === JSON.stringify(clean)) return;
    if (clean) this.updateSpace(spaceId, { icon: clean });
    else {
      const { icon: _icon, ...letter } = space;
      this.spaces = this.spaces.map((row) => row.id === spaceId ? letter : row);
      this.sync();
    }
    for (const listener of this.listeners) listener({ type: "spaceIconChanged", spaceId, icon: clean ?? null });
  }

  async redrawSpaceIcon(spaceId: string, description?: string, stagedColor?: SpaceIcon["color"]): Promise<void> {
    this.begin("redrawSpaceIcon");
    await this.drawIcon(spaceId, normalizeSpaceIconDescription(description), stagedColor);
  }

  private async drawIcon(spaceId: string, words?: string, stagedColor?: SpaceIcon["color"], automatic = false): Promise<void> {
    this.listed(spaceId);
    const space = this.space(spaceId);
    if (space.isMain) throw invalid("The Main Space uses the bot's face.");
    const original = this.iconChoices.get(spaceId);
    if (automatic && (original !== undefined || space.icon)) return;
    if (this.iconDrawings.has(spaceId)) throw new BottoServiceError({
      code: "conflict", message: "An icon is already being drawn for this Space.",
    });
    const drawing = {};
    this.iconDrawings.set(spaceId, drawing);
    try {
      this.sync();
      const svg = this.drawSpaceIcon ? await this.drawSpaceIcon(space.title, words)
        : '<svg><path d="M5 20V8L12 3L19 8V20Z"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>';
      if (this.iconDrawings.get(spaceId) !== drawing) return;
      if (this.iconChoices.get(spaceId) !== original) {
        if (automatic) return;
        throw new BottoServiceError({ code: "conflict", message: "Someone changed this Space's icon while it was being drawn." });
      }
      const icon = readSpaceIcon({
        svg, color: tileColorMatching(stagedColor)?.hex ?? space.icon?.color ?? derivedTileColor(spaceId).hex,
        origin: "auto", prompt: words,
      });
      if (!icon) throw invalid("The drawing could not be used as a Space icon.");
      if (!automatic) this.iconChoices.set(spaceId, icon);
      this.updateSpace(spaceId, { icon });
      for (const listener of this.listeners) listener({ type: "spaceIconChanged", spaceId, icon });
    } finally {
      if (this.iconDrawings.get(spaceId) === drawing) {
        this.iconDrawings.delete(spaceId);
        this.sync();
      }
    }
  }

  async setSpacePinned(spaceId: string, pinned: boolean, options: { readonly before?: string } = {}): Promise<readonly PinWrite[]> {
    this.begin("setSpacePinned");
    this.listed(spaceId);
    const space = this.space(spaceId);
    // As the engine's: nothing is keyed for a pin T3 would refuse, even for an archived Space that kept its pin.
    if (pinned && space.isArchived) throw invalid("That Space is archived or gone, so it can't be pinned.");
    if (space.isPinned === pinned) return [];
    if (pinned) {
      const { keyFirst, orderKey: pinOrder } = planNewPin(this.spaces, spaceId, options.before);
      for (const { id, orderKey } of keyFirst) this.updateSpace(id, { pinOrder: orderKey });
      this.updateSpace(spaceId, { isPinned: true, ...(pinOrder === undefined ? {} : { pinOrder }) });
      return [...keyFirst, { id: spaceId, orderKey: pinOrder }];
    } else {
      const { pinOrder: _pinOrder, ...unpinned } = space;
      this.replaceSpace({ ...unpinned, isPinned: false });
      return [];
    }
  }

  async movePinnedSpace(spaceId: string, options: { readonly before?: string }): Promise<readonly PinWrite[]> {
    this.begin("movePinnedSpace");
    const writes = planPinnedMove(this.spaces, spaceId, options.before);
    for (const { id, orderKey } of writes) this.updateSpace(id, { pinOrder: orderKey });
    return writes;
  }

  async setSpaceArchived(spaceId: string, archived: boolean): Promise<void> {
    this.begin("setSpaceArchived");
    this.listed(spaceId);
    if (this.space(spaceId).isMain && archived) throw invalid("The Main Space can't be archived.");
    this.updateSpace(spaceId, { isArchived: archived });
  }

  async markSpaceRead(spaceId: string): Promise<void> {
    this.begin("markSpaceRead");
    this.listed(spaceId);
    this.updateSpace(spaceId, { isUnread: false });
  }

  async setSpaceModel(spaceId: string, model: ModelOption): Promise<void> {
    this.begin("setSpaceModel");
    this.listed(spaceId);
    this.updateSpace(spaceId, { model: { providerInstanceId: model.providerInstanceId, model: model.modelId } });
  }

  // Conversation

  async markSpaceReadThrough(input: { readonly spaceId: string; readonly selection: string; readonly through: string }): Promise<void> {
    this.begin("markSpaceReadThrough");
    const { spaceId, selection, through } = input;
    this.requireSelection(spaceId, selection);
    const mark = typeof through === "string" ? Date.parse(through) : NaN;
    const latest = Date.parse(this.openConversation()?.visitMark ?? "");
    if (!(mark <= latest)) throw invalid("That read position is outside the conversation.");
    if (mark === latest) this.updateSpace(spaceId, { isUnread: false });
  }

  async send(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly text: string;
    readonly attachments: readonly Attachment[];
    readonly model?: ModelOption;
  }): Promise<void> {
    this.begin("send");
    this.requireSelection(input.spaceId, input.selection);
    const text = input.text.trim();
    if (!text && input.attachments.length === 0) throw invalid("Write a message or attach a file.");
    if (this.space(input.spaceId).isArchived) throw invalid("Unarchive this Space to send.");
    const conversation = this.conversation(input.spaceId);
    if (conversation.isWorking) {
      // Like T3's queue delivery: the message waits for the running turn.
      const id = this.makeID("queued");
      this.queuedAttachments.set(id, input.attachments);
      this.setConversation({
        ...conversation,
        queuedMessages: [...conversation.queuedMessages, { id, text, canEdit: true, isSteering: false }],
      });
      return;
    }
    this.startTurn(input.spaceId, text, input.attachments);
  }

  async stop(spaceId: string, selection: string): Promise<void> {
    this.begin("stop");
    this.requireSelection(spaceId, selection);
    this.interruptTurn(spaceId);
  }

  async steer({ spaceId, selection, turnId, text }: Parameters<BottoService["steer"]>[0]): Promise<void> {
    this.begin("steer");
    this.requireSelection(spaceId, selection);
    if (this.space(spaceId).isArchived || !text.trim()) throw invalid("Write a message in an open Space.");
    const conversation = this.conversation(spaceId);
    if (conversation.activeTurnId !== turnId) throw new BottoServiceError({ code: "conflict", message: "That turn has changed." });
    const message: Message = {
      id: this.makeID("message"), role: "user", text: text.trim(), timestamp: this.now().toISOString(), attachments: [],
    };
    this.setConversation({ ...conversation, messages: [...conversation.messages, message] });
  }

  async stopTurn({ spaceId, selection, turnId }: Parameters<BottoService["stopTurn"]>[0]): Promise<void> {
    this.begin("stopTurn");
    this.requireSelection(spaceId, selection);
    if (this.conversation(spaceId).activeTurnId !== turnId) {
      throw new BottoServiceError({ code: "conflict", message: "That turn has changed." });
    }
    this.interruptTurn(spaceId);
  }

  async replaceQueuedMessage(input: Parameters<BottoService["replaceQueuedMessage"]>[0]): Promise<void> {
    this.begin("replaceQueuedMessage");
    const { spaceId, selection, message } = input;
    this.requireSelection(spaceId, selection);
    const text = input.text.trim();
    if (this.space(spaceId).isArchived || !text) throw invalid("Write a message in an open Space.");
    const conversation = this.conversation(spaceId);
    const matches = conversation.queuedMessages.filter(({ id }) => id === message.id);
    const queued = matches[0];
    if (matches.length !== 1 || !queued?.canEdit || queued.isSteering || queued.text !== message.text) {
      throw new BottoServiceError({ code: "conflict", message: "That queued message has changed." });
    }
    this.setConversation({
      ...conversation, queuedMessages: conversation.queuedMessages.map((entry) => entry === queued ? { ...entry, text } : entry),
    });
  }

  private interruptTurn(spaceId: string): void {
    const conversation = this.conversation(spaceId);
    if (!conversation.isWorking) return;
    runtime.clearTimeout(this.replies.get(spaceId));
    this.replies.delete(spaceId);
    const { activeTurnId, ...previous } = conversation;
    this.setConversation({
      ...previous, isWorking: false, activity: { reaction: "failed" },
      ...(activeTurnId && { signal: { id: this.makeID("event"), kind: "stopped", turnId: activeTurnId } }),
    });
    this.updateSpace(spaceId, { status: "idle" });
    this.startQueuedTurn(spaceId);
  }

  async uploadAttachment(input: {
    readonly spaceId: string;
    readonly name: string;
    readonly mimeType: string;
    readonly data: Uint8Array;
  }, options?: AttachmentUploadOptions): Promise<Attachment> {
    this.begin("uploadAttachment");
    this.space(input.spaceId);
    this.listed(input.spaceId);
    const check = () => {
      if (options?.origin) this.requireSelection(input.spaceId, options.origin.selection);
      checkAttachmentUploadCancellation(options?.signal);
    };
    check();
    if (input.data.byteLength > attachmentByteLimit(input.mimeType)) throw invalid(`${input.name} is too large to attach.`);
    if (options !== undefined) {
      const issue = attachmentUploadIssue(input.name, input.mimeType, input.data.byteLength);
      if (issue) throw invalid(issue);
    }
    if (this.waitForAttachmentUpload) {
      await this.waitForAttachmentUpload(options?.signal);
      check();
    }
    const path = `uploads/${this.makeID("file")}/${input.name}`;
    this.files.set(path, { name: input.name, mimeType: input.mimeType, data: input.data.slice() });
    return { name: input.name, path, mimeType: input.mimeType, byteCount: input.data.byteLength };
  }

  async downloadAttachment(attachment: Attachment, options?: AttachmentDownloadOptions): Promise<DownloadedFile> {
    const signal = options?.signal;
    if (signal) {
      // Yield before the in-memory read so callers can cancel a pending download.
      await Promise.resolve();
      if (signal.aborted) throw new BottoServiceError({ code: "disconnected", message: "The file download was cancelled." });
    }
    this.begin("downloadAttachment");
    if (options?.spaceId !== undefined && options.spaceId !== this.selectedSpaceId) throw invalid("That file isn't in the open Space.");
    if (options?.origin !== undefined) requireAttachmentOrigin(this.openConversation(), options.origin);
    return clone(this.file(attachment.path));
  }

  async respondToRequest(input: {
    readonly spaceId: string;
    readonly selection: string;
    readonly requestId: string;
    readonly response: RequestResponse;
    readonly revision?: PendingRequest;
  }): Promise<void> {
    this.begin("respondToRequest");
    this.requireSelection(input.spaceId, input.selection);
    const conversation = this.conversation(input.spaceId);
    const matches = conversation.pendingRequests.filter((candidate) => candidate.id === input.requestId);
    const request = matches[0];
    if (!request) throw notFound("That request was already answered.");
    // ADR 0015: a repeated ID can't say which request it answers.
    if (matches.length > 1) throw invalid("This request shows up twice, so Botto can't tell which one to answer.");
    if (input.revision && !hasSameWireRevision(input.revision, request)) throw changedRequest();
    if (request.questions !== undefined || input.response.kind === "answers") {
      if (request.questions === undefined || input.response.kind !== "answers" ||
          !resolveQuestionAnswers(request.questions, input.response.answers)) throw invalid("Those answers aren't offered for this request.");
    } else if (input.response.kind === "choice") {
      const { choiceId } = input.response;
      if (!request.choices.some((choice) => choice.id === choiceId)) throw invalid("That choice isn't offered.");
    }
    const pendingRequests = conversation.pendingRequests.filter((candidate) => candidate.id !== input.requestId);
    this.setConversation({ ...conversation, pendingRequests }, pendingRequests.length === 0 ? { status: "idle" } : undefined);
  }

  // Bot setup, name and look

  async setUpBot(input: { readonly name: string; readonly look: BotLook }): Promise<Bot> {
    this.begin("setUpBot");
    const name = input.name.trim();
    if (!name) throw invalid("Your bot needs a name.");
    const edit = this.prepare(input.look);
    const mainSpace: Space = {
      id: this.makeID("thread-main"),
      title: name,
      isMain: true,
      isPinned: false,
      isArchived: false,
      isUnread: false,
      status: "idle",
      preview: "",
      updatedAt: this.now().toISOString(),
      hasMessages: false,
      createdAt: this.now().toISOString(),
      pendingRequests: [],
    };
    this.bot = {
      id: this.bot?.id ?? this.makeID("project"),
      name,
      description: this.bot?.description ?? "",
      status: "idle",
      lookRevision: this.bot?.lookRevision ?? 0,
      mainSpaceId: this.bot?.mainSpaceId ?? mainSpace.id,
    };
    this.saveLook(edit.look, edit.mirror);
    if (!this.spaces.some((space) => space.isMain)) {
      this.spaces = [mainSpace, ...this.spaces];
      this.conversations.set(mainSpace.id, {
        spaceId: mainSpace.id,
        messages: [],
        hasEarlierMessages: false,
        pendingRequests: [],
        queuedMessages: [],
        isWorking: false,
      });
    }
    return this.botResult();
  }

  async renameBot(name: string): Promise<Bot> {
    this.begin("renameBot");
    const trimmed = name.trim();
    if (!trimmed) throw invalid("Your bot needs a name.");
    const bot = this.requireBot();
    if (bot.name !== trimmed) this.attemptedLookMigration = false;
    this.bot = { ...bot, name: trimmed };
    return this.botResult();
  }

  async setLook(look: BotLook): Promise<Bot> {
    this.begin("setLook");
    this.requireBot();
    const edit = this.prepare(look);
    this.saveLook(edit.look, edit.mirror);
    return this.botResult();
  }

  private prepare(look: BotLook) {
    const edit = prepareLook(look, readLook(this.stored.look), validate);
    if (!edit) throw invalid("That look isn't valid.");
    return edit;
  }

  private saveLook(look: BotLook, mirror: AvatarMirror): void {
    const bot = this.requireBot();
    this.stored = clone(mergeLook(this.stored, look, mirror));
    this.bot = { ...bot, look: readLook(this.stored.look)!, lookRevision: (bot.lookRevision ?? 0) + 1 };
    this.writes++;
  }

  private ensureLook(): void {
    if (this.connection.state !== "connected" || !this.bot || this.bot.look || this.attemptedLookMigration) return;
    const avatar = this.stored.avatar;
    const hasAvatar = avatar !== null && typeof avatar === "object" && !Array.isArray(avatar);
    if (this.bot.name === "Botto" && !hasAvatar && !this.spaces.some((space) => space.hasMessages)) return;
    this.attemptedLookMigration = true;
    try {
      const look = migrateLook(avatar, validate) ?? rollLook();
      this.saveLook(look, mirrorV1(look, look.definition!));
    } catch {
      // As on the engine, a failed migration leaves this source showing the placeholder.
    }
  }

  // Bot brain

  async loadBrain(): Promise<BotBrain> {
    this.begin("loadBrain");
    return clone(this.brain);
  }

  async saveSoul(markdown: string, options?: { readonly expected?: string }): Promise<void> {
    this.begin("saveSoul");
    this.checkExpected(this.brain.soulMarkdown, options?.expected);
    this.brain = { ...this.brain, soulMarkdown: markdown };
  }

  async saveMemory(markdown: string, options?: { readonly expected?: string }): Promise<void> {
    this.begin("saveMemory");
    this.checkExpected(this.brain.memoryMarkdown, options?.expected);
    this.brain = { ...this.brain, memoryMarkdown: markdown };
  }

  async readSkill(relativePath: string): Promise<string> {
    this.begin("readSkill");
    const skill = this.skills.get(relativePath);
    if (skill === undefined) throw notFound("That skill is gone.");
    return skill;
  }

  // Outputs

  async listOutputs(): Promise<readonly OutputFile[]> {
    this.begin("listOutputs");
    return clone(this.outputs);
  }

  async downloadOutput(relativePath: string): Promise<DownloadedFile> {
    this.begin("downloadOutput");
    return clone(this.file(relativePath));
  }

  // Routines

  async listRoutines(): Promise<readonly Routine[]> {
    this.begin("listRoutines");
    return clone(this.routines);
  }

  async createRoutine(input: Parameters<BottoService["createRoutine"]>[0]): Promise<Routine> {
    this.begin("createRoutine");
    if (!input.prompt.trim()) throw invalid("A routine needs a prompt.");
    const name = input.name.trim() || "Routine";
    const { spaceId } = input;
    if (spaceId !== undefined) {
      this.listed(spaceId);
      if (this.space(spaceId).isArchived) throw notFound("This Space is no longer available.");
    }
    const destination = spaceId ?? this.addSpace(name).id;
    const routine: Routine = {
      id: this.makeID("routine"),
      name,
      prompt: input.prompt.trim(),
      schedule: input.schedule,
      enabled: true,
      spaceId: destination,
    };
    this.routines = [...this.routines, routine];
    return clone(routine);
  }

  async setRoutineEnabled(routineId: string, enabled: boolean): Promise<void> {
    this.begin("setRoutineEnabled");
    this.routine(routineId);
    this.routines = this.routines.map((routine) => (routine.id === routineId ? { ...routine, enabled } : routine));
  }

  async deleteRoutine(routineId: string): Promise<void> {
    this.begin("deleteRoutine");
    this.routine(routineId);
    this.routines = this.routines.filter((routine) => routine.id !== routineId);
  }

  // Workflow routines

  async listWorkflowRoutines(): Promise<readonly WorkflowRoutine[]> {
    this.begin("listWorkflowRoutines");
    return clone(this.workflowRoutines);
  }

  async proposeWorkflowRoutine(input: {
    readonly name: string;
    readonly prompt: string;
    readonly schedule: RoutineSchedule;
    readonly spaceId: string;
  }): Promise<WorkflowRoutineProposal> {
    this.begin("proposeWorkflowRoutine");
    this.space(input.spaceId);
    if (!input.prompt.trim()) throw invalid("A routine needs a prompt.");
    return {
      id: this.makeID("workflow"),
      name: input.name.trim() || "Routine",
      prompt: input.prompt.trim(),
      schedule: input.schedule,
      spaceId: input.spaceId,
    };
  }

  async turnOnWorkflowRoutine(proposal: WorkflowRoutineProposal): Promise<WorkflowRoutine> {
    this.begin("turnOnWorkflowRoutine");
    this.space(proposal.spaceId);
    const routine: WorkflowRoutine = { id: proposal.id, proposal, enabled: true, version: 1 };
    this.workflowRoutines = [...this.workflowRoutines.filter((existing) => existing.id !== proposal.id), routine];
    return clone(routine);
  }

  async setWorkflowRoutineEnabled(routine: WorkflowRoutine, enabled: boolean): Promise<WorkflowRoutine> {
    this.begin("setWorkflowRoutineEnabled");
    const current = this.workflowRoutines.find((existing) => existing.id === routine.id);
    const version = routine.enabled === enabled ? routine.version : routine.version + 1;
    if (current?.version === version) return clone(current);
    if (!current || current.version !== routine.version) throw workflowChanged();
    const updated = { ...current, enabled, version };
    this.workflowRoutines = this.workflowRoutines.map((existing) => (existing.id === routine.id ? updated : existing));
    return clone(updated);
  }

  async deleteWorkflowRoutine(routine: WorkflowRoutine): Promise<void> {
    this.begin("deleteWorkflowRoutine");
    const current = this.workflowRoutines.find((existing) => existing.id === routine.id);
    if (!current) return;
    if (current.version !== routine.version) throw workflowChanged();
    this.workflowRoutines = this.workflowRoutines.filter((existing) => existing.id !== routine.id);
  }

  async listWorkflowRoutineActivity(spaceId: string): Promise<readonly WorkflowRoutineActivity[]> {
    this.begin("listWorkflowRoutineActivity");
    this.space(spaceId);
    return clone(this.workflowActivity.get(spaceId) ?? []);
  }

  async answerWorkflowRoutineQuestion(
    question: WorkflowRoutineQuestion,
    choice: string,
  ): Promise<void> {
    this.begin("answerWorkflowRoutineQuestion");
    // As the engine does, a question is answered in the open Space it was asked in (ADR 0003).
    const spaceId = this.selectedSpaceId;
    if (spaceId === undefined) throw invalid("Open this Space again to continue.");
    const activity = this.workflowActivity.get(spaceId) ?? [];
    const run = activity.find((entry) => entry.id === question.runId);
    if (!run?.question) throw notFound("That Routine question changed or has already been answered.");
    if (!run.question.choices.includes(choice)) throw invalid("That choice isn't offered.");
    const answered: WorkflowRoutineActivity = { id: run.id, routineName: run.routineName, result: choice };
    this.workflowActivity.set(spaceId, activity.map((entry) => (entry.id === run.id ? answered : entry)));
    this.sync();
  }

  // Providers and models

  async checkProviders(): Promise<readonly ProviderStatus[]> {
    this.begin("checkProviders");
    return clone(this.providers);
  }

  async listModels(): Promise<readonly ModelOption[]> {
    this.begin("listModels");
    return clone(this.models);
  }

  async setDefaultModel(model: ModelOption | null): Promise<Bot> {
    this.begin("setDefaultModel");
    const { defaultModel: _previous, ...bot } = this.requireBot();
    this.bot = model ? { ...bot, defaultModel: { providerInstanceId: model.providerInstanceId, model: model.modelId } } : bot;
    return this.botResult();
  }

  subscribe(listener: (event: BottoEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Internals

  private load(source: FakeSeedName | FakeSeed): void {
    this.channel = "stable";
    this.updates = { version: fakeVersion, canCheck: true, found: { state: "upToDate" } };
    this.notificationBridge = undefined;
    this.cancelReplies();
    this.queuedAttachments.clear();
    this.iconDrawings.clear();
    this.iconChoices.clear();
    this.turnFailures = [];
    this.failures.clear();
    this.lostAcks.clear();
    this.mutations = [];
    this.selection = "";
    const seed = clone(source === "milo" ? makeMiloSeed(this.now()) : typeof source === "string" ? fakeSeeds[source] : source);
    this.connection = { state: this.startsConnected ? "connected" : "disconnected" };
    this.engine = freshEngine();
    this.portHeldBy = undefined;
    this.engineLines = [...fakeEngineLog];
    this.pairingRoutes = fakeRoutes;
    this.savedTunnel = "";
    this.pairingLifetimeMs = pairingMs;
    this.pairingLinks = [];
    this.phonePaired = false;
    this.stored = seed.botFile ?? {};
    this.writes = 0;
    this.attemptedLookMigration = false;
    const look = readLook(this.stored.look);
    this.bot = seed.bot && { ...seed.bot, ...(look && { look }) };
    let lastPinOrder: string | undefined;
    this.spaces = seed.spaces.map((space) => {
      if (!space.isPinned) return space;
      lastPinOrder = pinOrderKeyBetween(lastPinOrder);
      return lastPinOrder === undefined ? space : { ...space, pinOrder: lastPinOrder };
    });
    this.conversations = new Map(seed.conversations.map((conversation) => [conversation.spaceId, conversation]));
    this.selectedSpaceId = undefined;
    this.away.clear();
    this.mainReserved = false;
    this.spaces = this.spaces.map((space) => ({ ...space, pendingRequests: summaries(this.conversations.get(space.id)) }));
    this.brain = seed.brain;
    this.skills = new Map(Object.entries(seed.skills));
    this.outputs = seed.outputs.map(({ name, mimeType, relativePath }) => ({ name, mimeType, relativePath }));
    const files: Record<string, SeedFile> = {
      ...Object.fromEntries(seed.outputs.map((file) => [file.relativePath, file])),
      ...seed.files,
    };
    this.files = new Map();
    for (const [path, file] of Object.entries(files)) {
      const data = file.base64 === undefined
        ? new runtime.TextEncoder().encode(file.text ?? "")
        : Uint8Array.from(runtime.atob(file.base64), (character) => character.charCodeAt(0));
      this.files.set(path, { name: file.name, mimeType: file.mimeType, data });
    }
    this.routines = [...seed.routines];
    this.workflowRoutines = [...(seed.workflowRoutines ?? [])];
    this.workflowActivity = new Map(Object.entries(seed.workflowActivity ?? {}).map(([spaceId, runs]) => [spaceId, [...runs]]));
    this.providers = [...seed.providers];
    this.models = [...seed.models];
  }

  /** Runs the shared checks every operation but connection ones starts with. */
  private begin(method: BottoServiceMethod): void {
    this.take(method);
    if (this.connection.state !== "connected") {
      throw new BottoServiceError({ code: "disconnected", message: "Botto isn't connected." });
    }
  }

  /** A new engine run's log names the engine it runs, as the supervisor's does. */
  private startLog(): void {
    const override = this.engine.executableOverride;
    this.engineLines = [override ? `T3 engine: Settings override at ${override}` : fakeBundledEngine, "T3 Code server is ready."];
  }

  private take(method: BottoServiceMethod): void {
    const failure = this.failures.get(method)?.shift();
    if (failure) throw new BottoServiceError(failure);
  }

  /** Adds the person's message, starts a turn and schedules the bot's reply. */
  private startTurn(spaceId: string, text: string, attachments: readonly Attachment[]): void {
    const conversation = this.conversation(spaceId);
    const timestamp = this.now().toISOString();
    const message: Message = { id: this.makeID("message"), role: "user", text, timestamp, attachments };
    this.setConversation({
      ...conversation,
      messages: [...conversation.messages, message],
      isWorking: true,
      activeTurnId: this.makeID("turn"),
      signal: { id: this.makeID("event"), kind: "turnStarted" },
      activity: { phase: "thinking", workStartedAt: timestamp, phaseStartedAt: timestamp },
    });
    const space = this.space(spaceId);
    // T3 names an untitled thread from its first message.
    const firstLine = text.split("\n")[0] ?? "";
    const title =
      space.title === "New thread" && !space.hasMessages && firstLine
        ? { title: Array.from(firstLine).slice(0, 40).join("") }
        : {};
    this.updateSpace(spaceId, { ...title, status: "working", hasMessages: true, preview: text, updatedAt: timestamp });
    if (!space.isMain && space.title === "New thread" && !space.hasMessages) {
      void this.drawIcon(spaceId, undefined, undefined, true).catch(() => {});
    }
    const failure = this.turnFailures.shift();
    this.replies.set(
      spaceId,
      runtime.setTimeout(() => {
        this.replies.delete(spaceId);
        if (failure) this.failTurn(spaceId, failure);
        else this.reply(spaceId, text ? `You said: ${text}` : "Thanks, I have your file.");
      }, this.replyDelayMs),
    );
  }

  /** The turn ends in a failure, which the conversation keeps with the engine's words. */
  private failTurn(spaceId: string, failure: RunFailure & { readonly text: string }): void {
    const conversation = this.conversations.get(spaceId);
    if (!conversation) return;
    const { text, ...reason } = failure;
    const timestamp = this.now().toISOString();
    const { activeTurnId: _turn, ...stopped } = conversation;
    this.setConversation({
      ...stopped,
      messages: [...conversation.messages, { id: this.makeID("message"), role: "failure", text, timestamp, attachments: [], failure: reason }],
      isWorking: false,
      activity: { reaction: "failed" },
      signal: { id: this.makeID("event"), kind: "failed" },
    });
    this.updateSpace(spaceId, { status: conversation.pendingRequests.length > 0 ? "waiting" : "idle", updatedAt: timestamp });
    this.startQueuedTurn(spaceId);
  }

  /** Starts the next queued message once a turn ends. */
  private startQueuedTurn(spaceId: string): void {
    const conversation = this.conversation(spaceId);
    const [next, ...rest] = conversation.queuedMessages;
    if (!next) return;
    const attachments = this.queuedAttachments.get(next.id) ?? [];
    this.queuedAttachments.delete(next.id);
    this.setConversation({ ...conversation, queuedMessages: rest });
    this.startTurn(spaceId, next.text, attachments);
  }

  /** A started engine takes up messages that were waiting behind an interrupted turn. */
  private resumeQueuedTurns(): void {
    for (const conversation of [...this.conversations.values()]) {
      if (!conversation.isWorking && conversation.queuedMessages.length > 0) this.startQueuedTurn(conversation.spaceId);
    }
  }

  /** An engine that stops ends its running turns, as stopping each would. */
  private interruptTurns(): void {
    for (const [spaceId, timer] of this.replies) {
      runtime.clearTimeout(timer);
      this.replies.delete(spaceId);
      const conversation = this.conversations.get(spaceId);
      if (conversation) {
        const { activeTurnId: _turn, signal: _signal, ...ended } = conversation;
        this.setConversation({ ...ended, isWorking: false, activity: { reaction: "failed" } });
      }
      this.updateSpace(spaceId, { status: "idle" });
    }
  }

  private cancelReplies(): void {
    for (const timer of this.replies.values()) runtime.clearTimeout(timer);
    this.replies.clear();
  }

  private reply(spaceId: string, text: string): void {
    const conversation = this.conversations.get(spaceId);
    if (!conversation) return;
    // As on the engine, a visit marks only the messages that were already there.
    if (this.replies.has(spaceId)) {
      // A reply from elsewhere, such as a routine, while a turn runs: add it without ending the turn.
      const timestamp = this.now().toISOString();
      this.setConversation({
        ...conversation,
        messages: [...conversation.messages, { id: this.makeID("message"), role: "assistant", text, timestamp, attachments: [] }],
        ...(text && { signal: { id: this.makeID("event"), kind: "replyText" } }),
      });
      this.updateSpace(spaceId, { preview: text, updatedAt: timestamp, hasMessages: true, isUnread: true });
      return;
    }
    const timestamp = this.now().toISOString();
    const { activeTurnId: _turn, ...finished } = conversation;
    this.setConversation({
      ...finished,
      messages: [
        ...conversation.messages,
        { id: this.makeID("message"), role: "assistant", text, timestamp, attachments: [] },
      ],
      isWorking: false,
      activity: { reaction: "succeeded" },
      signal: { id: this.makeID("event"), kind: "succeeded" },
    });
    this.updateSpace(spaceId, {
      status: conversation.pendingRequests.length > 0 ? "waiting" : "idle",
      preview: text,
      updatedAt: timestamp,
      hasMessages: true,
      isUnread: true,
    });
    this.startQueuedTurn(spaceId);
  }

  private checkExpected(current: string, expected: string | undefined): void {
    if (expected !== undefined && expected !== current) {
      throw new BottoServiceError({
        code: "conflict",
        message: "This changed somewhere else since you opened it.",
        currentText: current,
      });
    }
  }

  private space(spaceId: string): Space {
    const found = this.spaces.find((space) => space.id === spaceId);
    if (!found) throw notFound("That Space is gone.");
    return found;
  }

  /** As the engine's, a Space off the list takes no changes from the person, though its own work goes on. */
  private listed(spaceId: string): void {
    if (this.away.has(spaceId)) throw notFound("This Space is no longer available.");
  }

  /** ADR 0003: a conversation action needs the opening it was taken on. */
  private requireSelection(spaceId: string, selection: string): void {
    if (spaceId !== this.selectedSpaceId || selection !== this.selection) throw invalid("Open this Space again to continue.");
  }

  /** The open Space's conversation, as this opening shows it. */
  private openConversation(): Conversation | undefined {
    const conversation = this.selectedSpaceId === undefined ? undefined : this.conversations.get(this.selectedSpaceId);
    if (!conversation) return undefined;
    const visitMark = conversation.messages.at(-1)?.timestamp;
    return { ...conversation, selection: this.selection, ...(visitMark === undefined ? {} : { visitMark }) };
  }

  private conversation(spaceId: string): StoredConversation {
    this.space(spaceId);
    const found = this.conversations.get(spaceId);
    if (!found) throw notFound("That Space is gone.");
    return found;
  }

  private file(path: string): DownloadedFile {
    const found = this.files.get(path);
    if (!found) throw notFound("That file is gone.");
    return found;
  }

  private routine(routineId: string): Routine {
    const found = this.routines.find((routine) => routine.id === routineId);
    if (!found) throw notFound("That routine is gone.");
    return found;
  }

  private requireBot(): Bot {
    if (!this.bot) throw new BottoServiceError({ code: "unavailable", message: "Set up your bot first." });
    return this.bot;
  }

  private updateSpace(spaceId: string, fields: Partial<Space>): void {
    this.replaceSpace({ ...this.space(spaceId), ...fields });
  }

  private replaceSpace(updated: Space): void {
    this.spaces = this.spaces.map((space) => (space.id === updated.id ? updated : space));
    this.sync();
  }

  private setConversation(conversation: StoredConversation, spaceStatus?: Pick<Space, "status">): void {
    this.conversations.set(conversation.spaceId, conversation);
    // The Space list carries what each Space is waiting on.
    const pendingRequests = summaries(conversation);
    this.spaces = this.spaces.map((space) => (space.id === conversation.spaceId ? { ...space, ...spaceStatus, pendingRequests } : space));
    this.sync();
  }

  private botResult(): Bot {
    this.sync();
    return clone(this.shownBot(this.requireBot()));
  }

  /** The bot as windows see it: the host's first-run rule, which reads bot.json, rides along. */
  private shownBot(bot: Bot): Bot {
    const { needsSetup: _rule, ...rest } = bot;
    const avatar = this.stored.avatar;
    const hasAvatar = avatar !== null && typeof avatar === "object" && !Array.isArray(avatar);
    const fresh = bot.name === "Botto" && !bot.look && !hasAvatar && !this.spaces.some((space) => space.hasMessages);
    return fresh ? { ...rest, needsSetup: true } : rest;
  }

  /**
   * Tells the windows whatever changed since they were last told. A dropped
   * connection tells them nothing but that and the engine; reconnecting catches them up.
   */
  private sync(): void {
    // The engine runs whether or not Botto is connected to it.
    this.deliver({ type: "engine", engine: this.engine });
    this.deliver({ type: "engineLog", lines: this.engineLines });
    this.deliver({ type: "connection", connection: this.connection });
    if (this.connection.state !== "connected") {
      // Like the engine, a window without a connection has no open Space; reconnecting opens it again.
      if (this.deliver({ type: "selection", spaceId: null })) {
        this.delivered.delete("conversation");
        this.delivered.delete("workflowRoutineActivity");
      }
      return;
    }
    this.ensureLook();
    const spaceId = this.selectedSpaceId ?? null;
    this.deliver({ type: "bot", bot: this.bot ? this.shownBot(this.bot) : null });
    this.deliver({ type: "spaces", spaces: this.listedSpaces() });
    if (this.deliver({ type: "selection", spaceId })) {
      // A window drops the open conversation when the selection changes; send it again.
      this.delivered.delete("conversation");
      this.delivered.delete("workflowRoutineActivity");
    }
    const conversation = this.openConversation();
    if (conversation) this.deliver({ type: "conversation", conversation });
    if (spaceId !== null) {
      this.deliver({ type: "workflowRoutineActivity", spaceId, activity: this.workflowActivity.get(spaceId) ?? [] });
    }
  }

  private listedSpaces(): Space[] {
    return this.spaces.filter((space) => !this.away.has(space.id)).sort(compareSpaces).map((space) =>
      this.connection.state === "connected" && this.iconDrawings.has(space.id) ? { ...space, isDrawingIcon: true } : space);
  }

  private deliver(event: BottoEvent): boolean {
    if (this.muted) return false;
    const key = JSON.stringify(event);
    if (this.delivered.get(event.type) === key) return false;
    this.delivered.set(event.type, key);
    for (const listener of this.listeners) listener(clone(event));
    return true;
  }

  private makeID(prefix: string): string {
    return `${prefix}-fake-${this.nextID++}`;
  }
}

function summaries(conversation: StoredConversation | undefined): PendingRequestSummary[] {
  return (conversation?.pendingRequests ?? []).map(({ id, kind, title }) => ({ id, kind, title }));
}

function clone<T>(value: T): T {
  return runtime.structuredClone(value);
}

function invalid(message: string): BottoServiceError {
  return new BottoServiceError({ code: "invalid", message });
}

/** Like BottoCore's `respond`: an answer goes only to the request the person read. */
function changedRequest(): BottoServiceError {
  return new BottoServiceError({ code: "conflict", message: "This request changed since you read it, so your answer wasn't sent." });
}

function notFound(message: string): BottoServiceError {
  return new BottoServiceError({ code: "notFound", message });
}

function workflowChanged(): BottoServiceError {
  return new BottoServiceError({ code: "failed", message: "This Routine changed on the host. Refresh Routines and try again." });
}

function validate(definition: unknown) {
  const result = validateAvatar(definition);
  return result.ok ? result.value : undefined;
}
