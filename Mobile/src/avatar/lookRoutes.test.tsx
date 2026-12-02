import { decodeRecipe, encodeRecipe } from "@botto/core/domain";
import { FakeBottoService, fakeSeeds } from "@botto/core/fake";
import { Link, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { Button } from "react-native";
import ChangeLookRoute from "../../app/bot/look";
import SettingsRoute from "../../app/settings";
import { ShellProvider, useShell } from "../shell/Shell";

jest.mock("./index", () => ({ BotAvatar: () => null }));
jest.mock("../../modules/botto-haptics");
jest.mock("../../modules/botto-push");

async function openPicker(service: FakeBottoService, demo = false) {
  function Home() {
    const shell = useShell();
    return (
      <>
        <Button title="Explore the demo" onPress={() => shell.setDemoMode(true)} />
        <Link href="/settings">Open Settings</Link>
      </>
    );
  }
  await renderRouter({
    _layout: () => (
      <ShellProvider service={service} workspaceScope="look-test">
        <Stack screenOptions={{ headerShown: false }} />
      </ShellProvider>
    ),
    index: Home,
    "settings/index": SettingsRoute,
    "bot/look": ChangeLookRoute,
  }, { initialUrl: demo ? "/" : "/settings" });
  if (demo) {
    await fireEvent.press(screen.getByRole("button", { name: "Explore the demo" }));
    await fireEvent.press(screen.getByRole("link", { name: "Open Settings" }));
  }
  await fireEvent.press(await screen.findByRole("link", { name: "Change look" }));
  await screen.findByTestId("avatar-summary");
}

test("saves each shape, color and texture from Settings and reopens with the saved look", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  await openPicker(service);
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Bot · Orange · Flat");

  await fireEvent.press(screen.getByTestId("avatar-shape-flame"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "flame", origin: "chosen" }));
  expect(screen.getByTestId("avatar-shape-flame")).toBeSelected();
  await fireEvent.press(screen.getByTestId("avatar-color-teal"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ color: "#14b3a5" }));
  await fireEvent.press(screen.getByTestId("avatar-texture-glass"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ texture: "glass" }));

  await fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await fireEvent.press(await screen.findByRole("link", { name: "Change look" }));
  expect(await screen.findByTestId("avatar-summary")).toHaveTextContent("Flame · Teal · Glass");
  expect(screen.getByTestId("avatar-texture-glass")).toBeSelected();
});

test("rolls a different shape, keeps selected parts, and saves an earlier roll again", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  await openPicker(service);
  const initial = "Bot · Orange · Flat";

  await fireEvent.press(screen.getByTestId("avatar-surprise"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ origin: "random" }));
  const first = (await service.snapshot()).bot!.look!;
  const firstSummary = screen.getByTestId("avatar-summary").props.children;
  expect(first.shape).not.toBe("bot");

  await fireEvent.press(screen.getByRole("button", { name: "Keep shape" }));
  await fireEvent.press(screen.getByRole("button", { name: "Keep texture" }));
  expect(screen.getByRole("button", { name: "Keep shape" })).toBeSelected();
  await fireEvent.press(screen.getByTestId("avatar-surprise"));
  await waitFor(() => expect((service.botFile().look as { color: string }).color).not.toBe(first.color));
  expect(service.botFile().look).toMatchObject({ shape: first.shape, texture: first.texture, origin: "random" });

  await fireEvent.press(screen.getByRole("button", { name: `Earlier roll: ${firstSummary}` }));
  await waitFor(() => expect(service.botFile().look).toEqual(first));
  await fireEvent.press(screen.getByRole("button", { name: "Keep color" }));
  await fireEvent.press(screen.getByRole("button", { name: "Keep shape" }));
  await fireEvent.press(screen.getByTestId("avatar-surprise"));
  await waitFor(() => expect(service.botFile().look).not.toMatchObject({ shape: first.shape }));
  expect(service.botFile().look).toMatchObject({ color: first.color, texture: first.texture, origin: "random" });

  await fireEvent.press(screen.getByRole("button", { name: `Earlier roll: ${initial}` }));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "bot", color: "#ff6a1a", texture: "flat" }));
  await fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await fireEvent.press(await screen.findByRole("link", { name: "Change look" }));
  expect(await screen.findByTestId("avatar-summary")).toHaveTextContent(initial);
});


const turtle = {
  version: 1 as const, id: "test-turtle", name: "Turtle",
  body: { path: "M15 50Q15 20 50 20Q85 20 85 50Q85 80 50 80Q15 80 15 50Z" },
  eyes: { x: 50, y: 43, spacing: 18, scale: 1 },
};

test("preserves a custom recipe while changing its color and texture", async () => {
  const service = new FakeBottoService();
  const recipe = encodeRecipe(turtle);
  service.reset({
    ...fakeSeeds.default,
    botFile: { avatar: { shape: recipe, color: "#663088", custom: true, imageKind: "shape" } },
  });
  await openPicker(service);
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Turtle · Custom color · Flat");
  await fireEvent.press(screen.getByTestId("avatar-color-teal"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "custom", color: "#14b3a5" }));
  await fireEvent.press(screen.getByTestId("avatar-texture-neon"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "custom", texture: "neon" }));
  expect(decodeRecipe((service.botFile().avatar as { shape: string }).shape)).toMatchObject(turtle);
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Turtle · Teal · Neon");
});

test("Milo’s sample character can be recolored, reopened and replaced without changing the paired bot", async () => {
  const paired = new FakeBottoService();
  await openPicker(paired, true);
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Bot · Orange · Flat");
  await fireEvent.press(screen.getByRole("button", { name: "Try the sample character" }));
  await waitFor(() => expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Cat · Orange · Flat"));
  expect(screen.getByText("Cat · Choose a shape to replace this character.")).toBeVisible();
  expect(screen.getByTestId("avatar-shape-cat")).not.toBeSelected();

  await fireEvent.press(screen.getByTestId("avatar-color-teal"));
  await waitFor(() => expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Cat · Teal · Flat"));
  await fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await fireEvent.press(await screen.findByRole("link", { name: "Change look" }));
  expect(await screen.findByTestId("avatar-color-teal")).toBeSelected();
  await fireEvent.press(screen.getByTestId("avatar-shape-egg"));
  await waitFor(() => expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Egg · Teal · Flat"));
  expect(screen.getByTestId("avatar-shape-egg")).toBeSelected();
  expect(paired.lookWrites()).toBe(0);
});

test("after a failed save, shows the saved look and accepts a deliberate retry", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  service.failNext("setLook", { code: "conflict", message: "The bot’s look changed on the host." });
  await openPicker(service);
  await fireEvent.press(screen.getByTestId("avatar-shape-flame"));

  expect(await screen.findByRole("alert")).toHaveTextContent("The bot’s look changed on the host.");
  expect(screen.getByTestId("avatar-shape-bot")).toBeSelected();
  expect(service.lookWrites()).toBe(0);
  await fireEvent.press(screen.getByTestId("avatar-shape-flame"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "flame" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("connection loss drops the waiting pick and recovery needs a new tap", async () => {
  const service = new FakeBottoService({ seed: "milo" });
  const release = Promise.withResolvers<void>();
  const save = service.setLook.bind(service);
  const writes = jest.spyOn(service, "setLook").mockImplementationOnce(async (look) => {
    await release.promise;
    return save(look);
  });
  await openPicker(service);

  await fireEvent.press(screen.getByTestId("avatar-shape-flame"));
  await fireEvent.press(screen.getByTestId("avatar-color-teal"));
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Flame · Teal · Flat");
  expect(writes).toHaveBeenCalledTimes(1);
  await act(async () => { service.setConnection({ state: "disconnected" }); });
  await fireEvent.press(screen.getByTestId("avatar-texture-neon"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Reconnect to change this look.");
  await fireEvent.press(screen.getByRole("button", { name: "Reconnect" }));
  await act(async () => { release.resolve(); });

  expect(writes).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("avatar-summary")).toHaveTextContent("Flame · Orange · Flat");
  expect(screen.queryByRole("alert")).toBeNull();
  await fireEvent.press(screen.getByTestId("avatar-color-teal"));
  await waitFor(() => expect(service.botFile().look).toMatchObject({ shape: "flame", color: "#14b3a5" }));
});

test.each(["2026-01-15T12:00:00Z", "2026-08-15T12:00:00Z", "2026-12-15T12:00:00Z"])(
  "the Settings festival greeting toggles in either direction on %s", async (date) => {
    jest.useFakeTimers({ now: new Date(date) });
    try {
      const service = new FakeBottoService();
      await renderRouter({
        _layout: () => (
          <ShellProvider service={service} workspaceScope="greeting-test">
            <Stack screenOptions={{ headerShown: false }} />
          </ShellProvider>
        ),
        "settings/index": SettingsRoute,
      }, { initialUrl: "/settings" });
      const greeting = await screen.findByRole("button", { name: "Botto" });
      expect(greeting).toHaveAccessibilityValue({ text: "Botto" });
      await fireEvent.press(greeting);
      expect(screen.getByRole("button", { name: "Botto" })).toHaveAccessibilityValue({ text: "ボット" });
      expect(screen.getAllByTestId("festival-attire", { includeHiddenElements: true })).toHaveLength(3);
      await fireEvent.press(greeting);
      expect(screen.getByRole("button", { name: "Botto" })).toHaveAccessibilityValue({ text: "Botto" });
      expect(screen.queryByTestId("festival-attire", { includeHiddenElements: true })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  },
);
