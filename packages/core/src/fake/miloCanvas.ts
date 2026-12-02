// The local Project update example from App/Demo/DemoBotService.swift.
import type { SeedFile } from "./richSeed.ts";

const dashboard = `<!doctype html>
<html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:17px system-ui;padding:20px;background:#f4f6ff;color:#172554}button{font:inherit;padding:12px;border-radius:12px;border:1px solid #6366f1;background:white}strong{font-size:32px}</style>
<h2>Launch dashboard</h2><p>Three milestones are ready for review.</p>
<p><strong id="count">0</strong> reviews</p>
<button onclick="document.getElementById('count').textContent=String(++window.reviews)">Add review</button>
<script>window.reviews=0</script></html>`;
const preview = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:17px system-ui;padding:20px;color:#172554;background:#eef2ff}h2{margin-top:0}.bar{height:20px;margin:12px 0;border-radius:6px;background:#6366f1}button{font:inherit;padding:12px;border:1px solid #6366f1;border-radius:12px;background:white}</style>
<h2>File preview</h2><p>Three milestones, loaded from an HTML file.</p>
<div class="bar" style="width:100%" role="img" aria-label="Draft 100 percent"></div>
<div class="bar" style="width:75%" role="img" aria-label="Review 75 percent"></div>
<div class="bar" style="width:50%" role="img" aria-label="Publish 50 percent"></div>
<p id="status" aria-live="polite">Ready for review</p>
<button onclick="document.getElementById('status').textContent='Preview updated'">Update preview</button></html>`;
const report = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length 96 >>
stream
BT /F1 24 Tf 50 730 Td (Canvas demo) Tj 0 -40 Td /F1 14 Tf (Draft, review, then publish.) Tj ET
endstream
endobj
xref
0 6
0000000000 65535 f\x20
0000000009 00000 n\x20
0000000058 00000 n\x20
0000000115 00000 n\x20
0000000241 00000 n\x20
0000000311 00000 n\x20
trailer
<< /Size 6 /Root 1 0 R >>
startxref
456
%%EOF
`;

export const canvasPath = "/demo/canvas";
export const canvasNotes = {
  name: "notes.txt", mimeType: "text/plain", text: "Canvas demo\n\nDraft, review, then publish. All sample files stay on this device.\n",
};
export const canvasFiles = [
  { name: "report.pdf", mimeType: "application/pdf", text: report },
  canvasNotes,
  { name: "chart.png", mimeType: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAiUlEQVR42u3bsQnAIBBAUWfJFE6TJuCWlg6UJlyRwgGEcGAXHvwJXv/LE68+KggAAQIECBAgQIAECBCgpWOcyQABAgQIECBAgAABAgQI0NXuZIAAAQIECBAgQIAAAQIECBCgPaDaIxkgQIAAAQIECBAgQIAAAQIECBAgQIAAmVkECBAgQIAA/aQJU0nxj7GhRGIAAAAASUVORK5CYII=" },
  { name: "report.html", mimeType: "text/html", text: dashboard },
  { name: "inline-visual-test.html", mimeType: "text/html", text: preview },
] as const satisfies readonly SeedFile[];

export const canvasReply = `Before the dashboard, here is the plan: keep the first release small and review it together. This is a local rich content demo.

\`\`\`html
${dashboard}
\`\`\`

Between the dashboard and the diagram, the next step is a short review. The counter above works locally.

\`\`\`mermaid
flowchart LR
  Draft[Draft] --> Review[Review]
  Review --> Publish[Publish]
\`\`\`

Between the diagram and the illustration, here is a simple progress snapshot.

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 140" role="img" aria-label="Three completed milestones">
  <rect width="320" height="140" rx="18" fill="#eef2ff"/>
  <path d="M60 70H260" stroke="#6366f1" stroke-width="4"/>
  <g fill="#4f46e5"><circle cx="60" cy="70" r="18"/><circle cx="160" cy="70" r="18"/><circle cx="260" cy="70" r="18"/></g>
  <g fill="#172554" font-family="sans-serif" font-size="14" text-anchor="middle"><text x="60" y="112">Draft</text><text x="160" y="112">Review</text><text x="260" y="112">Publish</text></g>
</svg>
\`\`\`

After the illustration, this ordinary code stays readable as source.

\`\`\`swift
let milestones = ["Draft", "Review", "Publish"]
print(milestones.joined(separator: " → "))
\`\`\`

After the code, keep the originals:

[Project report](file:///demo/canvas/report.pdf)

[Review notes](file:///demo/canvas/notes.txt)

[Dashboard HTML](file:///demo/canvas/report.html)

MEDIA:/demo/canvas/chart.png

After the files, everything above is a demo. Save or share a copy to inspect the original bytes.

A file-based visual works here too:

::preview{file="/demo/canvas/inline-visual-test.html" height="360"}`;
