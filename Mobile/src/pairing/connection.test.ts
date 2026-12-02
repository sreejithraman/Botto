import { encodeConnectionConfiguration, type ConnectionConfiguration } from "@botto/core/pairing";
import { createMemoryCredentialStore } from "./credentials";
import { openPairing, type PairingRuntime } from "./connection";
import { FakeBottoService } from "@botto/core/fake";

const candidate: ConnectionConfiguration = {
  id: "5d387d2e-1883-4c52-be87-095000d13228",
  serverURL: "https://mac.example",
  username: "", password: "", connectionHeaders: {},
  installID: "mac",
  t3: { environmentID: "mac", accessToken: "sample" },
};
const confirmation = {
  route: candidate.serverURL, environmentID: "mac", projectID: "project", workspaceRoot: "/work",
};
const saved = {
  ...candidate, id: "e31742cf-1e6f-4b11-b741-fde9a2721bb8",
  t3: { ...candidate.t3!, projectID: "project", workspaceRoot: "/work" },
};

function fixture() {
  const service = new FakeBottoService();
  const disconnect = jest.spyOn(service, "disconnect");
  const runtime: PairingRuntime = {
    exchange: jest.fn(),
    service: () => Object.assign(service, { pairingConfirmation: () => confirmation }),
  };
  return { runtime, disconnect };
}

test("a re-pair on a verified route keeps the setup and commits its new token", async () => {
  const { runtime } = fixture();
  const credentials = createMemoryCredentialStore(encodeConnectionConfiguration(saved));
  const opened = await openPairing(runtime, credentials, candidate, saved, new AbortController().signal);
  expect(opened.configuration.id).toBe(saved.id);
  expect(await credentials.load()).toBe(encodeConnectionConfiguration(opened.configuration));
});

test("a failed credential commit leaves the saved setup and closes the provisional connection", async () => {
  const { runtime, disconnect } = fixture();
  const credentials = createMemoryCredentialStore("previous");
  jest.spyOn(credentials, "save").mockRejectedValue(new Error("locked"));
  await expect(openPairing(runtime, credentials, candidate, saved, new AbortController().signal)).rejects.toThrow();
  expect(await credentials.load()).toBe("previous");
  expect(disconnect).toHaveBeenCalled();
});

test("a reachable new address cannot claim the old setup identity", async () => {
  const { runtime } = fixture();
  const credentials = createMemoryCredentialStore(encodeConnectionConfiguration(saved));
  const unrelatedAddress = { ...saved, serverURL: "https://previous.example" };
  const opened = await openPairing(runtime, credentials, candidate, unrelatedAddress, new AbortController().signal);
  expect(opened.configuration.id).toBe(candidate.id);
});

test("a cancellation during connection never commits the candidate", async () => {
  const { runtime, disconnect } = fixture();
  const service = runtime.service(candidate);
  let complete!: () => void;
  jest.spyOn(service, "connect").mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
  const credentials = createMemoryCredentialStore("previous");
  const controller = new AbortController();
  const opening = openPairing(runtime, credentials, candidate, saved, controller.signal);
  controller.abort();
  expect(disconnect).toHaveBeenCalled();
  complete();
  await expect(opening).rejects.toMatchObject({ code: "cancelled" });
  expect(await credentials.load()).toBe("previous");
});
