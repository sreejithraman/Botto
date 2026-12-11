import type { PendingRequest } from "@botto/core/contract";
import { pendingRequest } from "@botto/core/domain";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { SpaceScreen } from "./SpaceScreen";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));
jest.mock("react-native-reanimated", () => ({}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-sqlite/kv-store");
jest.mock("./spaceCache", () => ({ spaceCache: { load: async () => undefined, save: async () => {} } }));

let previousAppState: typeof AppState.currentState;
beforeEach(() => {
  previousAppState = AppState.currentState;
  AppState.currentState = "active";
});
afterEach(() => { AppState.currentState = previousAppState; });

const garden = fakeSeeds.default.spaces.find(({ id }) => id === "thread-garden")!;
const lisbon = fakeSeeds.default.spaces.find(({ id }) => id === "thread-lisbon")!;
const question: PendingRequest = {
  id: "scope", kind: "question", title: "Which scope?", detail: "",
  choices: [{ id: "small", label: "Small scope" }],
  allowsTextAnswer: true,
};
const approval: PendingRequest = {
  id: "new-approval", kind: "approval", title: "Run the check?", detail: "Check the test file",
  choices: [{ id: "once", label: "Run once" }, { id: "always", label: "Always allow" }],
};
const answerText = "  Keep this e\u0301 answer\n  with spaces  ";
const input = () => screen.getByPlaceholderText("Write your answer");
const submit = () => screen.getByRole("button", { name: "Submit answer" });

function page(service: FakeBottoService, { scope = "setup", space = garden, focused = true } = {}) {
  return <SpaceScreen bot={fakeSeeds.default.bot} service={service} workspaceScope={scope} space={space} focused={focused} onOpenBotPage={() => {}} />;
}

function answerCalls(service: FakeBottoService) {
  return service.mutationLog().filter(({ method }) => method === "respondToRequest").map(({ args }) => args[0]);
}

test("shows only the offered choices and answers with the selected choice", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, {
    id: "color", kind: "question", title: "Sample color", detail: "Which sample color?",
    choices: [{ id: "blue", label: "Blue" }, { id: "green", label: "Green" }],
  });
  await render(page(service));
  await screen.findByText("Sample color");
  expect(screen.getByRole("button", { name: "Blue" })).toBeVisible();
  expect(screen.queryByPlaceholderText("Write your answer")).toBeNull();
  expect(screen.queryByRole("button", { name: "Submit answer" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Green" }));
  await waitFor(() => expect(screen.queryByText("Sample color")).toBeNull());
  expect(answerCalls(service)).toEqual([expect.objectContaining({
    requestId: "color", response: { kind: "choice", choiceId: "green" },
  })]);
});

test.each([
  ["sends an empty answer when required is omitted", undefined],
  ["blocks an empty required answer", true],
] as const)("multi-select %s", async (_name, required) => {
  const service = new FakeBottoService();
  const request = pendingRequest({ id: "ask-supplies", kind: "user_input", status: "pending" }, {
    questions: [{
      id: "supplies", header: "Packing list", question: "Which supplies should we bring?",
      multiSelect: true, allowCustomAnswer: false, options: [{ label: "Water" }, { label: "Snacks" }],
      ...(required === undefined ? {} : { required }),
    }],
  })!;
  service.ask(garden.id, request);
  await render(page(service));
  await screen.findByText("Packing list");
  const send = () => screen.getByRole("button", { name: "Send answers" });
  const water = () => screen.getByRole("button", { name: "Water" });
  if (required) {
    expect(send()).toBeDisabled();
    await fireEvent.press(water());
    expect(send()).toBeEnabled();
    await fireEvent.press(water());
    expect(send()).toBeDisabled();
  } else {
    expect(screen.getByText("Which supplies should we bring? (optional)")).toBeVisible();
    expect(water()).not.toBeSelected();
    expect(send()).toBeEnabled();
    await fireEvent.press(send());
    await waitFor(() => expect(screen.queryByText("Packing list")).toBeNull());
    expect(answerCalls(service)).toEqual([expect.objectContaining({
      requestId: "ask-supplies", response: { kind: "answers", answers: {} },
    })]);
  }
});

test("keeps grouped draft answers across Space visits and retries the whole group", async () => {
  const service = new FakeBottoService();
  const group: PendingRequest = {
    id: "sample-questions", kind: "question", title: "Questions", detail: "", choices: [],
    questions: [
      { id: "color", header: "Sample color", prompt: "Which color?", choices: [{ id: "blue", label: "Blue" }, { id: "green", label: "Green" }], allowsTextAnswer: false, multiSelect: false, required: true },
      { id: "note", prompt: "Anything else?", choices: [], allowsTextAnswer: true, multiSelect: false, required: true },
    ],
  };
  service.ask(garden.id, group);
  service.failNext("respondToRequest", { code: "invalid", message: "Try again." });
  const view = await render(page(service));
  await screen.findByText("Sample color");
  const green = () => screen.getByRole("button", { name: /^Green$/ });
  const send = () => screen.getByRole("button", { name: "Send answers" });
  const note = () => screen.getByLabelText("Your answer to Anything else?");
  expect(screen.queryByLabelText("Your answer to Which color?")).toBeNull();
  await fireEvent.press(green());
  expect(green()).toBeSelected();
  expect(send()).toBeDisabled();
  await fireEvent.changeText(note(), "Early train, please.");
  await view.rerender(page(service, { space: lisbon }));
  await screen.findByText("Plan three days in Lisbon.");
  await view.rerender(page(service));
  await screen.findByText("Which color?");
  expect(green()).toBeSelected();
  expect(note()).toHaveDisplayValue("Early train, please.");
  await fireEvent.press(send());
  expect(await screen.findByText("Try again.")).toBeVisible();
  expect(green()).toBeSelected();
  expect(note()).toHaveDisplayValue("Early train, please.");
  await fireEvent.press(send());
  await waitFor(() => expect(screen.queryByText("Which color?")).toBeNull());
  const calls = answerCalls(service);
  expect(calls).toHaveLength(2);
  for (const call of calls) expect(call).toMatchObject({
    requestId: group.id,
    response: { kind: "answers", answers: { color: ["green"], note: "Early train, please." } },
  });
});

test("an uncertain grouped answer keeps the selected choices visible and disables them", async () => {
  const service = new FakeBottoService();
  const choices = [{ id: "blue", label: "Blue" }, { id: "green", label: "Green" }];
  service.ask(garden.id, {
    id: "uncertain-group", kind: "question", title: "Questions", detail: "", choices: [],
    questions: [
      { id: "color", prompt: "Which color?", choices, allowsTextAnswer: true, multiSelect: false, required: true },
      { id: "note", prompt: "Anything else?", choices: [], allowsTextAnswer: true, multiSelect: false, required: true },
    ],
  });
  service.failNext("respondToRequest", { code: "uncertain", message: "Receipt lost." });
  await render(page(service));
  await fireEvent.press(await screen.findByRole("button", { name: "Green" }));
  await fireEvent.changeText(screen.getByLabelText("Your answer to Anything else?"), "Early train, please.");
  const send = () => screen.getByRole("button", { name: "Send answers" });
  await fireEvent.press(send());
  await screen.findByText(/Your answer may have arrived/);
  expect(screen.getByRole("button", { name: "Green" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Blue" })).toBeDisabled();
  expect(screen.getByLabelText("Your answer to Which color?")).toBeDisabled();
  const note = screen.getByLabelText("Your answer to Anything else?");
  expect(note).toHaveDisplayValue("Early train, please.");
  expect(note).toBeDisabled();
  expect(send()).toBeDisabled();
  expect(answerCalls(service)).toHaveLength(1);
});

test("keeps the exact draft after validation rejection and dispatches a deliberate correction once", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  service.failNext("respondToRequest", { code: "invalid", message: "This answer is too long." });
  await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), " \n ");
  expect(submit()).toBeDisabled();
  await fireEvent.changeText(input(), answerText);
  await fireEvent.press(submit());
  expect(await screen.findByText("This answer is too long.")).toBeVisible();
  expect(input()).toHaveDisplayValue(answerText);
  expect(answerCalls(service)).toEqual([expect.objectContaining({
    spaceId: garden.id, revision: question, response: { kind: "text", text: answerText.trim() },
  })]);
  await fireEvent.changeText(input(), "  Shorter  ");
  await fireEvent.press(submit());
  await waitFor(() => expect(screen.queryByText(question.title)).toBeNull());
  expect(answerCalls(service)).toHaveLength(2);
  expect(answerCalls(service)[1]).toMatchObject({ response: { kind: "text", text: "Shorter" } });
});

test("an uncertain outcome keeps the draft and refuses another send against the same request", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  service.failNext("respondToRequest", { code: "uncertain", message: "Receipt lost." });
  await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), answerText);
  await fireEvent.press(submit());
  expect(await screen.findByText(/Your answer may have arrived/)).toBeVisible();
  expect(input()).toHaveDisplayValue(answerText);
  expect(submit()).toBeDisabled();
  await fireEvent.press(submit());
  expect(answerCalls(service)).toHaveLength(1);
});

test("keeps the draft editable offline and dispatches only from the restored opening on an explicit tap", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  await render(page(service));
  await screen.findByText(question.title);
  const first = (await service.snapshot()).conversation!.selection;
  await fireEvent.changeText(input(), answerText);
  await act(() => service.disconnect());
  expect(input()).toHaveDisplayValue(answerText);
  expect(screen.queryByText(/Reconnect to answer/)).toBeNull();
  await fireEvent.press(submit());
  expect(await screen.findByText("Reconnect to answer.")).toBeVisible();
  await fireEvent.changeText(input(), answerText + "offline");
  await act(() => service.connect());
  await waitFor(() => expect(screen.queryByText("Reconnect to answer.")).toBeNull());
  expect(input()).toHaveDisplayValue(answerText + "offline");
  expect(answerCalls(service)).toEqual([]);
  const restored = (await service.snapshot()).conversation!.selection;
  expect(restored).not.toBe(first);
  await fireEvent.press(submit());
  expect(answerCalls(service)).toEqual([expect.objectContaining({ selection: restored, revision: question,
    response: { kind: "text", text: (answerText + "offline").trim() } })]);
});

test("keeps a draft through transcript updates, coverage, and a visit to a different Space", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  const view = await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), answerText);
  await act(() => service.receiveReply(garden.id, "Another message"));
  expect(input()).toHaveDisplayValue(answerText);
  await view.rerender(page(service, { focused: false }));
  expect(submit()).toBeDisabled();
  await view.rerender(page(service, { space: lisbon }));
  await screen.findByText("Plan three days in Lisbon.");
  expect(screen.queryByText(question.title)).toBeNull();
  await view.rerender(page(service));
  await screen.findByText(question.title);
  expect(input()).toHaveDisplayValue(answerText);
  expect(answerCalls(service)).toEqual([]);
  await view.rerender(page(service, { scope: "replacement-setup" }));
  await screen.findByText(question.title);
  expect(input()).toHaveDisplayValue("");
});

test.each([
  { detail: "Café" },
  { title: "A new question" },
  { choices: [{ id: "revised", label: "Small scope" }] },
  { choices: [{ id: "small", label: "A smaller scope" }] },
])("retires a draft when the request changes and later returns (%j)", async (change) => {
  const service = new FakeBottoService();
  const original = { ...question, detail: "Cafe\u0301" };
  service.ask(garden.id, original);
  await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), answerText);
  await act(() => {
    service.changeRequest(garden.id, { ...original, ...change });
    service.changeRequest(garden.id, original);
  });
  expect(input()).toHaveDisplayValue("");
  expect(answerCalls(service)).toEqual([]);
});

test("cancels a lasting approval and invalidates it on either wire replacement or lost access", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, approval);
  await render(page(service));
  const always = () => screen.getByRole("button", { name: "Always allow" });
  await screen.findByText(approval.title);
  await fireEvent.press(always());
  expect(screen.getByText("Allow future actions?")).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByText("Allow future actions?")).toBeNull();
  await fireEvent.press(always());
  await act(() => service.changeRequest(garden.id, { ...approval, detail: "Check a different file" }));
  expect(screen.queryByText("Allow future actions?")).toBeNull();
  await fireEvent.press(always());
  await act(() => service.disconnect());
  expect(screen.queryByText("Allow future actions?")).toBeNull();
  await act(() => service.connect());
  expect(answerCalls(service)).toEqual([]);
  await fireEvent.press(always());
  await fireEvent.press(screen.getByTestId("chat-request-confirm"));
  expect(answerCalls(service)).toEqual([expect.objectContaining({ requestId: approval.id,
    response: { kind: "choice", choiceId: "always" }, revision: { ...approval, detail: "Check a different file" } })]);
});

test("withdraws an unavailable Space's request and restores it without the retired draft", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), answerText);
  await act(() => service.setSpaceAway(garden.id, true));
  expect(screen.queryByText(question.title)).toBeNull();
  await act(() => service.setSpaceAway(garden.id, false));
  await fireEvent.press(await screen.findByRole("button", { name: "Retry opening this space" }));
  await screen.findByText(question.title);
  expect(input()).toHaveDisplayValue("");
  expect(answerCalls(service)).toEqual([]);
});

test("keeps a renewed request intact when an answer to the replaced request settles late", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, { ...question, detail: "Original scope" });
  let finish = () => {};
  const held = new Promise<void>((resolve) => { finish = resolve; });
  const respond = jest.spyOn(service, "respondToRequest").mockReturnValueOnce(held);
  await render(page(service));
  await screen.findByText("Original scope");
  await fireEvent.changeText(input(), answerText);
  await fireEvent.press(submit());
  expect(respond).toHaveBeenCalledTimes(1);
  expect(submit()).toBeDisabled();
  await fireEvent.press(submit());
  expect(respond).toHaveBeenCalledTimes(1);

  await act(() => service.changeRequest(garden.id, { ...question, detail: "Changed scope" }));
  expect(input()).toHaveDisplayValue("");
  await fireEvent.changeText(input(), "New draft");
  await act(finish);
  expect(await screen.findByText("Changed scope")).toBeVisible();
  expect(input()).toHaveDisplayValue("New draft");
  expect(submit()).toBeEnabled();
});

test("denies actions while covered or archived without replaying when the same card is usable", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, approval);
  const view = await render(page(service));
  const once = () => screen.getByRole("button", { name: "Run once" });
  expect(await screen.findByRole("button", { name: "Run once" })).toBeEnabled();
  await view.rerender(page(service, { focused: false }));
  expect(once()).toBeDisabled();
  await fireEvent.press(once());
  await view.rerender(page(service));
  await waitFor(() => expect(once()).toBeEnabled());
  expect(answerCalls(service)).toEqual([]);
  await view.rerender(page(service, { space: { ...garden, isArchived: true } }));
  expect(screen.queryByText(approval.title)).toBeNull();
  await view.rerender(page(service));
  await fireEvent.press(await screen.findByRole("button", { name: "Run once" }));
  expect(answerCalls(service)).toEqual([expect.objectContaining({ requestId: approval.id,
    response: { kind: "choice", choiceId: "once" } })]);
});

test("shows unsupported and duplicate requests with no answer controls", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  service.ask(garden.id, question);
  service.ask(garden.id, { ...approval, kind: "unsupported" });
  await render(page(service));
  expect(await screen.findByText(/Open T3 Code on your Mac/)).toBeVisible();
  expect(screen.getAllByText(/This request shows up twice/)).toHaveLength(2);
  expect(screen.queryByPlaceholderText("Write your answer")).toBeNull();
  expect(screen.queryByRole("button", { name: "Small scope" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Run once" })).toBeNull();
  expect(answerCalls(service)).toEqual([]);
});

test.each(["Run", "Skip"])("answers a current Routine through the shared service with %s", async (choice) => {
  const service = new FakeBottoService();
  const routine = { routineId: "routine", runId: "run-1", title: "Run the seed check?", choices: ["Run", "Skip"] };
  service.setWorkflowActivity(garden.id, [{ id: "run-1", routineName: "Seed check", question: routine }]);
  await render(page(service));
  expect(await screen.findByText(routine.title)).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: choice }));
  expect(await screen.findByText(`Seed check · ${choice}`)).toBeVisible();
  expect(screen.queryByText(routine.title)).toBeNull();
  expect(service.mutationLog().filter(({ method }) => method === "answerWorkflowRoutineQuestion")).toEqual([
    { method: "answerWorkflowRoutineQuestion", args: [routine, choice] },
  ]);
  expect(answerCalls(service)).toEqual([]);
});

test.each(["Run once", "Always allow"])("requires a new %s tap after a rejected approval", async (label) => {
  const service = new FakeBottoService();
  service.ask(garden.id, approval);
  service.failNext("respondToRequest", { code: "invalid", message: "That answer is no longer accepted." });
  await render(page(service));
  await screen.findByText(approval.title);
  async function answer() {
    await fireEvent.press(screen.getByRole("button", { name: label }));
    if (label === "Always allow") await fireEvent.press(screen.getByTestId("chat-request-confirm"));
  }
  await answer();
  expect(await screen.findByText("That answer is no longer accepted.")).toBeVisible();
  expect(screen.queryByTestId("chat-request-confirm")).toBeNull();
  expect(answerCalls(service)).toHaveLength(1);
  await answer();
  expect(answerCalls(service)).toHaveLength(2);
  await waitFor(() => expect(screen.queryByText(approval.title)).toBeNull());
});

test("a Routine arriving while reading history offers Latest messages", async () => {
  const service = new FakeBottoService();
  await render(page(service));
  const list = await screen.findByTestId("chat-transcript");
  const event = { nativeEvent: { contentOffset: { x: 0, y: 240 } } };
  await fireEvent(list, "scrollBeginDrag", event);
  await fireEvent(list, "scrollEndDrag", event);
  expect(screen.queryByRole("button", { name: "Latest messages" })).toBeNull();
  const routine = { routineId: "routine", runId: "run-1", title: "Run the seed check?", choices: ["Run", "Skip"] };
  await act(() => service.setWorkflowActivity(garden.id, [{ id: "run-1", routineName: "Seed check", question: routine }]));
  expect(await screen.findByRole("button", { name: "Latest messages" })).toBeVisible();
  expect(screen.getByText(routine.title)).toBeVisible();
  expect(service.mutationLog().filter(({ method }) => method === "answerWorkflowRoutineQuestion")).toEqual([]);
});

test("an offered question choice answers the exact request through the service", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  await render(page(service));
  await fireEvent.press(await screen.findByRole("button", { name: "Small scope" }));
  await waitFor(() => expect(screen.queryByText(question.title)).toBeNull());
  expect(answerCalls(service)).toEqual([expect.objectContaining({ requestId: question.id, revision: question,
    response: { kind: "choice", choiceId: "small" } })]);
});

test("a failed online reopen preserves the draft and withholds editing until the Space is open", async () => {
  const service = new FakeBottoService();
  service.ask(garden.id, question);
  await render(page(service));
  await screen.findByText(question.title);
  await fireEvent.changeText(input(), answerText);
  await act(() => service.selectSpace(lisbon.id));
  service.failNext("selectSpace", { code: "failed", message: "Opening failed." });
  await fireEvent.press(await screen.findByRole("button", { name: "Retry opening this space" }));
  expect(input()).toHaveDisplayValue(answerText);
  expect(input()).toHaveProp("editable", false);
  expect(submit()).toBeDisabled();
  expect(answerCalls(service)).toEqual([]);
  await fireEvent.press(screen.getByRole("button", { name: "Retry opening this space" }));
  await waitFor(() => expect(input()).toHaveProp("editable", true));
  expect(input()).toHaveDisplayValue(answerText);
});
