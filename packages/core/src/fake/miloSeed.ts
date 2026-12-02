import type { Message, PendingRequest } from "../contract/model.ts";
import { chooseLook, mirrorV1 } from "../domain/look.ts";
import { canvasFiles, canvasNotes, canvasPath, canvasReply } from "./miloCanvas.ts";
import type { FakeSeed } from "./seed.ts";

const miloLook = chooseLook(undefined, { shape: "bot", color: "#ff6a1a", texture: "flat" });

const approval: PendingRequest = {
  id: "demo-approval",
  kind: "approval",
  title: "Send the check-in note?",
  detail: "To: Jordan\n\nCould we move our check-in to Thursday at 2? That gives us time to finish the proposal first.",
  choices: [{ id: "once", label: "Allow once" }, { id: "deny", label: "Keep draft" }],
};

export function makeMiloSeed(now: Date): FakeSeed {
  const at = (secondsAgo: number) => new Date(now.getTime() - secondsAgo * 1_000).toISOString();
  const message = (id: string, role: Message["role"], text: string, age: number): Message & { timestamp: string } =>
    ({ id, role, text, timestamp: at(age), attachments: [] });

  const samples = [
    { id: "milo", title: "Main Space", pendingRequests: [approval], messages: [
      message("m1", "user", "Help me get a handle on tomorrow.", 900),
      message("m2", "assistant", "A little breathing room for tomorrow.\n\nYour first meeting is at 10. I’d keep the hour before it for the proposal. It’s the one thing that will make the rest of the day easier.", 850),
      message("m3", "assistant", "I also drafted a note to move the project check-in to Thursday. Take a look before it goes anywhere.", 180),
    ] },
    { id: "scout", title: "Weekend research", messages: [
      message("s1", "user", "Find a quiet spot for a long weekend. Somewhere with good walks.", 1800),
      { ...message("s2", "tool", "Compared trails, train routes, and places to stay.", 1500), toolName: "Research" },
      message("s3", "assistant", "Three directions I’d explore:\n\n**Hudson**: easy train, small galleries, a slow morning by the river.\n\n**Cold Spring**: best for a real hike without a car.\n\n**Beacon**: a good mix of art, walks, and coffee.\n\nI’d start with Cold Spring if being outside is the point.", 1200),
    ] },
    { id: "iris", title: "Writing desk", messages: [
      message("i1", "user", "Can you make this introduction sound less formal?", 4000),
      message("i2", "assistant", "Here’s a lighter opening:\n\n“We’ve been thinking about a simpler way to do this. Here’s what we tried, what surprised us, and where we’re going next.”\n\nIt gets to the idea sooner and gives people a reason to keep reading.", 3600),
    ] },
    { id: "atlas", title: "Saturday plans", messages: [
      message("a1", "assistant", "Saturday, without overplanning it.\n\nStart at the market around 9. Walk along the water after coffee. Lunch is a short walk away, and the afternoon is yours.\n\nWant me to find a rainy-day alternative?", 8000),
    ] },
    { id: "canvas", title: "Project update", messages: [
      {
        ...message("canvas-request", "user", "Build a small project update with a dashboard, a diagram, and files I can keep.", 60),
        attachments: [{
          name: canvasNotes.name,
          mimeType: canvasNotes.mimeType,
          path: `${canvasPath}/${canvasNotes.name}`,
          byteCount: canvasNotes.text.length,
        }],
      },
      message("canvas-rich-reply", "assistant", canvasReply, 0),
    ] },
    { id: "demo-milo-weekend", title: "Weekend plan", messages: [
      message("demo-milo-weekend-welcome", "assistant", "Keep Saturday open for a long walk and a late lunch.", 0),
    ] },
    { id: "demo-milo-research", title: "Research notes", messages: [
      message("demo-milo-research-welcome", "assistant", "A separate place to gather sources and follow up on ideas.", 0),
    ] },
  ];

  return {
    botFile: { look: miloLook, avatar: mirrorV1(miloLook, miloLook.definition!) },
    bot: {
      id: "milo", name: "Milo", mainSpaceId: "milo", status: "waiting", lookRevision: 1,
      description: "Turns loose ends into a clear next step.",
    },
    brain: {
      soulMarkdown: "I turn loose ends into a clear next step.",
      memoryMarkdown: "This workspace contains sample projects.",
      workspaceRoot: "/demo",
      skills: [],
    },
    spaces: samples.map(({ id, title, messages, pendingRequests = [] }) => ({
      id, title, isMain: id === "milo", isPinned: id === "canvas", isArchived: false, isUnread: false,
      status: pendingRequests.length ? "waiting" : "idle",
      preview: messages.at(-1)!.text.split("\n")[0]!,
      updatedAt: messages.at(-1)!.timestamp,
      hasMessages: true,
      pendingRequests: [],
    })),
    conversations: samples.map(({ id, messages, pendingRequests = [] }) => ({
      spaceId: id, messages, pendingRequests, hasEarlierMessages: false, queuedMessages: [], isWorking: false,
    })),
    skills: {},
    files: Object.fromEntries(canvasFiles.map((file) => [`${canvasPath}/${file.name}`, file])),
    outputs: canvasFiles.map((file) => ({ ...file, relativePath: `outputs/${file.name}` })),
    routines: [],
    providers: [],
    models: [],
  };
}
