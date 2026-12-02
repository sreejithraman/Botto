import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { useEffect, useState } from "react";
import type { Bot, BottoEvent, Space } from "@botto/core/contract";
import { useFirstRun } from "./FirstRun";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));

const fresh = { ...fakeSeeds.default.bot!, name: "Botto", look: undefined, needsSetup: true as const };

function Workspace({ service, open }: { service: FakeBottoService; open: (id: string) => void }) {
  const [bot, setBot] = useState<Bot>();
  const [spaces, setSpaces] = useState<readonly Space[]>([]);
  useEffect(() => {
    void service.snapshot().then((value) => { setBot(value.bot); setSpaces(value.spaces); });
    return service.subscribe((event) => {
      if (event.type === "bot") setBot(event.bot ?? undefined);
      if (event.type === "spaces") setSpaces(event.spaces);
    });
  }, [service]);
  return useFirstRun({ service, bot, spaces, openMain: open, openSettings: jest.fn() });
}

test("first run names the bot, saves the chosen face, and opens Main", async () => {
  const service = new FakeBottoService({ seed: "fresh" });
  const setUp = jest.spyOn(service, "setUpBot");
  const open = jest.fn();
  await render(<Workspace service={service} open={open} />);

  expect(await screen.findByText("Say hello to Botto")).toBeVisible();
  expect(screen.getByTestId("t3-first-bot-summary")).toBeVisible();
  await fireEvent.press(screen.getByTestId("t3-first-bot-surprise"));
  expect(service.lookWrites()).toBe(0);
  await fireEvent.changeText(screen.getByLabelText("Your bot’s name"), " Miso ");
  await fireEvent.press(screen.getByTestId("t3-first-bot-shape-cloud"));
  expect(screen.getByTestId("t3-first-bot-shape-cloud")).toBeSelected();
  expect(setUp).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Say hello to Miso" }));

  const snapshot = await service.snapshot();
  const main = snapshot.spaces.find((space) => space.isMain);
  expect(snapshot.bot).toMatchObject({ name: "Miso", look: { shape: "cloud" } });
  expect(main?.title).toBe("Miso");
  expect(open).toHaveBeenCalledWith(main?.id);
  expect(screen.queryByText("Meet your new bot")).toBeNull();
});

test("a bot that already has a conversation skips first run", async () => {
  const service = new FakeBottoService();
  service.reset({ ...fakeSeeds.default, bot: fresh });
  const open = jest.fn();
  await render(<Workspace service={service} open={open} />);
  expect(screen.queryByText("Meet your new bot")).toBeNull();
  expect(open).not.toHaveBeenCalled();
});


test("keeps the chosen name and face after a failed save, then opens Main when it arrives", async () => {
  const service = new FakeBottoService({ seed: "fresh" });
  const subscribe = service.subscribe.bind(service);
  let deliverMain: (() => void) | undefined;
  jest.spyOn(service, "subscribe").mockImplementation((listener) => subscribe((event: BottoEvent) => {
    if (event.type === "spaces" && event.spaces.some((space) => space.isMain)) deliverMain = () => listener(event);
    else listener(event);
  }));
  service.failNext("setUpBot", { code: "failed", message: "connection interrupted" });
  const open = jest.fn();
  await render(<Workspace service={service} open={open} />);
  await fireEvent.changeText(await screen.findByLabelText("Your bot’s name"), "Miso");
  await fireEvent.press(screen.getByLabelText("Cloud shape"));
  await fireEvent.press(screen.getByRole("button", { name: "Say hello to Miso" }));
  expect(screen.getByRole("alert")).toHaveTextContent(/That didn’t save/);
  expect(screen.getByLabelText("Your bot’s name")).toHaveDisplayValue("Miso");
  expect(screen.getByLabelText("Cloud shape")).toBeSelected();

  await fireEvent.press(screen.getByRole("button", { name: "Say hello to Miso" }));
  expect(open).not.toHaveBeenCalled();
  const main = (await service.snapshot()).spaces.find((space) => space.isMain);
  expect(main?.title).toBe("Miso");
  await act(async () => deliverMain?.());
  expect(open).toHaveBeenCalledWith(main?.id);
});
