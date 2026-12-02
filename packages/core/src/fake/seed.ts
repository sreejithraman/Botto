import type {
  Bot,
  BotBrain,
  Conversation,
  ModelOption,
  OutputFile,
  ProviderStatus,
  Routine,
  Space,
  WorkflowRoutine,
  WorkflowRoutineActivity,
} from "../contract/model.ts";
import { chooseLook, mirrorV1 } from "../domain/look.ts";
import { makeMiloSeed } from "./miloSeed.ts";
import { richConversation, richSeedFiles, richSpace, type SeedFile } from "./richSeed.ts";

/** Which starting world the fake holds. */
export type FakeSeedName =
  /** A set-up bot with its Main Space and a few Spaces. */
  | "default"
  /**
   * A fresh install, as the engine reports one: connected, a bot with the
   * default name and no look that nobody has set up, and no Spaces yet.
   */
  | "fresh"
  /** The default world plus a Space of rich replies and the files they name (richSeed.ts). */
  | "rich"
  /** The phone's separate demo workspace. */
  | "milo"
  /** Pip before look v2, with a deliberate teal squircle. */
  | "legacy"
  /** The default world plus a workflow routine waiting on a question, for the bot's page. */
  | "bot"
  /** The default world on a Mac where nothing can answer: Claude signed out, Codex not installed, no models (W34). */
  | "noProvider";

export interface FakeSeed {
  readonly bot?: Omit<Bot, "look">;
  readonly botFile?: { readonly look?: unknown; readonly avatar?: unknown };
  readonly spaces: readonly Space[];
  /** Each opening of a Space gives its conversation a new `selection`. */
  readonly conversations: readonly Omit<Conversation, "selection">[];
  readonly brain: BotBrain;
  readonly skills: Readonly<Record<string, string>>;
  readonly outputs: readonly (OutputFile & ({ readonly text: string } | { readonly base64: string }))[];
  /** Host files beyond the outputs, by path, such as the files replies name. */
  readonly files?: Readonly<Record<string, SeedFile>>;
  readonly routines: readonly Routine[];
  readonly workflowRoutines?: readonly WorkflowRoutine[];
  /** Recent workflow routine runs, by Space ID. */
  readonly workflowActivity?: Readonly<Record<string, readonly WorkflowRoutineActivity[]>>;
  readonly providers: readonly ProviderStatus[];
  readonly models: readonly ModelOption[];
}

const at = (minutesAgo: number): string =>
  new Date(Date.UTC(2026, 10, 29, 12, 0) - minutesAgo * 60_000).toISOString();

const models: readonly ModelOption[] = [
  {
    id: "claude:opus",
    providerInstanceId: "claude",
    providerName: "Claude",
    modelId: "claude-opus",
    label: "Claude Opus",
  },
  {
    id: "codex:gpt",
    providerInstanceId: "codex",
    providerName: "Codex",
    modelId: "gpt-codex",
    label: "GPT Codex",
  },
];

const providers: readonly ProviderStatus[] = [
  { id: "claude", driver: "claudeAgent", state: "ready" },
  { id: "codex", driver: "codex", state: "needsSignIn" },
];

const brain: BotBrain = {
  soulMarkdown: "# Pip\n\nWarm, brief and practical. Asks before doing anything irreversible.\n",
  memoryMarkdown: "- Prefers metric units.\n- Planning a trip to Lisbon in March.\n",
  skills: ["skills/trip-planner/SKILL.md", "skills/weekly-review/SKILL.md"],
  workspaceRoot: "/Users/fake/.botto/t3-server/workspaces/pip",
};

const skills: Readonly<Record<string, string>> = {
  "skills/trip-planner/SKILL.md": "# Trip planner\n\nBuild day-by-day plans with travel times.\n",
  "skills/weekly-review/SKILL.md": "# Weekly review\n\nSummarize the week every Friday.\n",
};

export const mainSpaceId = "thread-main";

function space(fields: Partial<Space> & Pick<Space, "id" | "title">): Space {
  return {
    isMain: false,
    isPinned: false,
    isArchived: false,
    isUnread: false,
    status: "idle",
    preview: "",
    hasMessages: true,
    // The fake fills these from each Space's conversation as it loads.
    pendingRequests: [],
    ...fields,
  };
}

const mug = chooseLook(undefined, { shape: "mug", color: "#ff6a1a", texture: "fluffy" });
const defaultSeed: FakeSeed = {
  botFile: { look: mug, avatar: mirrorV1(mug, mug.definition!) },
  bot: {
    id: "project-pip",
    name: "Pip",
    description: "A helpful bot.",
    status: "waiting",
    lookRevision: 1,
    defaultModel: { providerInstanceId: "claude", model: "claude-opus" },
    mainSpaceId,
  },
  spaces: [
    space({
      id: mainSpaceId,
      createdAt: at(60 * 24 * 60),
      title: "Pip",
      isMain: true,
      preview: "Morning! Your Lisbon flights are on hold until Friday.",
      updatedAt: at(5),
    }),
    space({
      id: "thread-lisbon",
      createdAt: at(60 * 24 * 20),
      title: "Lisbon trip",
      isPinned: true,
      preview: "Day 2 could start at the Alfama viewpoints.",
      updatedAt: at(40),
    }),
    space({
      id: "thread-garden",
      createdAt: at(60 * 24 * 30),
      title: "Garden plan",
      isUnread: true,
      status: "waiting",
      preview: "May I order the seed trays?",
      updatedAt: at(90),
    }),
    space({
      id: "thread-taxes",
      createdAt: at(60 * 24 * 10),
      title: "Tax documents",
      preview: "All twelve receipts are filed.",
      updatedAt: at(60 * 26),
    }),
    space({
      id: "thread-old",
      createdAt: at(60 * 24 * 40),
      title: "Old ideas",
      isArchived: true,
      preview: "Saved for later.",
      updatedAt: at(60 * 24 * 12),
    }),
  ],
  conversations: [
    {
      spaceId: mainSpaceId,
      messages: [
        { id: "main-1", role: "user", text: "Good morning!", timestamp: at(6), attachments: [] },
        {
          id: "main-2",
          role: "assistant",
          text: "Morning! Your Lisbon flights are on hold until Friday.",
          timestamp: at(5),
          attachments: [],
        },
      ],
      hasEarlierMessages: false,
      pendingRequests: [],
      queuedMessages: [],
      isWorking: false,
    },
    {
      spaceId: "thread-lisbon",
      messages: [
        {
          id: "lisbon-1",
          role: "user",
          text: "Plan three days in Lisbon.",
          timestamp: at(45),
          attachments: [],
        },
        {
          id: "lisbon-2",
          role: "assistant",
          text: "Here is a first plan. Day 2 could start at the Alfama viewpoints.",
          timestamp: at(40),
          attachments: [
            { name: "lisbon-plan.md", path: "outputs/lisbon-plan.md", mimeType: "text/markdown", byteCount: 64 },
          ],
        },
      ],
      hasEarlierMessages: true,
      pendingRequests: [],
      queuedMessages: [],
      isWorking: false,
    },
    {
      spaceId: "thread-garden",
      messages: [
        {
          id: "garden-1",
          role: "user",
          text: "Help me start tomatoes from seed.",
          timestamp: at(95),
          attachments: [],
        },
        {
          id: "garden-2",
          role: "assistant",
          text: "May I order the seed trays?",
          timestamp: at(90),
          attachments: [],
        },
      ],
      hasEarlierMessages: false,
      pendingRequests: [
        {
          id: "request-trays",
          kind: "approval",
          title: "Order seed trays",
          detail: "Spend $18 at the garden store.",
          choices: [
            { id: "accept", label: "Allow" },
            { id: "decline", label: "Decline" },
          ],
        },
      ],
      queuedMessages: [],
      isWorking: false,
    },
    {
      spaceId: "thread-taxes",
      messages: [
        {
          id: "taxes-1",
          role: "assistant",
          text: "All twelve receipts are filed.",
          timestamp: at(60 * 26),
          attachments: [],
        },
      ],
      hasEarlierMessages: false,
      pendingRequests: [],
      queuedMessages: [],
      isWorking: false,
    },
    {
      spaceId: "thread-old",
      messages: [
        {
          id: "old-1",
          role: "assistant",
          text: "Saved for later.",
          timestamp: at(60 * 24 * 12),
          attachments: [],
        },
      ],
      hasEarlierMessages: false,
      pendingRequests: [],
      queuedMessages: [],
      isWorking: false,
    },
  ],
  brain,
  skills,
  outputs: [
    {
      name: "lisbon-plan.md",
      relativePath: "outputs/lisbon-plan.md",
      mimeType: "text/markdown",
      text: "# Lisbon\n\n- Day 1: Baixa\n- Day 2: Alfama\n- Day 3: Belém\n",
    },
    {
      name: "chart.html",
      relativePath: "outputs/chart.html",
      mimeType: "text/html",
      text: "<!doctype html><title>Chart</title><p>Rainfall by month</p>",
    },
  ],
  routines: [
    {
      id: "routine-review",
      name: "Weekly review",
      prompt: "Summarize my week.",
      schedule: { hour: 17, minute: 0, days: [5] },
      enabled: true,
      nextRunAt: "2026-12-04T17:00:00.000Z",
    },
  ],
  providers,
  models,
};

const freshSeed: FakeSeed = {
  bot: { id: "project-fresh", name: "Botto", description: "", status: "idle" },
  spaces: [],
  conversations: [],
  brain: { soulMarkdown: "", memoryMarkdown: "", skills: [], workspaceRoot: brain.workspaceRoot },
  skills: {},
  outputs: [],
  routines: [],
  providers: [
    { id: "claude", driver: "claudeAgent", state: "needsSignIn" },
    { id: "codex", driver: "codex", state: "notInstalled" },
  ],
  models: [],
};

const richSeed: FakeSeed = {
  ...defaultSeed,
  spaces: [richSpace, ...defaultSeed.spaces],
  conversations: [richConversation, ...defaultSeed.conversations],
  files: richSeedFiles,
};

const waterPlants = {
  id: "workflow-water",
  name: "Water the seedlings",
  prompt: "Check the forecast and remind me to water the seedlings.",
  schedule: { hour: 7, minute: 30, days: [1, 3, 5] },
  spaceId: "thread-garden",
};

const botSeed: FakeSeed = {
  ...defaultSeed,
  workflowRoutines: [{ id: waterPlants.id, proposal: waterPlants, enabled: true, version: 1 }],
  workflowActivity: {
    "thread-garden": [
      {
        id: "run-water-1",
        routineName: waterPlants.name,
        question: {
          routineId: waterPlants.id,
          runId: "run-water-1",
          title: "Rain is likely today. Water the seedlings anyway?",
          choices: ["Water them", "Skip today"],
        },
      },
    ],
  },
};

export const fakeSeeds: Readonly<Record<FakeSeedName, FakeSeed>> = {
  default: defaultSeed,
  fresh: freshSeed,
  rich: richSeed,
  get milo() { return makeMiloSeed(new Date()); },
  legacy: {
    ...defaultSeed,
    botFile: { avatar: { shape: "squircle", color: "hsl(180 68% 58%)", custom: true, imageKind: "shape" } },
  },
  bot: botSeed,
  noProvider: {
    ...defaultSeed,
    // Nothing can answer, so the engine lists no models.
    models: [],
    providers: [
      { id: "claude", driver: "claudeAgent", state: "needsSignIn" },
      { id: "codex", driver: "codex", state: "notInstalled" },
    ],
  },
};

export function isFakeSeedName(value: unknown): value is FakeSeedName {
  return typeof value === "string" && Object.hasOwn(fakeSeeds, value);
}
