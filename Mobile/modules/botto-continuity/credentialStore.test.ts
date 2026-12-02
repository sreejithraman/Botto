import { readFileSync } from "node:fs";
import { join } from "node:path";
import { requireNativeModule } from "expo";
import { credentialStore, importLegacyData } from "./index";

const native = requireNativeModule("BottoContinuity");

test.each([
  "Tests/BottoCoreTests/Fixtures/Pairing/single-route-t3-connection.json",
  "packages/core/src/pairing/fixtures/multi-route-t3-connection.json",
])("keeps the original Swift connection bytes in %s", async (path) => {
  const original = readFileSync(join(__dirname, "../../..", path), "utf8");
  await native.saveConnection(original);
  expect(await credentialStore.load()).toBe(original);
  await credentialStore.save(original);
  expect(await native.loadConnection()).toBe(original);
  await expect(credentialStore.save("{}")).rejects.toThrow();
  expect(await native.loadConnection()).toBe(original);
  await credentialStore.clear();
  expect(await credentialStore.load()).toBeUndefined();
});

test("an unreadable connection stays in storage and surfaces an error", async () => {
  await native.saveConnection("corrupt");
  await expect(credentialStore.load()).rejects.toThrow();
  expect(await native.loadConnection()).toBe("corrupt");
  await credentialStore.clear();
});

test("the isolated import returns empty settings and drafts", async () => {
  await expect(importLegacyData("5E0D3B52-9E4A-4F0B-9B7E-2D8A5C1E7F10")).resolves.toEqual({
    settings: {}, drafts: [],
  });
});
