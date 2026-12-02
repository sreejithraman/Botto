import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import SpacesRoute from "../app";

test("lists sample Spaces and opens a conversation from the shared fake", async () => {
  await render(
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 47, right: 0, bottom: 34, left: 0 },
    }}>
      <SpacesRoute />
    </SafeAreaProvider>,
  );
  const space = await screen.findByRole("button", { name: "Lisbon trip" });
  await fireEvent.press(space);

  expect(await screen.findByRole("header", { name: "Lisbon trip" })).toBeVisible();
  expect(screen.getByText("Plan three days in Lisbon.")).toBeVisible();

  await fireEvent.press(screen.getByRole("button", { name: "Spaces" }));
  expect(screen.getByRole("button", { name: "Lisbon trip" })).toBeVisible();
});
