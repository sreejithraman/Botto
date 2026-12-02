import type { BotLook } from "@botto/core/contract";
import { chooseLook } from "@botto/core/domain";
import { FakeBottoService } from "@botto/core/fake";
import { act, renderHook } from "@testing-library/react-native";
import { useFirstRunLook } from "./useFirstRunLook";

test("offers a stable first-run proposal and keeps picks local until setup saves", async () => {
  const service = new FakeBottoService({ seed: "fresh" });
  const { result, rerender } = await renderHook(({ saved }: { saved?: BotLook }) => useFirstRunLook(saved), {
    initialProps: { saved: (await service.snapshot()).bot?.look },
  });
  const proposed = result.current.look;
  expect(proposed).toMatchObject({ origin: "random" });
  await rerender({ saved: undefined });
  expect(result.current.look).toEqual(proposed);

  const existing = chooseLook(undefined, { shape: "egg" });
  await rerender({ saved: existing });
  expect(result.current.look).toBe(existing);
  await act(async () => result.current.pick(chooseLook(existing, { shape: "flame" })));
  await rerender({ saved: chooseLook(existing, { shape: "cloud" }) });
  expect(result.current.look).toMatchObject({ shape: "flame", origin: "chosen" });
  expect(service.lookWrites()).toBe(0);

  await service.setUpBot({ name: "Miso", look: result.current.look });
  expect((await service.snapshot()).bot).toMatchObject({ name: "Miso", look: { shape: "flame" } });
  expect(service.lookWrites()).toBe(1);
});
