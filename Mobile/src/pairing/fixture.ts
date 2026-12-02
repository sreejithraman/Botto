import { FakeBottoService } from "@botto/core/fake";
import { encodeConnectionConfiguration, PhonePairingError, type ConnectionConfiguration } from "@botto/core/pairing";
import { demoService } from "../shell/demoService";
import type { PairingRuntime } from "./connection";
import { createMemoryCredentialStore } from "./credentials";

const origin = "https://studio.example";
const environmentID = "pairing-fixture";
const projectID = "project-fresh";
const workspaceRoot = "/fixture";

const candidate: ConnectionConfiguration = {
  id: "b25ef171-a870-4b26-a040-6e1b35d9248b",
  serverURL: origin, username: "", password: "", connectionHeaders: {},
  installID: environmentID,
  t3: { accessToken: "fixture", environmentID, label: "Studio Mac" },
};

export function pairingFixture(paired = false): PairingRuntime {
  const confirmedProject = paired ? "project-pip" : projectID;
  return {
    async exchange(review, { signal } = {}) {
      if (signal?.aborted) throw new PhonePairingError("cancelled");
      if (!review.routes.includes(origin) || review.credential !== "sample") {
        throw new PhonePairingError("credentialRefused");
      }
      return candidate;
    },
    service(configuration: ConnectionConfiguration) {
      return Object.assign(paired ? demoService() : new FakeBottoService({ seed: "fresh" }), {
        pairingConfirmation: () => ({ route: configuration.serverURL, environmentID, projectID: confirmedProject, workspaceRoot }),
      });
    },
  };
}

export function pairingFixtureCredentials(paired: boolean) {
  return createMemoryCredentialStore(paired ? encodeConnectionConfiguration({
    ...candidate, t3: { ...candidate.t3!, projectID: "project-pip", workspaceRoot },
  }) : undefined);
}
