import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { BotPage } from "./BotPage";

async function openPage(service: FakeBottoService) {
  await renderRouter({ bot: () => <BotPage service={service} /> }, { initialUrl: "/bot" });
}

test("loads the brain, saves Personality and Memory, and reads the changes from the service", async () => {
  const service = new FakeBottoService();
  await service.saveSoul("# Soul");
  await service.saveMemory("# Memory");
  await openPage(service);

  const personality = await screen.findByLabelText("Personality");
  const memory = screen.getByLabelText("Memory");
  expect(personality).toHaveDisplayValue("# Soul");
  expect(memory).toHaveDisplayValue("# Memory");

  await fireEvent.changeText(personality, "# Be curious");
  await fireEvent.changeText(memory, "# Release checklist");
  expect(await service.loadBrain()).toMatchObject({ soulMarkdown: "# Soul", memoryMarkdown: "# Memory" });
  await waitFor(async () => {
    expect(await service.loadBrain()).toMatchObject({
      soulMarkdown: "# Be curious",
      memoryMarkdown: "# Release checklist",
    });
  }, { timeout: 2500 });
});

test("keeps a conflicting Memory draft until the saved version is reloaded", async () => {
  const service = new FakeBottoService();
  await service.saveMemory("# Memory");
  await openPage(service);

  const memory = await screen.findByLabelText("Memory");
  await service.saveMemory("# Other device");
  await fireEvent.changeText(memory, "# My draft");
  const reload = await screen.findByRole("button", { name: "Reload saved Memory" }, { timeout: 2500 });
  expect(screen.getByLabelText("Memory")).toHaveDisplayValue("# My draft");
  expect((await service.loadBrain()).memoryMarkdown).toBe("# Other device");

  await service.saveMemory("# Newest on the host");
  await fireEvent.press(reload);
  expect(await screen.findByDisplayValue("# Newest on the host")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reload saved Memory" })).toBeNull();
});

test("reads a skill and saves the name and default model without renaming Main", async () => {
  const service = new FakeBottoService();
  const mainTitle = (await service.snapshot()).spaces.find((space) => space.isMain)?.title;
  await openPage(service);

  const name = await screen.findByLabelText("Name");
  await fireEvent.changeText(name, "Builder");
  await fireEvent(name, "endEditing", { nativeEvent: { text: "Builder" } });
  expect((await service.snapshot()).bot?.name).toBe("Builder");
  expect((await service.snapshot()).spaces.find((space) => space.isMain)?.title).toBe(mainTitle);

  await fireEvent.press(await screen.findByRole("button", { name: "Trip Planner" }));
  expect(await screen.findByText(/Build day-by-day plans with travel times/)).toBeVisible();

  await fireEvent.press(screen.getByRole("button", { name: "Advanced" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Default model" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Claude Opus · Claude" }));
  expect((await service.snapshot()).bot?.defaultModel).toEqual({
    providerInstanceId: "claude",
    model: "claude-opus",
  });
});

test("opens an output by its workspace path and excludes files outside outputs", async () => {
  const service = new FakeBottoService();
  service.setOutputs([
    { name: "report.md", relativePath: "outputs/report.md", mimeType: "text/markdown", text: "# Report\nRésumé" },
    { name: "plot.png", relativePath: "outputs/charts/plot.png", mimeType: "image/png", text: "test image bytes" },
    { name: "SOUL.md", relativePath: "SOUL.md", mimeType: "text/plain", text: "A private workspace file" },
  ]);
  await openPage(service);

  const report = await screen.findByRole("button", { name: "report.md" });
  expect(screen.getByRole("button", { name: "plot.png" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "SOUL.md" })).toBeNull();
  await fireEvent.press(report);
  expect(await screen.findByText("# Report\nRésumé", { normalizer: (text) => text })).toBeVisible();
});

test("creates scheduled routines, pauses one and deletes another", async () => {
  const service = new FakeBottoService();
  service.reset({ ...fakeSeeds.default, routines: [] });
  await openPage(service);
  expect(await screen.findByText("No routines yet.")).toBeVisible();

  await addRoutine("Standup", "Summarize yesterday.", "08:30", "Weekdays");
  await addRoutine("Digest", "Daily digest.", "09:00", "Every day");
  const [standup, digest] = await service.listRoutines();
  expect(standup).toMatchObject({
    name: "Standup",
    schedule: { hour: 8, minute: 30, days: [1, 2, 3, 4, 5] },
    enabled: true,
  });
  expect((await service.snapshot()).spaces.find((space) => space.id === digest?.spaceId)?.title).toBe("Digest");

  await fireEvent(await screen.findByRole("switch", { name: "Standup active" }), "valueChange", false);
  expect(await service.listRoutines()).toEqual([{ ...standup, enabled: false }, digest]);

  await fireEvent.press(await screen.findByRole("button", { name: "Delete Digest" }));
  expect(await screen.findByText("Delete “Digest”?")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Delete routine" }));
  expect(await service.listRoutines()).toEqual([{ ...standup, enabled: false }]);
});

test("reviews a workflow routine and answers its ask in the linked Space", async () => {
  const service = new FakeBottoService();
  await openPage(service);
  await fireEvent.press(await screen.findByRole("button", { name: "Add a routine" }));
  await fireEvent.changeText(screen.getByLabelText("Routine name"), "Weekly plan");
  await fireEvent.changeText(screen.getByLabelText("Routine prompt"), "Make a plan.");
  await fireEvent(screen.getByRole("switch", { name: "Ask before each run" }), "valueChange", true);
  await fireEvent.press(screen.getByRole("button", { name: "Lisbon trip" }));
  await fireEvent.press(screen.getByRole("button", { name: "Review routine" }));
  expect(await screen.findByText("Asks in Lisbon trip")).toBeVisible();
  expect(await service.listWorkflowRoutines()).toEqual([]);

  await fireEvent.press(screen.getByRole("button", { name: "Turn on" }));
  const [routine] = await service.listWorkflowRoutines();
  expect(routine?.proposal).toMatchObject({ name: "Weekly plan", spaceId: "thread-lisbon" });
  expect(await screen.findByRole("switch", { name: "Weekly plan active" })).toBeVisible();

  await act(async () => {
    await service.selectSpace("thread-lisbon");
    service.setWorkflowActivity("thread-lisbon", [{
      id: "run-1",
      routineName: "Weekly plan",
      question: { routineId: routine!.id, runId: "run-1", title: "Run the plan now?", choices: ["Run now", "Skip"] },
    }]);
    await service.selectSpace("thread-garden");
  });
  await fireEvent.press(await screen.findByRole("button", { name: "Run now" }));
  expect((await service.snapshot()).selectedSpaceId).toBe("thread-lisbon");
  expect(await service.listWorkflowRoutineActivity("thread-lisbon")).toEqual([
    { id: "run-1", routineName: "Weekly plan", result: "Run now" },
  ]);
  await waitFor(() => expect(screen.queryByText("Run the plan now?")).toBeNull());
});

async function addRoutine(name: string, prompt: string, time: string, cadence: string) {
  await fireEvent.press(await screen.findByRole("button", { name: "Add a routine" }));
  await fireEvent.changeText(screen.getByLabelText("Routine name"), name);
  await fireEvent.changeText(screen.getByLabelText("Routine prompt"), prompt);
  await fireEvent.changeText(screen.getByLabelText("Time (HH:MM)"), time);
  await fireEvent.press(screen.getByRole("button", { name: cadence }));
  await fireEvent.press(screen.getByRole("button", { name: "Add routine" }));
  expect(await screen.findByRole("switch", { name: `${name} active` })).toBeVisible();
}

test("retains a Memory edit made while a reconnect read is waiting", async () => {
  const service = new FakeBottoService();
  await service.saveMemory("# Old memory");
  await openPage(service);
  await screen.findByDisplayValue("# Old memory");

  const read = service.loadBrain.bind(service);
  const gate = Promise.withResolvers<void>();
  const readStarted = Promise.withResolvers<void>();
  jest.spyOn(service, "loadBrain").mockImplementationOnce(async () => {
    const brain = await read();
    readStarted.resolve();
    await gate.promise;
    return brain;
  });
  await act(() => { service.setConnection({ state: "disconnected" }); });
  await act(() => { service.setConnection({ state: "connected" }); });
  await readStarted.promise;
  await fireEvent.changeText(screen.getByLabelText("Memory"), "# Edited during the read");
  await act(() => { gate.resolve(); });

  expect(screen.getByLabelText("Memory")).toHaveDisplayValue("# Edited during the read");
  await waitFor(async () => {
    expect((await read()).memoryMarkdown).toBe("# Edited during the read");
  }, { timeout: 2500 });
});
