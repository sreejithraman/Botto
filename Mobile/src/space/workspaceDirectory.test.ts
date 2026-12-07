import { emptySnapshot } from "@botto/core/contract";
import { FakeBottoService } from "@botto/core/fake";
import { Storage } from "expo-sqlite/kv-store";
import { workspaceDirectory } from "./workspaceDirectory";

jest.mock("expo-sqlite/kv-store");

afterEach(() => {
  workspaceDirectory.setActiveScope(undefined);
  workspaceDirectory.forget();
});

test("an authoritative empty directory supersedes an old list and a different pairing cannot recover it", async () => {
  const directory = await new FakeBottoService().snapshot();
  workspaceDirectory.setActiveScope("first");
  workspaceDirectory.save("first", directory);
  expect(workspaceDirectory.load("first")?.spaces.length).toBeGreaterThan(0);

  workspaceDirectory.save("first", emptySnapshot);
  expect(workspaceDirectory.load("first")?.spaces).toEqual([]);

  workspaceDirectory.setActiveScope("second");
  expect(workspaceDirectory.load("second")).toBeUndefined();
  workspaceDirectory.save("second", directory);
  workspaceDirectory.save("first", emptySnapshot);
  expect(workspaceDirectory.load("second")?.spaces).toEqual(directory.spaces);
  expect(workspaceDirectory.load("first")).toBeUndefined();
});

test.each(["{", '{"version":0,"scope":"first","spaces":[]}'])("ignores an unreadable directory: %s", (raw) => {
  Storage.setItemSync("space-directory", raw);
  expect(workspaceDirectory.load("first")).toBeUndefined();
});
