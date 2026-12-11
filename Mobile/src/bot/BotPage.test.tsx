import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { ShellProvider } from "../shell/Shell";
import { BotPage } from "./BotPage";

jest.mock("expo-sqlite/kv-store");
jest.mock("@expo/ui/swift-ui", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    Host: View,
    HStack: View,
    Image: View,
    Spacer: View,
    Text: jest.requireActual("react-native").Text,
    Menu: ({ children, modifiers }: {
      children: React.ReactNode; modifiers: { $type: string; label?: string }[];
    }) => <View accessibilityLabel={modifiers.find(({ $type }) => $type === "accessibilityLabel")?.label}>
      {children}
    </View>,
    Button: ({ label, onPress }: { label: string; onPress: () => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} />
    ),
  };
});

async function openPage(service: FakeBottoService, onClose?: () => void) {
  await renderRouter({
    bot: () => <ShellProvider service={service} workspaceScope="bot-test"><BotPage onClose={onClose} /></ShellProvider>,
  }, { initialUrl: "/bot" });
}

test("recovers from a failed workspace read when the service reconnects", async () => {
  const service = new FakeBottoService();
  await service.disconnect();
  jest.spyOn(service, "snapshot").mockRejectedValueOnce(new Error("Offline"));
  await openPage(service);
  expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  await act(() => service.connect());
  expect(await screen.findByLabelText("Name")).toHaveDisplayValue("Pip");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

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

test("chooses a Space for a scheduled routine and can switch back to its own Space", async () => {
  const service = new FakeBottoService();
  await service.setSpaceArchived("thread-garden", true);
  await openPage(service);
  await fireEvent.press(await screen.findByRole("button", { name: "Add a routine" }));
  await fireEvent.changeText(screen.getByLabelText("Routine name"), "Weekly plan");
  await fireEvent.changeText(screen.getByLabelText("Routine prompt"), "Make a plan.");

  expect(screen.getByText("Runs in")).toBeVisible();
  expect(screen.getByLabelText("Runs in, Its own Space")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Garden plan" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Lisbon trip" }));
  expect(screen.getByLabelText("Runs in, Lisbon trip")).toBeVisible();
  await act(() => service.setSpaceArchived("thread-lisbon", true));
  expect(screen.getByRole("button", { name: "Add routine" })).toBeDisabled();
  expect(screen.getByLabelText("Runs in, Choose a Space")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Its own Space" }));
  expect(screen.getByLabelText("Runs in, Its own Space")).toBeVisible();
  expect(screen.getByRole("button", { name: "Add routine" })).toBeEnabled();

  await act(() => service.setSpaceArchived("thread-lisbon", false));
  await fireEvent.press(screen.getByRole("button", { name: "Lisbon trip" }));
  await fireEvent.press(screen.getByRole("button", { name: "Add routine" }));

  expect(await screen.findByRole("switch", { name: "Weekly plan active" })).toBeVisible();
  expect((await service.listRoutines()).find(({ name }) => name === "Weekly plan"))
    .toMatchObject({ spaceId: "thread-lisbon" });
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

test("saves the pending name before Done closes, and keeps a failed edit for retry", async () => {
  const service = new FakeBottoService();
  const closing = jest.fn(() => service.snapshot());
  service.failNext("renameBot", { code: "failed", message: "The host refused the name." });
  await openPage(service, closing);

  await fireEvent.changeText(await screen.findByLabelText("Name"), "Builder");
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("The host refused the name.")).toBeVisible();
  expect(screen.getByLabelText("Name")).toHaveDisplayValue("Builder");
  expect(closing).not.toHaveBeenCalled();
  expect((await service.snapshot()).bot?.name).toBe("Pip");

  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(closing).toHaveBeenCalledTimes(1);
  expect((await closing.mock.results[0]?.value)?.bot?.name).toBe("Builder");
});

test("deletes a workflow routine that was paused after its confirmation opened", async () => {
  const service = new FakeBottoService();
  const proposal = await service.proposeWorkflowRoutine({
    name: "Weekly plan",
    prompt: "Make a plan.",
    schedule: { hour: 8, minute: 0, days: [1] },
    spaceId: "thread-lisbon",
  });
  await service.turnOnWorkflowRoutine(proposal);
  await openPage(service);

  await fireEvent.press(await screen.findByRole("button", { name: "Delete Weekly plan" }));
  await fireEvent(screen.getByRole("switch", { name: "Weekly plan active" }), "valueChange", false);
  expect((await service.listWorkflowRoutines())[0]?.enabled).toBe(false);
  await fireEvent.press(screen.getByRole("button", { name: "Delete routine" }));

  expect(await service.listWorkflowRoutines()).toEqual([]);
});

test("refreshes a changed workflow routine after the host refuses an old deletion", async () => {
  const service = new FakeBottoService();
  const proposal = await service.proposeWorkflowRoutine({
    name: "Weekly plan",
    prompt: "Make a plan.",
    schedule: { hour: 8, minute: 0, days: [1] },
    spaceId: "thread-lisbon",
  });
  const routine = await service.turnOnWorkflowRoutine(proposal);
  await openPage(service);

  await fireEvent.press(await screen.findByRole("button", { name: "Delete Weekly plan" }));
  await service.setWorkflowRoutineEnabled(routine, false);
  const confirm = screen.getByRole("button", { name: "Delete routine" });
  await fireEvent.press(confirm);
  expect(await screen.findByText(/This Routine changed on the host/)).toBeVisible();
  expect(await service.listWorkflowRoutines()).toHaveLength(1);

  await fireEvent.press(screen.getByRole("button", { name: "Delete routine" }));
  expect(await service.listWorkflowRoutines()).toEqual([]);
});

test("keeps the cached workspace visible and requires a connection to use routines and outputs", async () => {
  const service = new FakeBottoService();
  const listOutputs = jest.spyOn(service, "listOutputs");
  const download = jest.spyOn(service, "downloadOutput");
  const listRoutines = jest.spyOn(service, "listRoutines");
  const remove = jest.spyOn(service, "deleteRoutine");
  const create = jest.spyOn(service, "createRoutine");
  service.setConnection({ state: "disconnected" });
  await openPage(service);
  expect(await screen.findByText("Connect to see routines.")).toBeVisible();
  expect(screen.getByText("Connect to load files.")).toBeVisible();
  expect(listRoutines).not.toHaveBeenCalled();
  expect(listOutputs).not.toHaveBeenCalled();

  await act(() => { service.setConnection({ state: "connected" }); });
  await screen.findByRole("button", { name: "lisbon-plan.md" });
  await fireEvent.press(await screen.findByRole("button", { name: "Delete Weekly review" }));
  await act(() => { service.setConnection({ state: "disconnected" }); });

  const confirm = screen.getByRole("button", { name: "Delete routine" });
  expect(confirm).toBeDisabled();
  expect(screen.getByRole("switch", { name: "Weekly review active" })).toBeDisabled();
  await fireEvent.press(confirm);
  expect(remove).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "lisbon-plan.md" }));
  expect(screen.getByText("Connect to open this file.")).toBeVisible();
  expect(download).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Add a routine" }));
  await fireEvent.changeText(screen.getByLabelText("Routine name"), "Standup");
  await fireEvent.changeText(screen.getByLabelText("Routine prompt"), "Summarize yesterday.");
  await fireEvent.press(screen.getByRole("button", { name: "Add routine" }));
  expect(screen.getByText("Connect to save this routine.")).toBeVisible();
  expect(create).not.toHaveBeenCalled();

  await act(() => { service.setConnection({ state: "connected" }); });
  expect(screen.getByLabelText("Routine name")).toHaveDisplayValue("Standup");
  expect(screen.getByLabelText("Routine prompt")).toHaveDisplayValue("Summarize yesterday.");
  expect(create).not.toHaveBeenCalled();
});

test("keeps the draft after a Memory conflict and saves it when the person chooses Keep mine", async () => {
  const service = new FakeBottoService();
  await service.saveMemory("# Memory");
  await openPage(service);
  const memory = await screen.findByLabelText("Memory");

  await service.saveMemory("# Other device");
  await fireEvent.changeText(memory, "# My draft");
  const keep = await screen.findByRole("button", { name: "Keep my Memory" }, { timeout: 2500 });
  expect(screen.getByLabelText("Memory")).toHaveDisplayValue("# My draft");
  expect((await service.loadBrain()).memoryMarkdown).toBe("# Other device");

  await fireEvent.press(keep);
  expect((await service.loadBrain()).memoryMarkdown).toBe("# My draft");
  expect(screen.queryByRole("button", { name: "Keep my Memory" })).toBeNull();
});

test("shows the saved default model before opening the chooser and marks an unavailable one", async () => {
  const service = new FakeBottoService();
  const [model] = await service.listModels();
  await service.setDefaultModel(model);
  await openPage(service);

  const advanced = await screen.findByRole("button", { name: "Advanced" });
  await fireEvent.press(advanced);
  expect(await screen.findByText("Claude Opus")).toBeVisible();
  await fireEvent.press(advanced);

  service.setModels([]);
  await fireEvent.press(advanced);
  await fireEvent.press(screen.getByRole("button", { name: "Default model" }));
  const unavailable = await screen.findByRole("button", { name: "claude-opus (unavailable)", selected: true });
  expect(unavailable).toBeDisabled();
});
