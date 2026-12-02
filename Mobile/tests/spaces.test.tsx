import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import SpacesRoute from "../app";

test("lists sample Spaces and opens a conversation from the shared fake", async () => {
  await renderRouter({ index: SpacesRoute });
  const space = await screen.findByRole("button", { name: "Lisbon trip" });
  expect(screen.getByRole("button", { name: "Pip" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Garden plan" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Tax documents" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Old ideas" })).toBeNull();
  await fireEvent.press(space);

  expect(await screen.findByRole("header", { name: "Lisbon trip" })).toBeVisible();
  expect(screen.getByText("Plan three days in Lisbon.")).toBeVisible();

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  expect(screen.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
});
