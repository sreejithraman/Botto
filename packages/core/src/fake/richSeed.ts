/**
 * The `rich` seed: the default world plus a Space whose replies use everything
 * rich replies render: Markdown with a table and code, files the bot delivered
 * and named, an HTML file it previews, and HTML and SVG fences. Its files are
 * real bytes, so every preview kind opens on the fake.
 */
import type { Conversation, Space } from "../contract/model.ts";

export interface SeedFile {
  readonly name: string;
  readonly mimeType: string;
  /** UTF-8 text, or `base64` for binary files. */
  readonly text?: string;
  readonly base64?: string;
}

export const richSpaceId = "thread-kitchen";

const root = "/Users/fake/.botto/t3-server/workspaces/pip";
const at = (minutesAgo: number): string => new Date(Date.UTC(2026, 10, 29, 12, 0) - minutesAgo * 60_000).toISOString();

const totalsPy = `areas = {"perimeter": 38, "island": 21}  # square feet
prices = {"quartz": 78, "laminate": 31, "oak": 54}  # dollars per square foot


def total(perimeter: str, island: str) -> int:
    """Installed price for one perimeter and one island material."""
    return areas["perimeter"] * prices[perimeter] + areas["island"] * prices[island]


for pick in [("quartz", "oak"), ("laminate", "oak"), ("quartz", "quartz")]:
    print(*pick, total(*pick))
`;

const moodBoard = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Kitchen mood board</title>
<style>
  :root { color-scheme: light; font-family: -apple-system, system-ui, sans-serif; }
  body { margin: 0; padding: 28px; background: #fbf8f2; color: #2a2420; }
  h1 { margin: 0 0 4px; font: 600 26px/1.2 Georgia, serif; }
  p { margin: 0 0 20px; color: #6b6158; }
  .board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  button { height: 110px; border: 0; border-radius: 14px; cursor: pointer; font: 600 13px system-ui; color: #fff;
    display: flex; align-items: flex-end; padding: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.08); transition: transform .15s; }
  button:hover { transform: translateY(-2px); }
  button[aria-pressed="true"] { outline: 3px solid #a84000; outline-offset: 3px; }
  .light { color: #2a2420; }
  #pick { margin-top: 20px; font: 15px/1.5 system-ui; }
</style>
</head>
<body>
<h1>Warm oak &amp; soft white</h1>
<p>Pick the finishes you like. Nothing here leaves this window.</p>
<div class="board">
  <button style="background:#c89b6d">Oak island</button>
  <button class="light" style="background:#efe9df">Soft white walls</button>
  <button style="background:#4a5a4f">Sage cabinets</button>
  <button style="background:#2f2d2b">Matte black pulls</button>
  <button class="light" style="background:#d9c7a7">Linen blinds</button>
  <button style="background:#b5683f">Terracotta tiles</button>
</div>
<p id="pick">Nothing picked yet.</p>
<script>
  const picked = new Set();
  for (const button of document.querySelectorAll(".board button")) {
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      const on = !picked.has(button.textContent);
      on ? picked.add(button.textContent) : picked.delete(button.textContent);
      button.setAttribute("aria-pressed", String(on));
      document.getElementById("pick").textContent = picked.size ? "You picked: " + [...picked].join(", ") + "." : "Nothing picked yet.";
    });
  }
</script>
</body>
</html>
`;

export const richSeedFiles: Readonly<Record<string, SeedFile>> = {
  [`${root}/outputs/kitchen-layout.png`]: {
    name: "kitchen-layout.png",
    mimeType: "image/png",
    base64: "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",
  },
  [`${root}/uploads/countertop-samples.pdf`]: {
    name: "countertop-samples.pdf",
    mimeType: "application/pdf",
    base64: "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA2MTIgNzkyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSA1IDAgUiA+PiA+PiAvQ29udGVudHMgNCAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA2MTMgPj4Kc3RyZWFtCjAuNzggMC42MSAwLjQzIHJnIDcyIDQ3MCAxNDAgNTAgcmUgZiAwLjk0IDAuOTEgMC44NyByZyAyMjIgNDcwIDE0MCA1MCByZSBmIDAuMjkgMC4zNSAwLjMxIHJnIDM3MiA0NzAgMTQwIDUwIHJlIGYKMC4xMiAwLjEyIDAuMTEgcmcKQlQgL0YxIDI0IFRmIDcyIDcyMCBUZCAoQ291bnRlcnRvcCBzYW1wbGVzKSBUaiBFVApCVCAvRjEgMTIgVGYgNzIgNjk0IFRkIChQcmVwYXJlZCBmb3IgdGhlIGtpdGNoZW4gcmVkbykgVGogRVQKQlQgL0YxIDEyIFRmIDcyIDY0MCBUZCAoU25vd2RyaWZ0IHF1YXJ0eiAgLSAgJDc4IHBlciBzcSBmdCAgLSAgc3RhaW4gcmVzaXN0YW50LCBuZWVkcyBzZWFtKSBUaiBFVApCVCAvRjEgMTIgVGYgNzIgNjE2IFRkIChDYWxhY2F0dGEgbGFtaW5hdGUgIC0gICQzMSBwZXIgc3EgZnQgIC0gIGJ1ZGdldCBwaWNrLCBlZGdlcyBjaGlwKSBUaiBFVApCVCAvRjEgMTIgVGYgNzIgNTkyIFRkIChCdXRjaGVyIGJsb2NrIG9hayAgLSAgJDU0IHBlciBzcSBmdCAgLSAgd2FybSwgb2lsIGV2ZXJ5IDMgbW9udGhzKSBUaiBFVApCVCAvRjEgMTIgVGYgNzIgNTUwIFRkIChSZWNvbW1lbmRhdGlvbjogb2FrIGlzbGFuZCB3aXRoIHF1YXJ0eiBwZXJpbWV0ZXIuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjUgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAyNDEgMDAwMDAgbiAKMDAwMDAwMDkwNCAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDYgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjk3NAolJUVPRgo=",
  },
  [`${root}/outputs/quote-totals.csv`]: {
    name: "quote-totals.csv",
    mimeType: "text/csv",
    text: "Perimeter,Island,Installed total\nQuartz,Oak,$4098\nLaminate,Oak,$2312\nQuartz,Quartz,$4602\n",
  },
  "./outputs/countertops.md": {
    name: "countertops.md",
    mimeType: "text/markdown",
    text: "# Countertops\n\nQuartz on the perimeter, oak on the island.\n\n## Why\n\n- Quartz shrugs off stains by the sink.\n- Oak warms up the room and can be sanded back.\n- Together they come to about **$4,098** installed.\n\n## Next\n\n1. Ask both installers for a templating date.\n2. Order an oak sample to oil at home.\n",
  },
  "./outputs/totals.py": { name: "totals.py", mimeType: "text/x-python", text: totalsPy },
  "outputs/mood-board.html": { name: "mood-board.html", mimeType: "text/html", text: moodBoard },
};

export const richSpace: Space = {
  id: richSpaceId,
  title: "Kitchen redo",
  isMain: false,
  isPinned: false,
  isArchived: false,
  isUnread: false,
  status: "idle",
  preview: "Here’s a mood board you can click through.",
  updatedAt: at(2),
  hasMessages: true,
  pendingRequests: [],
};

const comparison = `## Countertops, side by side

I read **countertop-samples.pdf** and priced all three. Oak is the warmest; quartz holds up best by the sink.

| Material | Per sq ft | Care |
| --- | ---: | --- |
| Snowdrift quartz | $78 | Wipe clean |
| Calacatta laminate | $31 | Edges can chip |
| Butcher block oak | $54 | Oil every 3 months |

Here’s how I totalled them, so you can change the areas:

\`\`\`python
${totalsPy}\`\`\`

My pick: **quartz perimeter, oak island**, about \`$4,098\` installed. The notes are in [countertops.md](./outputs/countertops.md), next to your [original samples](${root}/uploads/countertop-samples.pdf).

MEDIA:${root}/outputs/kitchen-layout.png
MEDIA:${root}/outputs/quote-totals.csv
@file:./outputs/totals.py
`;

const moodReply = `Here’s a mood board you can click through. It runs on its own, offline.

::preview{file="outputs/mood-board.html" height="420"}

And the island, from above:

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120"><rect x="8" y="8" width="224" height="104" rx="14" fill="#4a5a4f"/><g fill="#d9c7a7"><circle cx="50" cy="104" r="10"/><circle cx="100" cy="104" r="10"/><circle cx="150" cy="104" r="10"/><circle cx="200" cy="104" r="10"/></g><text x="120" y="60" fill="#fbf8f2" font-family="system-ui" font-size="16" text-anchor="middle">Island 2.4 m</text></svg>
\`\`\`
`;

export const richConversation: Omit<Conversation, "selection"> = {
  spaceId: richSpaceId,
  messages: [
    {
      id: "kitchen-1",
      role: "user",
      text: "Can you compare these countertop quotes and sketch a layout?",
      timestamp: at(12),
      attachments: [
        { name: "countertop-samples.pdf", path: `${root}/uploads/countertop-samples.pdf`, mimeType: "application/pdf", byteCount: 1157 },
      ],
    },
    { id: "kitchen-2", role: "assistant", text: comparison, timestamp: at(10), attachments: [] },
    { id: "kitchen-3", role: "user", text: "Love it. Can I see a mood board?", timestamp: at(4), attachments: [] },
    { id: "kitchen-4", role: "assistant", text: moodReply, timestamp: at(2), attachments: [] },
  ],
  hasEarlierMessages: false,
  pendingRequests: [],
  queuedMessages: [],
  isWorking: false,
};
