import { expect, test } from "vitest";
import { FakeBottoService } from "./index.ts";

test("Milo has the SwiftUI demo's Spaces, files and pending check-in approval", async () => {
  const service = new FakeBottoService({ seed: "milo", now: () => new Date("2026-12-07T11:20:00Z") });
  const { bot, spaces } = await service.snapshot();
  expect(bot).toMatchObject({ name: "Milo", mainSpaceId: "milo", look: { shape: "bot", color: "#ff6a1a" } });
  expect(spaces.map(({ title }) => title).sort()).toEqual([
    "Main Space", "Project update", "Research notes", "Saturday plans", "Weekend plan", "Weekend research", "Writing desk",
  ]);
  const main = await service.selectSpace("milo");
  expect(main?.messages[0]?.timestamp).toBe("2026-12-07T11:05:00.000Z");
  expect(main?.pendingRequests).toMatchObject([{
    id: "demo-approval",
    kind: "approval",
    title: "Send the check-in note?",
    choices: [{ label: "Allow once" }, { label: "Keep draft" }],
  }]);

  const project = await service.selectSpace("canvas");
  expect(project?.messages.at(-1)?.text).toContain("::preview{file=\"/demo/canvas/inline-visual-test.html\"");
  const outputs = await service.listOutputs();
  expect(outputs.map(({ name }) => name).sort()).toEqual([
    "chart.png", "inline-visual-test.html", "notes.txt", "report.html", "report.pdf",
  ]);
  const pdf = outputs.find(({ name }) => name === "report.pdf")!;
  const file = await service.downloadOutput(pdf.relativePath);
  expect(file).toMatchObject({ name: "report.pdf", mimeType: "application/pdf" });
  expect(file.data.byteLength).toBeGreaterThan(100);
});

test("a fresh demo restores the sample approval", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  const main = await service.selectSpace("milo");
  expect(main?.selection).toBeDefined();
  await service.respondToRequest({
    spaceId: "milo",
    selection: main!.selection,
    requestId: "demo-approval",
    response: { kind: "choice", choiceId: "once" },
  });
  expect((await service.selectSpace("milo"))?.pendingRequests).toHaveLength(0);

  service.reset("milo");
  expect((await service.selectSpace("milo"))?.pendingRequests.map(({ id }) => id)).toEqual(["demo-approval"]);
});
