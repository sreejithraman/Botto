import type { BotStatus, Conversation, Message } from "@botto/core/contract";

export interface SpaceHistory {
  readonly messages: readonly Message[];
  readonly hasEarlierMessages: boolean;
  readonly status: BotStatus;
}

export function spaceHistory(conversation: Conversation): SpaceHistory {
  return {
    messages: conversation.messages,
    hasEarlierMessages: conversation.hasEarlierMessages,
    status: conversation.pendingRequests.length > 0 ? "waiting" : conversation.isWorking ? "working" : "idle",
  };
}
