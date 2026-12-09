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

  it("spells a configured home as T3 resolves it, so Claude finds its sign-in", () => {
    const spelled = (homePath: string) => providerStatuses(
      [provider("claudeAgent", "claudeAgent")], homes,
      { providerInstances: { claudeAgent: { driver: "claudeAgent", config: { homePath } } } },
    )[0]?.home;
    expect(spelled("~/claude-work/")).toBe("~/claude-work");
    expect(spelled("/Users/a//work/./claude/../claude-b/")).toBe("/Users/a/work/claude-b");
    expect(spelled("~/")).toBe("~");
    // A literal variable is passed through as the engine passes it.
    const variable = { providerInstances: { claudeAgent: { driver: "claudeAgent", environment: [
      { name: "CLAUDE_CONFIG_DIR", value: "/Users/a/claude/", sensitive: false },
    ] } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, variable)[0]?.home).toBe("/Users/a/claude/");
  });

  it("is the shadow or shared home T3 reports running Codex with, over its settings", () => {
    const reported = (runtimePaths: { homePath: string; shadowHomePath: string | null }) =>
      ({ ...provider("codex", "codex"), runtimePaths }) as unknown as Provider;
    const stale = { providerInstances: { codex: { driver: "codex", config: { homePath: "/old" } } } };
    expect(providerStatuses([reported({ homePath: "/work/codex", shadowHomePath: null })], homes, stale)[0]?.home).toBe("/work/codex");
    expect(providerStatuses([reported({ homePath: "/work/codex", shadowHomePath: "/work/codex-me" })], homes)[0]?.home).toBe("/work/codex-me");
    const managed = { providerInstances: { codex: { driver: "codex", config: { setupMode: "managed" } } } };
    expect(providerStatuses([reported({ homePath: "/work/codex", shadowHomePath: null })], homes, managed)[0]?.homeUnknown).toBe(true);
  });

  it("is Codex's shadow home when one is set, since its sign-in lives there", () => {
    const settings = { providerInstances: { codex: { driver: "codex", config: { homePath: "/shared", shadowHomePath: "/Users/a/.codex-work" } } } };
    expect(providerStatuses([provider("codex", "codex")], homes, settings)[0]?.home).toBe("/Users/a/.codex-work");
  });

  it("is the instance's own variable when its settings set no home", () => {
    const settings = { providerInstances: { work: { driver: "claudeAgent", environment: [
      { name: "OTHER", value: "/x", sensitive: false },
      { name: "CLAUDE_CONFIG_DIR", value: "/Users/a/.claude-work", sensitive: false },
    ] } } };
    expect(providerStatuses([provider("work", "claudeAgent")], homes, settings)[0]?.home).toBe("/Users/a/.claude-work");
  });

  it("is unknown when the instance's variable is hidden, or T3 signs Codex in itself", () => {
    const hidden = { providerInstances: { claudeAgent: { driver: "claudeAgent", environment: [
      { name: "CLAUDE_CONFIG_DIR", value: "", sensitive: true, valueRedacted: true },
    ] } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, hidden)[0])
      .toEqual({ id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", homeUnknown: true });
    const managed = { providerInstances: { codex: { driver: "codex", config: { setupMode: "managed" } } } };
    expect(providerStatuses([provider("codex", "codex")], homes, managed)[0])
      .toEqual({ id: "codex", driver: "codex", state: "needsSignIn", homeUnknown: true });
  });

  it("is unknown for a relative path, which only the engine can resolve", () => {
    const settings = { providerInstances: { claudeAgent: { driver: "claudeAgent", config: { homePath: "claude-home" } } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, settings)[0])
      .toEqual({ id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", homeUnknown: true });
  });

  it("is absent for a driver the host names no home for, or with no homes", () => {
    expect(providerStatuses([provider("cursor", "cursor")], homes)[0]).toEqual({ id: "cursor", driver: "cursor", state: "needsSignIn" });
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")])[0]).toEqual({ id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn" });
  });
});
