import type { AvatarDefinition } from "open-bot-avatar";

// The custom Cat from the SwiftUI demo. It deliberately differs from the catalog Cat.
export const demoSampleCharacter: AvatarDefinition = {
  version: 1, id: "cat", name: "Cat",
  body: { path: "M18 30 L18 14 Q18 10 24 14 L34 24 L66 24 L76 14 Q82 10 82 18 L82 72 Q82 86 68 86 L32 86 Q18 86 18 72 Z" },
  eyes: { x: 50, y: 48, spacing: 16, scale: 1 },
};
