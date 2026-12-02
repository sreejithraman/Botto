import type { Unconfirmed } from "@botto/core/presentation";
import { act, renderHook } from "@testing-library/react-native";
import * as React from "react";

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
  jest.isolateModules(() => {
    jest.doMock("react", () => React);
    drafts = require("./drafts");
  });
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
  const read = (id: string) => JSON.parse(Storage.getItemSync(JSON.stringify(["space-draft", setup, id]))!).text;
  expect([read("cleared"), read("edited"), read("new")]).toEqual(["", "My newer draft", "First import"]);
});

test.each([undefined, "A newer draft"])("recovers an outstanding submission from storage with edit %s", async (edit) => {
  const scope = `recovery-${edit}`;
  const send: Unconfirmed = { text: "Book the train", attachments: [], selection: "opening", queuedBefore: 0 };
  const first = relaunch();
  first.setSpaceDraft(scope, "lisbon", send.text);
  const before = await renderHook(() => first.useSpaceDraft(scope, "lisbon"));
  await act(() => before.result.current.beginSend(send));
  if (edit) await act(() => before.result.current.edit(edit));
  await before.unmount();

  const reopened = relaunch();
  const after = await renderHook(() => reopened.useSpaceDraft(scope, "lisbon"));
  expect(after.result.current.draft.pending?.send).toEqual(send);
  expect(after.result.current.draft.text).toBe(edit ?? send.text);
  await act(() => {
    after.result.current.finishSend(after.result.current.draft.pending!.send, true);
  });
  expect(after.result.current.draft.pending).toBeUndefined();
  expect(after.result.current.draft.text).toBe(edit ?? "");
});
