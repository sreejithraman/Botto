const mockValues = new Map<string, string>();
jest.mock("expo-sqlite/kv-store", () => ({
  Storage: {
    getItemSync: (key: string) => mockValues.get(key) ?? null,
    setItemSync: (key: string, value: string | ((previous: string | null) => string)) =>
      mockValues.set(key, typeof value === "string" ? value : value(mockValues.get(key) ?? null)),
    getAllKeysSync: () => [...mockValues.keys()],
    removeItemSync: (key: string) => mockValues.delete(key),
  },
}));

function relaunch() {
  let drafts!: typeof import("./drafts");
  jest.isolateModules(() => { drafts = require("./drafts"); });
  return drafts;
}

test("SwiftUI draft seeds cannot overwrite durable edits or an explicit clear after relaunch", () => {
  const setup = "paired-setup";
  const legacy = new Map([["cleared", "Old text"], ["edited", "Earlier text"], ["new", "First import"]]);
  const store = relaunch();
  store.seedSpaceDrafts(setup, legacy);
  store.setSpaceDraft(setup, "cleared", "");
  store.setSpaceDraft(setup, "edited", "My newer draft");
  relaunch().seedSpaceDrafts(setup, legacy);

  const { Storage } = require("expo-sqlite/kv-store") as typeof import("expo-sqlite/kv-store");
  const read = (id: string) => Storage.getItemSync(JSON.stringify(["space-draft", setup, id]));
  expect([read("cleared"), read("edited"), read("new")]).toEqual(["", "My newer draft", "First import"]);
});
