import { FakeBottoService } from "@botto/core/fake";
import { act, renderHook } from "@testing-library/react-native";
import { useFreshDraft } from "./freshDraft";

test("the unsent fresh draft follows the saved setup through a same-project re-pair", async () => {
  const view = await renderHook(({ service, setup }: { service: FakeBottoService; setup: string }) => useFreshDraft(service, setup), {
    initialProps: { service: new FakeBottoService(), setup: "verified-setup" },
  });
  await act(() => view.result.current.update({ name: "Kyoto", text: "Find a quiet garden" }));

  await view.rerender({ service: new FakeBottoService(), setup: "verified-setup" });
  expect(view.result.current.draft).toMatchObject({ name: "Kyoto", text: "Find a quiet garden" });

  await view.rerender({ service: new FakeBottoService(), setup: "other-setup" });
  expect(view.result.current.draft).toMatchObject({ name: "", text: "" });
});
