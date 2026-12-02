import type { Message } from "@botto/core/contract";

// The history and stream in App/Demo/DemoBotService.swift's performance demo.
export function performanceHistory(): Message[] {
  const paragraphs = Array.from({ length: 8 }, (_, index) =>
    `Paragraph ${index}. **Native text** keeps a readable history with [a source](https://example.com). ` +
    "A conversation should stay responsive while new words arrive. ".repeat(5)
  ).join("\n\n");
  return Array.from({ length: 400 }, (_, index) => ({
    id: `performance-${index}`,
    role: index % 4 === 0 ? "user" : "assistant",
    text: `History landmark ${index}.\n\n${paragraphs}`,
    timestamp: new Date((1790208000 + index) * 1000).toISOString(),
    attachments: [],
  }));
}

export function performanceChunks(): Message[] {
  let text = "";
  return Array.from({ length: 201 }, (_, index) => {
    text += index === 200 ? "\n\nPerformance stream 1 complete." : `Word ${index}. `;
    return { id: "performance-reply-1", role: "assistant", text, attachments: [] };
  });
}
