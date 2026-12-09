import { describe, expect, it } from "vitest";

import type { Reply } from "./wire.ts";
import { providerStatuses } from "./workspace.ts";

type Provider = Reply<"server.refreshProviders">["providers"][number];

function provider(instanceId: string, driver: string, auth: "authenticated" | "unauthenticated" = "unauthenticated"): Provider {
  return {
    instanceId, driver, enabled: true, installed: true, status: "ready", models: [],
    auth: { status: auth },
  } as unknown as Provider;
}

describe("providerStatuses: each provider's home (W139)", () => {
  const homes = { claudeAgent: "/data/providers/claude", codex: "/data/providers/codex" };

  it("is the host's home for its driver", () => {
    expect(providerStatuses([provider("claudeAgent", "claudeAgent"), provider("work", "codex")], homes)).toEqual([
      { id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", home: "/data/providers/claude" },
      { id: "work", driver: "codex", state: "needsSignIn", home: "/data/providers/codex" },
    ]);
  });

  it("is the instance's homePath when T3's settings set one", () => {
    const settings = { providerInstances: { claudeAgent: { driver: "claudeAgent", config: { homePath: " ~/.claude " } } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, settings)[0]?.home).toBe("~/.claude");
  });

  it("is absent for a driver the host names no home for, or with no homes", () => {
    expect(providerStatuses([provider("cursor", "cursor")], homes)[0]).toEqual({ id: "cursor", driver: "cursor", state: "needsSignIn" });
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")])[0]).not.toHaveProperty("home");
  });
});
