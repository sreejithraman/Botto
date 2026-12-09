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
    expect(spelled("/../a")).toBe("/a");
    // Climbing out of ~ depends on where the engine's home is.
    expect(providerStatuses(
      [provider("claudeAgent", "claudeAgent")], homes,
      { providerInstances: { claudeAgent: { driver: "claudeAgent", config: { homePath: "~/../.claude-work" } } } },
    )[0]?.homeUnknown).toBe(true);
    // A literal variable is passed through as the engine passes it.
    const variable = { providerInstances: { claudeAgent: { driver: "claudeAgent", environment: [
      { name: "CLAUDE_CONFIG_DIR", value: "/Users/a/claude/", sensitive: false },
    ] } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, variable)[0]?.home).toBe("/Users/a/claude/");
  });

  it("is unknown for a provider T3 signs in itself, whatever settings Botto last read", () => {
    // Pinned T3 marks managed Codex both ways: it can sign in, and it reports its runtime paths.
    const managed = { ...provider("codex", "codex"), setup: { canAuthenticate: true, canInstall: false }, runtimePaths: { homePath: "/h/.codex", shadowHomePath: null } } as unknown as Provider;
    const external = { providerInstances: { codex: { driver: "codex", config: { homePath: "/old" } } } };
    expect(providerStatuses([managed], homes, external)[0]).toEqual({ id: "codex", driver: "codex", state: "needsSignIn", homeUnknown: true });
    const signsIn = { ...provider("codex", "codex"), setup: { canAuthenticate: true, canInstall: false } } as unknown as Provider;
    expect(providerStatuses([signsIn], homes)[0]?.homeUnknown).toBe(true);
  });

  it("is the shadow home even when the shared one can't be named", () => {
    const settings = { providerInstances: { codex: { driver: "codex", config: { homePath: "~/../shared", shadowHomePath: "/Users/a/.codex-work" } } } };
    expect(providerStatuses([provider("codex", "codex")], homes, settings)[0]?.home).toBe("/Users/a/.codex-work");
  });

  it("is unknown for a variable that starts with ~, which T3 passes on unexpanded", () => {
    const settings = { providerInstances: { claudeAgent: { driver: "claudeAgent", environment: [
      { name: "CLAUDE_CONFIG_DIR", value: "~/.claude", sensitive: false },
    ] } } };
    expect(providerStatuses([provider("claudeAgent", "claudeAgent")], homes, settings)[0]?.homeUnknown).toBe(true);
  });

  it("says nothing of homes for a provider Botto doesn't guide, even one T3 signs in", () => {
    const antigravity = { ...provider("antigravity", "antigravity"), setup: { canAuthenticate: true, canInstall: false } } as unknown as Provider;
    expect(providerStatuses([antigravity], homes)[0]).toEqual({ id: "antigravity", driver: "antigravity", state: "needsSignIn" });
  });

  it("is unknown for Claude and Codex while T3's current settings can't be read", () => {
    expect(providerStatuses([provider("claudeAgent", "claudeAgent"), provider("cursor", "cursor")], homes, null)).toEqual([
      { id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", homeUnknown: true },
      { id: "cursor", driver: "cursor", state: "needsSignIn" },
    ]);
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
