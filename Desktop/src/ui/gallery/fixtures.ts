/** Sample data for the gallery's components and shell windows. */
import type { BotLook, PendingRequest, ServiceSnapshot, Space } from "@botto/core/contract";
import type { BottoService } from "@botto/core/contract";
import { catalogShape } from "../avatar/index.ts";

/** Pip's look: the fluffy orange mug. */
export const pipLook: BotLook = {
  v: 2,
  shape: "mug",
  definition: catalogShape("mug")!.definition,
  color: "#ff6a1a",
  texture: "fluffy",
  mood: "neutral",
  origin: "chosen",
};

const space = (fields: Partial<Space> & Pick<Space, "id" | "title">): Space => ({
  isMain: false,
  isPinned: false,
  isArchived: false,
  isUnread: false,
  status: "idle",
  preview: "",
  hasMessages: true,
  pendingRequests: [],
  ...fields,
});

export const spaces: readonly Space[] = [
  space({ id: "main", title: "Pip", isMain: true, isUnread: true, preview: "Morning! Your week is planned — three things need a decision." }),
  space({ id: "kitchen", title: "Kitchen renovation", isPinned: true, isUnread: true, status: "waiting", preview: "Can I run the quote comparison?" }),
  space({ id: "japan", title: "Japan trip", isUnread: true, preview: "Found three ryokan under ¥30k a night." }),
  space({ id: "running", title: "Running plan", status: "working", preview: "Rebuilding next week around your race…" }),
  space({ id: "books", title: "Book club", preview: "Next pick: “The Overstory”." }),
  space({ id: "old", title: "Old errands", isArchived: true, preview: "Done." }),
];

export const approval: PendingRequest = {
  id: "approve",
  kind: "approval",
  title: "Run a script to compare the quotes?",
  detail: "python3 compare_quotes.py quotes/*.pdf",
  choices: [
    { id: "once", label: "Allow once" },
    { id: "always", label: "Always allow in this Space" },
    { id: "deny", label: "Don’t allow" },
  ],
};

export const question: PendingRequest = {
  id: "budget",
  kind: "question",
  title: "Which budget should I plan around?",
  detail: "",
  allowsTextAnswer: true,
  choices: [
    { id: "low", label: "Under $18k" },
    { id: "mid", label: "$18–22k" },
    { id: "any", label: "Whatever looks best" },
  ],
};

export const unsupported: PendingRequest = {
  id: "form",
  kind: "unsupported",
  title: "Fill in the contractor’s form?",
  detail: "This request needs the full Space to answer.",
  choices: [],
};

export const snapshot: ServiceSnapshot = {
  engine: { state: "running", executableOverride: "", routes: {} },
  connection: { state: "connected" },
  bot: {
    id: "bot",
    name: "Pip",
    description: "",
    status: "waiting",
    look: pipLook,
    mainSpaceId: "main",
  },
  spaces,
  selectedSpaceId: "kitchen",
  conversation: {
    spaceId: "kitchen",
    selection: "kitchen-1",
    messages: [
      { id: "m1", role: "user", text: "Here are the three quotes. Which is best?", attachments: [] },
      {
        id: "m2",
        role: "assistant",
        text: "I can compare them line by line. I’d like to run a small script over the PDFs first.",
        attachments: [],
      },
    ],
    hasEarlierMessages: false,
    pendingRequests: [approval],
    queuedMessages: [],
    isWorking: false,
  },
};

/** A service that does nothing, for windows that only show a state. */
export const idleService = new Proxy({} as BottoService, {
  get: (_target, name) => (name === "then" ? undefined : name === "subscribe" ? () => () => {} : async () => (name === "engineLog" ? sampleLog : undefined)),
});

export const sampleLog: readonly string[] = [
  "Botto runs the bundled engine: T3Engine/bin/t3",
  "INFO starting T3 Code server on port 3774",
  "ERROR listen EADDRINUSE: address already in use 0.0.0.0:3774",
];
