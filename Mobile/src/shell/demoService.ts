import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import type { Space } from "@botto/core/contract";

export const demoWorkspaceScope = "demo:pip";

export function demoService() {
  const service = new FakeBottoService();
  if (process.env.EXPO_PUBLIC_BOTTO_DEMO_SMOKE === "1") {
    const seed = fakeSeeds.default;
    service.reset({
      ...seed,
      conversations: seed.conversations.map((conversation) =>
        conversation.spaceId === "thread-lisbon"
          ? {
              ...conversation,
              messages: conversation.messages.map((message) =>
                message.id === "lisbon-1" ? { ...message, text: "W111 reuse-lane planted failure." } : message),
            }
          : conversation),
    });
  }
  if (process.env.EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS !== "1") return service;

  // Start one pin short of More so the device flow can change visibility
  // through the Spaces panel. Each launch gets its own in-memory fixture.
  const seed = fakeSeeds.default;
  const pins: Space[] = ["Studio plans", "Weekend research", "Weekend plan"].map((title, index) => ({
    id: `tab-demo-${index}`,
    title,
    isMain: false,
    isPinned: true,
    isArchived: false,
    isUnread: false,
    status: "idle",
    preview: "",
    hasMessages: false,
    pendingRequests: [],
  }));
  service.reset({
    ...seed,
    spaces: [...seed.spaces, ...pins],
    conversations: [
      ...seed.conversations,
      ...pins.map(({ id }) => ({
        spaceId: id,
        messages: [],
        hasEarlierMessages: false,
        pendingRequests: [],
        queuedMessages: [],
        isWorking: false,
      })),
    ],
  });
  return service;
}
