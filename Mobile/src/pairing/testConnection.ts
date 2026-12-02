import type { FakeBottoService } from "@botto/core/fake";
import { encodeConnectionConfiguration, type ConnectionConfiguration } from "@botto/core/pairing";
import { credentialStore } from "../../modules/botto-continuity";
import { createPairingRuntime, type PairingRuntime } from "./connection";

// Route suites use the real saved-connection entry point with an injected service and no socket.
export const testConnection: ConnectionConfiguration = {
  id: "adb1a9f1-a2f7-4269-ba29-7208877f5b49",
  serverURL: "https://studio.example", username: "", password: "", connectionHeaders: {},
  installID: "studio",
  t3: { environmentID: "studio", accessToken: "saved-token", projectID: "bot-project", workspaceRoot: "/work" },
};

export function mockSavedConnection(service: FakeBottoService, config = testConnection) {
  const runtime: PairingRuntime = {
    exchange: jest.fn(),
    service: () => Object.assign(service, {
      pairingConfirmation: () => ({
        route: config.serverURL,
        environmentID: config.t3!.environmentID,
        projectID: config.t3!.projectID!,
        workspaceRoot: config.t3!.workspaceRoot!,
      }),
    }),
  };
  jest.mocked(createPairingRuntime).mockReturnValue(runtime);
  jest.mocked(credentialStore.load).mockResolvedValue(encodeConnectionConfiguration(config));
  return runtime;
}
