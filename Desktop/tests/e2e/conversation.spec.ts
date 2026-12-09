// A Space's conversation on the fake: sending and its failures, stopping,
// approvals and questions answered in place, files dropped on the composer,
// and the Space's model. Every outcome screen is shot in light and dark.
//
// ADR 0005: a send whose acknowledgment is lost is never sent again on its
// own; the fake's mutation log is the proof.
import type { ElectronApplication, Locator, Page, TestInfo } from "@playwright/test";
import { pendingRequest } from "@botto/core/domain";

import { expect, shootThemes, test, withFake } from "./fixtures.ts";

async function shootBoth(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: testInfo.outputPath(`${name}-${colorScheme}.png`), animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function open(page: Page, title: string) {
  await page.getByRole("main", { name: "Home" }).getByRole("button", { name: new RegExp(`^${title}`, "u") }).first().click();
  const room = page.getByRole("main", { name: title });
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeVisible();
  return room;
}

const sends = (app: ElectronApplication) =>
  withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "send").map((call) => call.args[0]));

const readVisits = (app: ElectronApplication) => withFake(app, (fake) =>
  fake.mutationLog().filter((call) => call.method === "markSpaceReadThrough" || call.method === "markSpaceRead").length,
);

async function afterConversationPaint(page: Page): Promise<void> {
  // Give the read effect a paint and its IPC a round trip before counting calls.
  const replied = await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return (await window.botto.call("snapshot", [])).ok;
  });
  expect(replied).toBe(true);
}

// Playwright can keep a hidden or unfocused Electron window reporting active. Deliver Chromium's state changes.
async function windowState(page: Page, visible: boolean, focused: boolean): Promise<void> {
  await page.evaluate(({ visible, focused }) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visible ? "visible" : "hidden" });
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => focused });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event(focused ? "focus" : "blur"));
  }, { visible, focused });
}

test("a lost acknowledgment asks the person to check, and nothing sends it again", async ({ app, page }, testInfo) => {
  const room = await open(page, "Lisbon trip");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  // The engine may not have the message: the fake drops it and says so with `uncertain`.
  await withFake(app, (fake) => fake.failNext("send", { code: "uncertain", message: "Botto may have done this already." }));
  await field.fill("Book the 8:12 train to Sintra.");
  await field.press("Enter");

  const messages = room.getByRole("list", { name: "Messages" });
  await expect(messages.getByRole("listitem").last()).toContainText("Book the 8:12 train to Sintra.");
  await expect(messages.getByRole("listitem").last()).toContainText("We couldn’t confirm this sent");
  await expect(room.getByText("Pip may not have received this. Check before sending again.")).toBeVisible();
  await expect(field).toHaveValue("");
  await shootBoth(page, testInfo, "lost-ack");

  // Time passes and the connection stays up: still exactly one send.
  await page.waitForTimeout(500);
  expect(await sends(app)).toEqual([expect.objectContaining({ spaceId: "thread-lisbon", text: "Book the 8:12 train to Sintra." })]);

  // Checking reads the Space: it never arrived, so the words come back for the person to send.
  await room.getByRole("button", { name: "Check" }).click();
  await expect(field).toHaveValue("Book the 8:12 train to Sintra.");
  await expect(field).toBeFocused();
  await expect(room.getByText("Pip didn’t get that message. It’s back here for you to send.")).toBeVisible();
  await expect(room.getByText("We couldn’t confirm this sent")).toBeHidden();
  await shootBoth(page, testInfo, "lost-ack-checked");
  expect(await sends(app)).toHaveLength(1);
});

test("a lost acknowledgment on a dropped connection settles when the message shows up", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  // This time the engine got it, but the reply and the connection were lost together.
  await withFake(app, (fake) => fake.loseNextAck("send", { disconnect: true }));
  await field.fill("Hold two seats.");
  await field.press("Enter");
  await expect(room.getByText("We couldn’t confirm this sent")).toBeVisible();
  await expect(page.getByText("Lost connection to Pip. Your draft is safe.")).toBeVisible();

  // Checking needs the connection, and says so.
  await room.getByRole("button", { name: "Check" }).click();
  await expect(room.getByRole("alert")).toHaveText("Pip can check once it’s connected again.");

  await page.getByRole("button", { name: "Reconnect" }).click();
  const messages = room.getByRole("list", { name: "Messages" });
  await expect(messages.getByText("Hold two seats.", { exact: true })).toHaveCount(1);
  await expect(room.getByText("We couldn’t confirm this sent")).toBeHidden();
  await expect(messages.getByRole("listitem").last()).toHaveText("You said: Hold two seats.");
  expect(await sends(app)).toHaveLength(1);
});

test("a failed send keeps the draft, and sending again is the person's choice", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const room = await open(page, "Tax documents");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await withFake(app, (fake) => fake.failNext("send", { code: "failed", message: "The engine refused the message." }));
  await field.fill("Any refunds this year?");
  await field.press("Enter");
  await expect(room.getByText("That didn’t send. The engine refused the message. Your message is still here.")).toBeVisible();
  await expect(field).toHaveValue("Any refunds this year?");
  await expect(room.getByRole("list", { name: "Messages" }).getByText("Any refunds this year?")).toHaveCount(0);
  await shootBoth(page, testInfo, "failed-send");
  expect(await sends(app)).toHaveLength(1);

  // The draft survives leaving the Space and coming back.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await open(page, "Tax documents");
  await expect(field).toHaveValue("Any refunds this year?");

  await room.getByRole("button", { name: "Send" }).click();
  await expect(field).toHaveValue("");
  await expect(room.getByRole("listitem").last()).toHaveText("You said: Any refunds this year?");
  expect(await sends(app)).toHaveLength(2);
});

test("an offline send is kept and says why, without queueing it", async ({ app, page }) => {
  const room = await open(page, "Tax documents");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await field.fill("Are we done?");
  await field.press("Enter");
  await expect(room.getByText("Not connected to Pip. Your message is kept.")).toBeVisible();
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect(room.getByText("Not connected to Pip. Your message is kept.")).toBeHidden();
  await expect(field).toHaveValue("Are we done?");
  expect(await sends(app)).toHaveLength(0);
});

test.describe("while Pip works", () => {
  test.use({ fakeReplyMs: 60_000 });

  test("shows the work and stops it", async ({ app, page }, testInfo) => {
    const room = await open(page, "Pip");
    const field = room.getByRole("textbox", { name: "Message Pip" });
    await field.fill("Plan my week.");
    await field.press("Enter");
    await expect(room.getByRole("status").filter({ hasText: "Pip is thinking" })).toBeVisible();
    await expect(room.getByRole("button", { name: "Send" })).toBeHidden();
    await shootBoth(page, testInfo, "working");
    await room.getByRole("button", { name: "Stop" }).click();
    await expect(room.getByRole("button", { name: "Send" })).toBeVisible();
    await expect(room.getByRole("status").filter({ hasText: "Pip is thinking" })).toBeHidden();
    const stops = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "stop"));
    expect(stops).toHaveLength(1);
  });

  test("a message queued behind a running turn is labeled until it starts", async ({ app, page }) => {
    const room = await open(page, "Lisbon trip");
    const field = room.getByRole("textbox", { name: "Message Pip" });
    await field.fill("Plan my week.");
    await field.press("Enter");
    const stop = room.getByRole("button", { name: "Stop" });
    await expect(stop).toBeVisible();

    // Another send reaches the service while this window offers Stop.
    await withFake(app, async (fake) => {
      const { conversation } = await fake.snapshot();
      if (!conversation?.selection) throw new Error("Lisbon trip isn't open.");
      await fake.send({ spaceId: "thread-lisbon", selection: conversation.selection, text: "Also check the weather.", attachments: [] });
    });
    const queued = room.getByRole("list", { name: "Messages" }).getByRole("listitem").filter({ hasText: "Also check the weather." });
    await expect(queued).toHaveCount(1);
    await expect(queued.getByText("Waiting for this turn to finish")).toBeVisible();

    await stop.click();
    await expect(queued.getByText("Waiting for this turn to finish")).toHaveCount(0);
    await expect(queued).toHaveCount(1);
    await expect(queued).toBeVisible();
    await expect(stop).toBeVisible();
  });

  test("a reply stays unread while a turn works and if focus leaves as it stops", async ({ app, page }) => {
    const room = await open(page, "Lisbon trip");
    const messages = room.getByRole("list", { name: "Messages" });
    const field = room.getByRole("textbox", { name: "Message Pip" });
    const stop = room.getByRole("button", { name: "Stop" });
    await windowState(page, true, true);
    await field.fill("Find a train.");
    await field.press("Enter");
    await expect(stop).toBeVisible();

    const before = await readVisits(app);
    const reply = "The train leaves from platform seven.";
    await withFake(app, (fake, text: string) => fake.receiveReply("thread-lisbon", text), reply);
    await expect(messages).toContainText(reply);
    await afterConversationPaint(page);
    expect(await readVisits(app)).toBe(before);

    // Report focus loss when the stopped turn reaches the DOM, before the read effect sends.
    await room.evaluate((main) => {
      Object.defineProperty(document, "hasFocus", {
        configurable: true,
        value: () => main.querySelector('button[aria-label="Stop"]') !== null,
      });
    });
    await stop.click();
    await expect(stop).toBeHidden();
    await afterConversationPaint(page);
    expect(await readVisits(app)).toBe(before);

    await windowState(page, true, true);
    await expect.poll(() => readVisits(app)).toBe(before + 1);
  });
});

test("answers an approval in place", async ({ app, page }, testInfo) => {
  const room = await open(page, "Garden plan");
  const card = room.getByRole("article", { name: "Order seed trays" });
  await expect(card.getByRole("button", { name: "Allow" })).toBeVisible();
  await shootBoth(page, testInfo, "approval");
  await card.getByRole("button", { name: "Allow" }).click();
  await expect(card).toBeHidden();
  const answers = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest"));
  expect(answers).toEqual([
    { method: "respondToRequest", args: [expect.objectContaining({ requestId: "request-trays", response: { kind: "choice", choiceId: "accept" } })] },
  ]);
});

test("answers a choice-only question with an offered option", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  await withFake(app, (fake) =>
    fake.ask("thread-lisbon", {
      id: "ask-color",
      kind: "question",
      title: "Sample color",
      detail: "Which sample color?",
      choices: [{ id: "blue", label: "Blue" }, { id: "green", label: "Green" }],
    }),
  );
  const card = room.getByRole("article", { name: "Sample color" });
  await expect(card.getByRole("button")).toHaveText(["Blue", "Green"]);
  await expect(card.getByRole("textbox")).toHaveCount(0);
  await card.getByRole("button", { name: "Green", exact: true }).click();
  await expect(card).toBeHidden();
  const answers = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest"));
  expect(answers).toEqual([
    { method: "respondToRequest", args: [expect.objectContaining({ requestId: "ask-color", response: { kind: "choice", choiceId: "green" } })] },
  ]);
});

test("answers grouped questions in one submission and keeps draft answers for retry", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  await withFake(app, (fake) => {
    fake.ask("thread-lisbon", {
      id: "ask-samples",
      kind: "question",
      title: "Questions",
      detail: "",
      choices: [],
      questions: [
        { id: "color", prompt: "Which color?", choices: [{ id: "blue", label: "Blue" }, { id: "green", label: "Green" }], allowsTextAnswer: false, multiSelect: false, required: true },
        { id: "note", prompt: "Any notes?", choices: [], allowsTextAnswer: true, multiSelect: false, required: true },
      ],
    });
    fake.failNext("respondToRequest", { code: "invalid", message: "Try that again." });
  });
  const card = room.getByRole("article", { name: "Questions" });
  const color = card.getByRole("group", { name: "Which color?" });
  await expect(color.getByRole("textbox")).toHaveCount(0);
  const answer = card.getByRole("textbox", { name: "Your answer to: Any notes?" });
  const green = color.getByRole("button", { name: "Green", exact: true });
  const submit = card.getByRole("button", { name: "Send answers" });
  await expect(submit).toBeDisabled();
  await green.click();
  await expect(green).toHaveAttribute("aria-pressed", "true");
  await expect(submit).toBeDisabled();
  await answer.fill("Early train, please.");
  await submit.click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(green).toHaveAttribute("aria-pressed", "true");
  await expect(answer).toHaveValue("Early train, please.");
  await submit.click();
  await expect(card).toBeHidden();
  const calls = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest"));
  expect(calls).toHaveLength(2);
  for (const call of calls) expect(call.args[0]).toMatchObject({
    requestId: "ask-samples",
    response: { kind: "answers", answers: { color: ["green"], note: "Early train, please." } },
  });
});

for (const required of [undefined, true] as const) {
  test(`multi-select ${required ? "blocks an empty required answer" : "sends an empty answer when required is omitted"}`, async ({ app, page }, testInfo) => {
    const room = await open(page, "Lisbon trip");
    const request = pendingRequest({ id: "ask-supplies", kind: "user_input", status: "pending" }, {
      questions: [{
        id: "supplies", header: "Packing list", question: "Which supplies should we bring?",
        multiSelect: true, allowCustomAnswer: false, options: [{ label: "Water" }, { label: "Snacks" }],
        ...(required === undefined ? {} : { required }),
      }],
    });
    await withFake(app, (fake, projected) => fake.ask("thread-lisbon", projected), request);
    const card = room.getByRole("article", { name: "Packing list" });
    await expect(card).toBeVisible();
    const send = card.getByRole("button", { name: "Send answers" });
    const water = card.getByRole("button", { name: "Water" });
    if (required) {
      await expect(send).toBeDisabled();
      await water.click();
      await expect(send).toBeEnabled();
      await water.click();
      await expect(send).toBeDisabled();
    } else {
      await shootThemes(page, testInfo, "packing-list-empty", card);
      await expect(card.getByRole("group", { name: "Which supplies should we bring? (optional)" })).toBeVisible();
      await expect(send).toBeEnabled();
      await expect(card.getByRole("button", { pressed: true })).toHaveCount(0);
      await send.click();
      await expect(card).toBeHidden();
      const calls = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest"));
      expect(calls).toEqual([{ method: "respondToRequest", args: [expect.objectContaining({
        requestId: "ask-supplies", response: { kind: "answers", answers: {} },
      })] }]);
    }
  });
}

test("answers a free-text question in place, and withdraws one whose ID shows twice", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const room = await open(page, "Lisbon trip");
  await withFake(app, (fake) =>
    fake.ask("thread-lisbon", {
      id: "ask-day",
      kind: "question",
      title: "Which day should we start?",
      detail: "Trains to Sintra are quieter midweek.",
      allowsTextAnswer: true,
      choices: [
        { id: "tue", label: "Tuesday" },
        { id: "sat", label: "Saturday" },
      ],
    }),
  );
  const card = room.getByRole("article", { name: "Which day should we start?" });
  const answer = card.getByRole("textbox", { name: "Your answer to: Which day should we start?" });
  await answer.fill("Wednesday, early");
  await shootBoth(page, testInfo, "question");
  await card.getByRole("button", { name: "Send answer" }).click();
  await expect(card).toBeHidden();
  const answers = await withFake(app, (fake) => fake.mutationLog().filter((call) => call.method === "respondToRequest"));
  expect(answers).toEqual([
    { method: "respondToRequest", args: [expect.objectContaining({ requestId: "ask-day", response: { kind: "text", text: "Wednesday, early" } })] },
  ]);

  // ADR 0015: the same ID twice can't say which one an answer is for.
  const twice = { id: "twice", kind: "approval", title: "Delete old drafts", detail: "rm drafts/*.md", choices: [{ id: "accept", label: "Allow" }] } as const;
  await withFake(app, (fake, request) => {
    fake.ask("thread-lisbon", request);
    fake.ask("thread-lisbon", request);
  }, twice);
  const cards = room.getByRole("article", { name: "Delete old drafts" });
  await expect(cards).toHaveCount(2);
  for (const withdrawn of await cards.all()) {
    await expect(withdrawn).toContainText("This request shows up more than once, so Pip can’t tell which one an answer is for.");
    await expect(withdrawn.getByRole("button")).toHaveCount(0);
  }
});

test("writes in a slim pill that grows with the message, its buttons on the last line (W26-F14)", async ({ page }, testInfo) => {
  const room = await open(page, "Tax documents");
  const composer = room.locator(".room__composer");
  await expect(composer).toHaveClass(/b-composer--pill/u);
  const field = room.getByRole("textbox", { name: "Message Pip" });
  const controls = [room.getByRole("button", { name: "Attach files" }), field, room.getByRole("button", { name: /^Model: /u }), room.getByRole("button", { name: "Send" })];
  const middles = async () => Promise.all(controls.map(async (control) => {
    const box = (await control.boundingBox())!;
    return box.y + box.height / 2;
  }));
  const radius = () => composer.evaluate((element) => Number.parseFloat(getComputedStyle(element).borderTopLeftRadius));
  // One line: the field and every button share one middle, and the corners round its whole height, a pill.
  const one = (await composer.boundingBox())!;
  for (const middle of await middles()) expect(Math.abs(middle - (one.y + one.height / 2))).toBeLessThanOrEqual(1);
  const corner = await radius();
  expect(corner).toBeGreaterThanOrEqual(one.height / 2);
  await shootBoth(page, testInfo, "pill-one-line");

  // Four lines: it grows, the same corners round a taller shape, and the buttons stay on the last line, level.
  await field.fill("Line one\nLine two\nLine three\nLine four");
  const four = (await composer.boundingBox())!;
  expect(four.height).toBeGreaterThan(one.height + 40);
  expect(await radius()).toBe(corner);
  expect(corner).toBeLessThan(four.height / 2);
  const [attach, , model, send] = await middles();
  for (const middle of [attach!, model!]) expect(Math.abs(middle - send!)).toBeLessThanOrEqual(1);
  expect(four.y + four.height - send!).toBeCloseTo(one.y + one.height - (one.y + one.height / 2), 0);
  await shootBoth(page, testInfo, "pill-four-lines");
});

test("attaches files dropped on the conversation and sends them", async ({ app, page }, testInfo) => {
  const room = await open(page, "Tax documents");
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["Receipt 1\n"], "receipts.csv", { type: "text/csv" }));
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], "scan.png", { type: "image/png" }));
    return data;
  });
  const composer = room.locator(".room__composer");
  await composer.dispatchEvent("dragenter", { dataTransfer: transfer });
  await composer.dispatchEvent("dragover", { dataTransfer: transfer });
  await expect(composer).toHaveClass(/is-dropping/u);
  await shootBoth(page, testInfo, "drop-hover");
  await composer.dispatchEvent("drop", { dataTransfer: transfer });

  const files = room.getByRole("list", { name: "Files to send" });
  // Each is uploaded as it lands; the chip says so until it's ready.
  await expect(files.getByRole("listitem")).toHaveText(["receipts.csv", "scan.png"]);
  await expect(files.getByRole("button", { name: "Remove scan.png" })).toBeVisible();
  await shootBoth(page, testInfo, "drop-attached");

  // Files alone can be sent.
  await room.getByRole("button", { name: "Send" }).click();
  await expect(files).toBeHidden();
  const sent = room.getByRole("list", { name: "Messages" }).getByRole("list", { name: "Attached files" }).last();
  // Each sent file is a card that previews it (W35).
  await expect(sent.getByRole("button", { name: /^Preview / })).toHaveText([/^receipts\.csv/u, /^scan\.png/u]);
  const [send] = (await sends(app)) as { attachments: { name: string; mimeType: string }[] }[];
  expect(send?.attachments.map(({ name, mimeType }) => [name, mimeType])).toEqual([
    ["receipts.csv", "text/csv"],
    ["scan.png", "image/png"],
  ]);
});

test("a file that can't attach says why and blocks the send until removed", async ({ app, page }) => {
  const room = await open(page, "Tax documents");
  await withFake(app, (fake) => fake.failNext("uploadAttachment", { code: "invalid", message: "huge.mov is too large to attach." }));
  await room.locator('input[type="file"]').setInputFiles({ name: "huge.mov", mimeType: "video/quicktime", buffer: Buffer.from("x") });
  const files = room.getByRole("list", { name: "Files to send" });
  await expect(files).toContainText("Not attached. huge.mov is too large to attach.");
  await room.getByRole("textbox", { name: "Message Pip" }).fill("Here it is");
  await room.getByRole("button", { name: "Send" }).click();
  await expect(room.getByText("Remove the files that didn’t attach, or attach them again, then send.")).toBeVisible();
  expect(await sends(app)).toHaveLength(0);
  await files.getByRole("button", { name: "Remove huge.mov" }).click();
  await expect(files).toBeHidden();
});

test("switches the Space's model", async ({ app, page }, testInfo) => {
  const room = await open(page, "Lisbon trip");
  const model = room.getByRole("button", { name: "Model: Claude Opus" });
  await model.click();
  const menu = page.getByRole("menu", { name: "Model for this Space" });
  await expect(menu.getByRole("menuitemradio")).toHaveText(["Claude Opus", "GPT Codex"]);
  await expect(menu.getByRole("menuitemradio", { name: "Claude Opus" })).toHaveAttribute("aria-checked", "true");
  await shootBoth(page, testInfo, "model-menu");
  await menu.getByRole("menuitemradio", { name: "GPT Codex" }).click();
  await expect(room.getByRole("button", { name: "Model: GPT Codex" })).toBeVisible();
  const space = await withFake(app, async (fake) => (await fake.snapshot()).spaces.find((candidate) => candidate.id === "thread-lisbon"));
  expect(space?.model).toEqual({ providerInstanceId: "codex", model: "gpt-codex" });
  await shootBoth(page, testInfo, "model-switched");
});

test("a dropped connection keeps the conversation, the draft and the files in view", async ({ app, page }, testInfo) => {
  const room = await open(page, "Tax documents");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await room.locator('input[type="file"]').setInputFiles({ name: "receipts.csv", mimeType: "text/csv", buffer: Buffer.from("1\n") });
  const files = room.getByRole("list", { name: "Files to send" });
  await expect(files.getByRole("button", { name: "Remove receipts.csv" })).toBeVisible();
  await field.fill("Here are the receipts");

  // Like the engine, the fake tells the window no Space is open while the connection is down.
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await expect(page.getByText("Lost connection to Pip. Your draft is safe.")).toBeVisible();
  await expect(room.getByRole("list", { name: "Messages" })).toContainText("All twelve receipts are filed.");
  await expect(field).toHaveValue("Here are the receipts");
  await expect(files).toContainText("receipts.csv");
  await shootBoth(page, testInfo, "offline-room");

  // Reconnecting opens the Space again, and the host keeps no upload from the earlier opening.
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect(files).toContainText("Attach it again: the Space opened again since.");
  await room.getByRole("button", { name: "Send" }).click();
  await expect(room.getByRole("alert")).toHaveText("Remove the files that didn’t attach, or attach them again, then send.");
  expect(await sends(app)).toHaveLength(0);
  await files.getByRole("button", { name: "Remove receipts.csv" }).click();
  await room.getByRole("button", { name: "Send" }).click();
  await expect(field).toHaveValue("");
  expect(await sends(app)).toHaveLength(1);
});

test("while a send is unconfirmed, nothing else sends until the person checks or sends it again", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await withFake(app, (fake) => fake.loseNextAck("send", { disconnect: true }));
  await field.fill("Hold two seats.");
  await field.press("Enter");
  await expect(room.getByText("We couldn’t confirm this sent")).toBeVisible();

  // A second message waits, so the first is never lost behind it.
  await field.fill("And a window seat.");
  await field.press("Enter");
  await expect(room.getByText("First check the message Pip may not have received, or send it again.")).toBeVisible();
  await expect(field).toHaveValue("And a window seat.");

  // Send again needs the connection; offline the message stays unconfirmed.
  await room.getByRole("button", { name: "Send again" }).click();
  await expect(room.getByText("We couldn’t confirm this sent")).toBeVisible();
  expect(await sends(app)).toHaveLength(1);

  // Back online the host shows it arrived, so it settles, and the second message can go.
  await page.getByRole("button", { name: "Reconnect" }).click();
  await expect(room.getByText("We couldn’t confirm this sent")).toBeHidden();
  await field.press("Enter");
  await expect(field).toHaveValue("");
  expect((await sends(app)).map((send) => (send as { text: string }).text)).toEqual(["Hold two seats.", "And a window seat."]);
});

test("a Space that stops following along stays readable, holds sends and opens again", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await withFake(app, (fake) =>
    fake.ask("thread-lisbon", {
      id: "ask-train",
      kind: "approval",
      title: "Book the 8:12 train",
      detail: "Spend €4.60.",
      choices: [{ id: "accept", label: "Allow" }],
    }),
  );
  const card = room.getByRole("article", { name: "Book the 8:12 train" });
  await expect(card.getByRole("button", { name: "Allow" })).toBeEnabled();
  // The host closes the open Space by itself while the connection stays up.
  await withFake(app, (fake) => fake.selectSpace(null));
  await expect(room.getByRole("list", { name: "Messages" })).toContainText("Plan three days in Lisbon.");
  // The Needs-you card holds its answer the same way the composer holds a send.
  await expect(card.getByRole("button", { name: "Allow" })).toBeDisabled();
  await expect(card).toContainText("You can answer once this Space opens again.");
  await field.fill("Still there?");
  await field.press("Enter");
  await expect(room.getByText("This Space is opening again. Your message is kept.")).toBeVisible();
  expect(await sends(app)).toHaveLength(0);

  await room.getByRole("button", { name: "Open again" }).click();
  await expect(room.getByRole("button", { name: "Open again" })).toBeHidden();
  await expect(field).toBeFocused();
  await expect(card.getByRole("button", { name: "Allow" })).toBeEnabled();
  await expect(card).not.toContainText("You can answer once this Space opens again.");
  await expect(room.getByText("This Space is opening again. Your message is kept.")).toBeHidden();
  await field.press("Enter");
  await expect(field).toHaveValue("");
  expect(await sends(app)).toHaveLength(1);
});

/** Presses Tab until `target` has focus, so it's reachable by keyboard. */
async function tabTo(page: Page, target: Locator, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Opens a Space from Home by keyboard. */
async function openByKeyboard(page: Page, title: string) {
  await tabTo(page, page.getByRole("main", { name: "Home" }).getByRole("button", { name: new RegExp(`^${title}`, "u") }).first());
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: title });
  await expect(room).toBeVisible();
  return room;
}

test("an archived Space says so, and Unarchive brings it back in place", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const archivedList = page.getByRole("button", { name: "Archived · 1" });
  await tabTo(page, archivedList);
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("list", { name: "Archived Spaces" }).getByRole("button", { name: /^Old ideas/u }));
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Old ideas" });
  await expect(room.getByText("This Space is archived.")).toBeVisible();
  // It keeps its name and face, though the sidebar lists only live Spaces.
  await expect(page.getByRole("heading", { level: 1, name: "Old ideas" })).toBeVisible();
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toHaveCount(0);
  const unarchive = room.getByRole("button", { name: "Unarchive" });
  await shootBoth(page, testInfo, "space-archived");

  // As on BottoMac, it shows no routine runs, and takes no dropped files.
  await withFake(app, (fake) =>
    fake.setWorkflowActivity("thread-old", [
      { id: "run-old", routineName: "Tidy ideas", question: { routineId: "workflow-old", runId: "run-old", title: "Tidy these ideas now?", choices: ["Tidy", "Skip"] } },
    ]),
  );
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["Idea\n"], "idea.txt", { type: "text/plain" }));
    return data;
  });
  for (const type of ["dragenter", "dragover", "drop"]) await room.locator(".room").dispatchEvent(type, { dataTransfer: transfer });
  await page.waitForTimeout(300);
  await expect(room.getByRole("article", { name: "Tidy these ideas now?" })).toHaveCount(0);
  expect((await withFake(app, (fake) => fake.mutationLog())).filter((call) => call.method === "uploadAttachment")).toEqual([]);

  // A failure says why beside the button, which keeps focus for another try.
  await withFake(app, (fake) => fake.failNext("setSpaceArchived", { code: "failed", message: "The engine refused." }));
  await tabTo(page, unarchive);
  await page.keyboard.press("Enter");
  await expect(room.getByRole("alert")).toHaveText("Old ideas wasn’t unarchived. The engine refused.");
  await expect(unarchive).toBeFocused();
  await expect(room.getByText("This Space is archived.")).toBeVisible();
  await shootBoth(page, testInfo, "space-archived-failed");

  // Offline, it says what it needs.
  await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
  await page.keyboard.press("Enter");
  await expect(room.getByRole("alert")).toHaveText("You can unarchive Old ideas once Pip is connected.");
  // Once it's back, that guidance goes.
  await withFake(app, (fake) => fake.setConnection({ state: "connected" }));
  await expect(room.getByRole("alert")).toHaveCount(0);

  // Unarchived: the composer takes the bar's place in the same Space, with focus.
  await expect(page.getByText("Lost connection to Pip. Your draft is safe.")).toBeHidden();
  await tabTo(page, unarchive);
  await page.keyboard.press("Enter");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await expect(field).toBeFocused();
  await expect(room.getByText("This Space is archived.")).toHaveCount(0);
  await expect(page).toHaveTitle("Old ideas – Botto");
  expect((await withFake(app, (fake) => fake.snapshot())).spaces.find((space) => space.id === "thread-old")?.isArchived).toBe(false);
  await shootBoth(page, testInfo, "space-unarchived");
});

test.describe("with a workflow routine that asks in its Space", () => {
  test.use({ fakeSeed: "bot" });

  test("its runs and question show in the Space, answered in place", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
    await page.setViewportSize({ width: 1180, height: 900 });
    const room = await openByKeyboard(page, "Garden plan");
    const asked = room.getByRole("article", { name: "Rain is likely today. Water the seedlings anyway?" });
    await expect(asked.getByText("Water the seedlings", { exact: true })).toBeVisible();
    await asked.scrollIntoViewIfNeeded();
    await shootBoth(page, testInfo, "space-routine-question");

    // Offline, the question stays in view with its answers held.
    await withFake(app, (fake) => fake.setConnection({ state: "disconnected" }));
    await expect(asked.getByText("You can answer once Pip is connected again.")).toBeVisible();
    await expect(asked.getByRole("button", { name: "Skip today" })).toBeDisabled();
    await withFake(app, (fake) => fake.setConnection({ state: "connected" }));

    await tabTo(page, asked.getByRole("button", { name: "Skip today" }));
    await page.keyboard.press("Enter");
    await expect(asked).toBeHidden();
    // Focus moves on to the card still waiting, the Space's own request.
    await expect(room.getByRole("article", { name: "Order seed trays" }).getByRole("button", { name: "Allow" })).toBeFocused();
    const runs = room.getByRole("list", { name: "Routine runs" });
    await expect(runs.getByRole("listitem")).toHaveText(["Water the seedlings · Skip today"]);
    expect(await withFake(app, (fake) => fake.listWorkflowRoutineActivity("thread-garden"))).toEqual([
      { id: "run-water-1", routineName: "Water the seedlings", result: "Skip today" },
    ]);
    // The answer went to this Space, once.
    expect((await withFake(app, (fake) => fake.mutationLog())).filter((call) => call.method === "answerWorkflowRoutineQuestion")).toHaveLength(1);
    await shootBoth(page, testInfo, "space-routine-answered");

    // The next run's question arrives while the Space is open.
    await withFake(app, (fake) =>
      fake.setWorkflowActivity("thread-garden", [
        {
          id: "run-water-2",
          routineName: "Water the seedlings",
          question: { routineId: "workflow-water", runId: "run-water-2", title: "Dry and sunny. Water the seedlings now?", choices: ["Water them", "Skip today"] },
        },
        { id: "run-water-1", routineName: "Water the seedlings", result: "Skip today" },
      ]),
    );
    await expect(room.getByRole("article", { name: "Dry and sunny. Water the seedlings now?" })).toBeVisible();

    // The bot's page still lists it.
    await page.evaluate(() => (window.location.hash = "/bot"));
    await expect(page.getByRole("region", { name: "Routines", exact: true }).getByRole("article", { name: "Dry and sunny. Water the seedlings now?" })).toBeVisible();
  });
});

test("answering a card by keyboard moves focus to the next card, then to the composer", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const room = await openByKeyboard(page, "Garden plan");
  await withFake(app, (fake) =>
    fake.ask("thread-garden", { id: "request-soil", kind: "approval", title: "Order potting soil", detail: "Spend $9 at the garden store.", choices: [{ id: "accept", label: "Allow" }, { id: "decline", label: "Decline" }] }),
  );
  const trays = room.getByRole("article", { name: "Order seed trays" });
  const soil = room.getByRole("article", { name: "Order potting soil" });
  await tabTo(page, trays.getByRole("button", { name: "Allow" }));
  await page.keyboard.press("Enter");
  await expect(trays).toBeHidden();
  await expect(soil.getByRole("button", { name: "Allow" })).toBeFocused();

  // The last card leaves: focus goes to the composer.
  await page.keyboard.press("Enter");
  await expect(soil).toBeHidden();
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeFocused();

  // A card that can't be answered, such as a request whose ID shows twice, takes focus itself.
  const twice = { id: "twice", kind: "approval", title: "Delete old drafts", detail: "rm drafts/*.md", choices: [{ id: "accept", label: "Allow" }] } as const;
  const water = { id: "request-water", kind: "approval", title: "Turn on the sprinkler", detail: "Run for 10 minutes.", choices: [{ id: "accept", label: "Allow" }] } as const;
  await withFake(app, (fake, [first, repeated]: readonly [typeof water, typeof twice]) => {
    fake.ask("thread-garden", first);
    fake.ask("thread-garden", repeated);
    fake.ask("thread-garden", repeated);
  }, [water, twice] as const);
  const sprinkler = room.getByRole("article", { name: "Turn on the sprinkler" });
  await tabTo(page, sprinkler.getByRole("button", { name: "Allow" }));
  await page.keyboard.press("Enter");
  await expect(sprinkler).toBeHidden();
  await expect(room.getByRole("article", { name: "Delete old drafts" }).first()).toBeFocused();
});

test("in an archived Space, answering the last card moves focus to Unarchive", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await withFake(app, (fake) =>
    fake.ask("thread-old", { id: "request-keep", kind: "approval", title: "Keep these ideas?", detail: "Move them to Notes.", choices: [{ id: "accept", label: "Allow" }] }),
  );
  await tabTo(page, page.getByRole("button", { name: "Archived · 1" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("list", { name: "Archived Spaces" }).getByRole("button", { name: /^Old ideas/u }));
  await page.keyboard.press("Enter");
  const room = page.getByRole("main", { name: "Old ideas" });
  const card = room.getByRole("article", { name: "Keep these ideas?" });
  await tabTo(page, card.getByRole("button", { name: "Allow" }));
  await page.keyboard.press("Enter");
  await expect(card).toBeHidden();
  await expect(room.getByRole("button", { name: "Unarchive" })).toBeFocused();
});

test("a Space that leaves the list for a moment stays, opens again when it's back, and is gone only if it stays away", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await openByKeyboard(page, "Tax documents");
  // While it's off the list, the window's title can't name it, so find the room without its name.
  const room = page.getByRole("main");
  const field = room.getByRole("textbox", { name: "Message Pip" });
  await tabTo(page, field);
  await page.keyboard.type("Any refunds this year?");

  // T3 moving it can take it off the list, and the host closes it; the screen keeps it and the draft.
  await withFake(app, (fake) => fake.setSpaceAway("thread-taxes", true));
  await page.waitForTimeout(800);
  await expect(page.getByText("This Space isn’t here")).toHaveCount(0);
  await expect(field).toHaveValue("Any refunds this year?");

  // Back on the list, it opens again here, so sending works without Open again.
  await withFake(app, (fake) => fake.setSpaceAway("thread-taxes", false));
  await expect.poll(async () => (await withFake(app, (fake) => fake.snapshot())).selectedSpaceId).toBe("thread-taxes");
  await field.press("Enter");
  await expect(room.getByRole("list", { name: "Messages" }).getByText("Any refunds this year?", { exact: true })).toBeVisible();
  expect(await sends(app)).toEqual([expect.objectContaining({ spaceId: "thread-taxes", text: "Any refunds this year?" })]);

  // One that stays away is gone.
  await withFake(app, (fake) => fake.setSpaceAway("thread-taxes", true));
  await expect(page.getByText("This Space isn’t here")).toBeVisible({ timeout: 5_000 });
});

test("while an archived Space is off the list, Unarchive sends nothing", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  await tabTo(page, page.getByRole("button", { name: "Archived · 1" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("list", { name: "Archived Spaces" }).getByRole("button", { name: /^Old ideas/u }));
  await page.keyboard.press("Enter");
  // While it's off the list the screen's title can't name it, so find the room by role alone.
  const room = page.getByRole("main");
  const unarchive = room.getByRole("button", { name: "Unarchive" });
  await tabTo(page, unarchive);
  await withFake(app, (fake) => fake.setSpaceAway("thread-old", true));
  // Held as last seen: still in view, but nothing in it can be reached.
  await expect(page.locator(".room[inert]").getByText("This Space is archived.")).toBeVisible();
  await expect(unarchive).not.toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const archiving = async () =>
    (await withFake(app, (fake) => fake.mutationLog())).filter((call) => call.method === "setSpaceArchived");
  expect(await archiving()).toEqual([]);
  // Back on the list, it opens again with focus on Unarchive, which now works.
  await withFake(app, (fake) => fake.setSpaceAway("thread-old", false));
  await expect(unarchive).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(room.getByRole("textbox", { name: "Message Pip" })).toBeFocused();
  expect(await archiving()).toHaveLength(1);
});

test("new replies are read in the focused visible Space and stay unread elsewhere", { tag: "@macos" }, async ({ app, page }, testInfo) => {
  const room = await open(page, "Lisbon trip");
  const unread = (id: string) => withFake(app, async (fake, spaceId: string) => (await fake.snapshot()).spaces.find((space) => space.id === spaceId)?.isUnread, id);
  const messages = room.getByRole("list", { name: "Messages" });
  await windowState(page, true, true);
  await withFake(app, (fake) => {
    fake.receiveReply("thread-lisbon", "The Alfama tour has room on Friday.");
    fake.receiveReply("thread-taxes", "One more receipt came in.");
  });
  await expect(messages).toContainText("The Alfama tour has room on Friday.");
  await expect.poll(() => unread("thread-lisbon")).toBe(false);
  expect(await unread("thread-taxes")).toBe(true);
  await shootBoth(page, testInfo, "unread-open-space-read");

  for (const [visible, focused, reply] of [
    [true, false, "Trams run late on Saturdays."],
    [false, true, "The museum also opens on Sundays."],
  ] as const) {
    const before = await readVisits(app);
    await windowState(page, visible, focused);
    await withFake(app, (fake, text: string) => fake.receiveReply("thread-lisbon", text), reply);
    await expect(messages).toContainText(reply);
    await afterConversationPaint(page);
    expect(await unread("thread-lisbon")).toBe(true);
    expect(await readVisits(app)).toBe(before);

    await windowState(page, true, true);
    await expect.poll(() => unread("thread-lisbon")).toBe(false);
    expect(await readVisits(app)).toBe(before + 1);
  }

  // After leaving, news is news again.
  await page.keyboard.press("ControlOrMeta+Shift+H");
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
  await withFake(app, (fake) => fake.receiveReply("thread-lisbon", "The hotel confirmed."));
  await expect(page.getByRole("main", { name: "Home" }).getByRole("button", { name: "Lisbon trip, unread" }).first()).toBeVisible();
  expect(await unread("thread-lisbon")).toBe(true);
  await shootBoth(page, testInfo, "unread-after-leaving");
});

test("new replies stay unread while a modal or a hidden main covers the Space", async ({ app, page }) => {
  const room = await open(page, "Lisbon trip");
  await windowState(page, true, true);
  const before = await readVisits(app);
  const dialog = await page.evaluateHandle(() => {
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  });
  const reply = "The museum opens at nine.";
  await withFake(app, (fake, text: string) => fake.receiveReply("thread-lisbon", text), reply);
  await expect(room.getByText(reply, { exact: true })).toBeVisible();
  await afterConversationPaint(page);
  expect(await readVisits(app)).toBe(before);
  await dialog.evaluate((modal) => modal.close());
  await expect.poll(() => readVisits(app)).toBe(before + 1);

  await room.evaluate((main) => { (main as HTMLElement).hidden = true; });
  const hiddenReply = "Tickets are half price on Sunday.";
  await withFake(app, (fake, text: string) => fake.receiveReply("thread-lisbon", text), hiddenReply);
  await expect(page.getByText(hiddenReply, { exact: true })).toHaveCount(1);
  await afterConversationPaint(page);
  expect(await readVisits(app)).toBe(before + 1);
});

/** Dispatches drag events carrying one file, as the system does while a file is dragged over the window. */
async function fileDrag(page: Page) {
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["Receipt\n"], "receipt.txt", { type: "text/plain" }));
    return data;
  });
  return async (target: Locator, ...types: string[]) => {
    for (const type of types) await target.dispatchEvent(type, { dataTransfer: transfer });
  };
}

test("a drop highlight goes when the Space is archived mid-drag, until a fresh drag", async ({ app, page }, testInfo) => {
  const room = await open(page, "Tax documents");
  const composer = room.locator(".room__composer");
  const drag = await fileDrag(page);

  // Archived from elsewhere mid-drag: the composer goes, and comes back unarchived without the highlight.
  await drag(composer, "dragenter", "dragover");
  await expect(composer).toHaveClass(/is-dropping/u);
  await withFake(app, (fake) => fake.setSpaceArchived("thread-taxes", true));
  await expect(room.getByText("This Space is archived.")).toBeVisible();
  await withFake(app, (fake) => fake.setSpaceArchived("thread-taxes", false));
  await expect(composer).toBeVisible();
  await expect(composer).not.toHaveClass(/is-dropping/u);
  await shootBoth(page, testInfo, "drop-after-archive");
  // Only a fresh drag lights it again.
  await drag(composer, "dragenter", "dragover");
  await expect(composer).toHaveClass(/is-dropping/u);
  await drag(room.locator(".room"), "dragleave");
  await expect(composer).not.toHaveClass(/is-dropping/u);
});

test("a drop highlight goes when a room not following along is held mid-drag", { tag: "@reduce-motion-on-linux" }, async ({ app, page }) => {
  const room = await open(page, "Tax documents");
  const composer = room.locator(".room__composer");
  const drag = await fileDrag(page);
  // Not following along, a drag still lights it; held off the list mid-drag, it goes.
  await withFake(app, (fake) => fake.selectSpace(null));
  await expect(room.getByRole("button", { name: "Open again" })).toBeVisible();
  await drag(composer, "dragenter", "dragover");
  await expect(composer).toHaveClass(/is-dropping/u);
  await withFake(app, (fake) => fake.setSpaceAway("thread-taxes", true));
  await expect(page.locator(".room[inert]")).toBeVisible();
  await expect(page.locator(".room__composer")).not.toHaveClass(/is-dropping/u);
  await withFake(app, (fake) => fake.setSpaceAway("thread-taxes", false));
  await expect.poll(async () => (await withFake(app, (fake) => fake.snapshot())).selectedSpaceId).toBe("thread-taxes");
  await expect(page.locator(".room:not([inert])")).toBeVisible();
  await expect(page.locator(".room__composer")).not.toHaveClass(/is-dropping/u);
});
