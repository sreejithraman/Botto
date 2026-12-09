import { describe, expect, it } from "vitest";

import type { Bot, ProviderStatus, Space } from "@botto/core/contract";
import { BottoServiceError } from "@botto/core/contract";
import {
  firstRunStep,
  guideForInstance,
  guideWithHome,
  providerGuides,
  needsBotSetup,
  providerCards,
  providerStep,
  providerSummary,
  providersNeedingSetup,
  setupMessage,
  showsProviderHelp,
} from "./firstRun.ts";

const fresh: Bot = { id: "project-fresh", name: "Botto", description: "", status: "idle", needsSetup: true };
const named: Bot = { id: "project-fresh", name: "Pip", description: "", status: "idle" };
const drawn: Bot = { ...named, name: "Botto", look: { v: 2, shape: "squircle", color: "#2bb6a8", texture: "flat", origin: "migrated" } };

function space(fields: Partial<Space> = {}): Space {
  return {
    id: "thread-main",
    title: "Botto",
    isMain: true,
    isPinned: false,
    isArchived: false,
    isUnread: false,
    status: "idle",
    preview: "",
    hasMessages: false,
    pendingRequests: [],
    ...fields,
  };
}

const provider = (driver: string, state: ProviderStatus["state"], id = driver): ProviderStatus => ({ id, driver, state });

describe("needsBotSetup (T3FirstRun)", () => {
  it("is a bot nobody has named, drawn or talked to", () => {
    expect(needsBotSetup(fresh, [])).toBe(true);
    expect(needsBotSetup(fresh, [space()])).toBe(true);
  });

  it("is never a bot someone named, drew or talked to", () => {
    expect(needsBotSetup(named, [])).toBe(false);
    // A v1 avatar reads as its migrated look: a bot someone set up.
    expect(needsBotSetup(drawn, [])).toBe(false);
    expect(needsBotSetup({ ...fresh, look: { v: 2, shape: "mug", origin: "random" } }, [])).toBe(false);
    expect(needsBotSetup(fresh, [space({ hasMessages: true, isMain: false, id: "thread-trip" })])).toBe(false);
  });

  it("trusts the host about a v1 avatar a read-only workspace hasn't migrated", () => {
    // The default name and no look, but the host saw an avatar in bot.json, so it doesn't ask.
    expect(needsBotSetup({ ...fresh, needsSetup: undefined } as unknown as Bot, [])).toBe(false);
  });

  it("keeps the default name as a choice once a look is saved", () => {
    expect(needsBotSetup({ ...fresh, look: { v: 2, shape: "mug", color: "#ff6a1a", origin: "chosen" } }, [])).toBe(false);
  });
});

describe("providersNeedingSetup", () => {
  it("asks for nothing while any provider is ready", () => {
    expect(providersNeedingSetup([provider("claudeAgent", "ready"), provider("codex", "needsSignIn")])).toEqual([]);
    expect(providersNeedingSetup([provider("opencode", "ready"), provider("codex", "notInstalled")])).toEqual([]);
  });

  it("walks through the providers Botto can explain", () => {
    const providers = [provider("claudeAgent", "needsSignIn"), provider("codex", "notInstalled"), provider("cursor", "off")];
    expect(providersNeedingSetup(providers).map((each) => each.driver)).toEqual(["claudeAgent", "codex"]);
  });

  it("takes a host that reports nothing as not asking for help", () => {
    expect(providersNeedingSetup([])).toEqual([]);
  });
});

describe("providerCards (MacProviderCopy)", () => {
  it("shows one card per provider, its closest account first", () => {
    const cards = providerCards([
      provider("codex", "notInstalled", "codex"),
      provider("claudeAgent", "off", "claude-work"),
      provider("claudeAgent", "needsSignIn", "claude"),
    ]);
    expect(cards.map((card) => [card.guide.name, card.state])).toEqual([
      ["Claude", "needsSignIn"],
      ["Codex", "notInstalled"],
    ]);
    expect(cards[0]?.guide.signInCommand).toBe("claude auth login");
    expect(cards[1]?.guide.installPage).toBe("https://developers.openai.com/codex/cli");
  });

  it("says why the bot can't think", () => {
    expect(providerSummary([provider("claudeAgent", "needsSignIn")], "Pip")).toBe(
      "Pip can’t think until you sign in to Claude or Codex.",
    );
    expect(providerSummary([provider("claudeAgent", "notInstalled")], "Pip")).toBe(
      "Pip needs Claude or Codex on this Mac to think.",
    );
  });
});

describe("setupMessage", () => {
  it("asks for a name, or says trying again is safe", () => {
    expect(setupMessage(new BottoServiceError({ code: "invalid", message: "Your bot needs a name." }))).toBe("Enter a name.");
    expect(setupMessage(new BottoServiceError({ code: "disconnected", message: "x" }))).toBe(
      "That didn’t save. Check the connection, then try again.",
    );
  });
});

describe("firstRunStep", () => {
  const base = { saving: false, saved: false, notNow: false, providers: undefined };

  it("meets a new bot first, and keeps it up while setup saves", () => {
    expect(firstRunStep({ ...base, bot: fresh, spaces: [] })).toBe("meet");
    expect(firstRunStep({ ...base, bot: named, spaces: [], saving: true })).toBe("meet");
  });

  it("waits for a bot before deciding", () => {
    expect(firstRunStep({ ...base, bot: undefined, spaces: [] })).toBeUndefined();
  });

  it("doesn't show the form again once setup saved, even before the bot's news arrives", () => {
    expect(firstRunStep({ ...base, bot: fresh, spaces: [], saved: true })).toBeUndefined();
  });

  it("guides to a provider after setup until one works, or the person puts it off", () => {
    const missing = [provider("claudeAgent", "needsSignIn")];
    expect(firstRunStep({ ...base, bot: named, spaces: [space()], saved: true, providers: missing })).toBe("providers");
    expect(firstRunStep({ ...base, bot: named, spaces: [], saved: true, providers: missing, notNow: true })).toBeUndefined();
  });

  it("never shows a bot set up before the guide, even without a provider", () => {
    const missing = [provider("claudeAgent", "needsSignIn")];
    expect(firstRunStep({ ...base, bot: named, spaces: [], providers: missing })).toBeUndefined();
  });

  it("goes Home once a provider works, or when nothing was reported", () => {
    expect(firstRunStep({ ...base, bot: named, spaces: [], saved: true, providers: [provider("codex", "ready")] })).toBeUndefined();
    expect(firstRunStep({ ...base, bot: named, spaces: [], saved: true, providers: [] })).toBeUndefined();
  });

  it("never shows a returning bot first run", () => {
    expect(firstRunStep({ ...base, bot: named, spaces: [space({ hasMessages: true })] })).toBeUndefined();
    expect(firstRunStep({ ...base, bot: drawn, spaces: [] })).toBeUndefined();
  });
});

describe("showsProviderHelp (MacProviderBanner, W34)", () => {
  const signedOut: ProviderStatus[] = [
    { id: "claude", driver: "claudeAgent", state: "needsSignIn" },
    { id: "codex", driver: "codex", state: "notInstalled" },
  ];
  const ready: ProviderStatus[] = [...signedOut, { id: "other", driver: "opencode", state: "ready" }];
  const base = { bot: named, spaces: [space({ hasMessages: true })], connected: true, providers: signedOut };

  it("helps a set-up bot that nothing can answer for, on Home and in a Space", () => {
    expect(showsProviderHelp(base)).toBe(true);
    expect(showsProviderHelp({ ...base, spaces: [] })).toBe(true);
  });

  it("goes once any provider works, or when the host reports none it can explain", () => {
    expect(showsProviderHelp({ ...base, providers: ready })).toBe(false);
    expect(showsProviderHelp({ ...base, providers: [] })).toBe(false);
  });

  it("waits for the connection's check, and says nothing while disconnected", () => {
    expect(showsProviderHelp({ ...base, providers: undefined })).toBe(false);
    expect(showsProviderHelp({ ...base, connected: false })).toBe(false);
  });

  it("leaves a bot nobody has set up to first run", () => {
    expect(showsProviderHelp({ ...base, bot: fresh, spaces: [] })).toBe(false);
    expect(showsProviderHelp({ ...base, bot: undefined })).toBe(false);
  });
});

describe("guideForInstance (W34)", () => {
  it("names the provider a turn ran on, by driver or through the host's providers", () => {
    expect(guideForInstance("claudeAgent")?.name).toBe("Claude");
    expect(guideForInstance("work-codex", [{ id: "work-codex", driver: "codex", state: "ready" }])?.name).toBe("Codex");
  });

  it("names none it doesn't explain", () => {
    expect(guideForInstance(undefined)).toBeUndefined();
    expect(guideForInstance("opencode", [{ id: "opencode", driver: "opencode", state: "ready" }])).toBeUndefined();
  });
});

describe("signing in to Botto's provider homes (W139)", () => {
  const claude = providerGuides[0]!;
  const codex = providerGuides[1]!;

  it("names the home the host runs each provider with", () => {
    const cards = providerCards([
      { id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", home: "/Users/a/.botto/t3-server/providers/claude" },
      { id: "codex", driver: "codex", state: "needsSignIn", home: "/Users/a/.botto/t3-server/providers/codex" },
    ]);
    expect(cards.map((card) => card.guide.signInCommand)).toEqual([
      "CLAUDE_CONFIG_DIR=/Users/a/.botto/t3-server/providers/claude claude auth login",
      "CODEX_HOME=/Users/a/.botto/t3-server/providers/codex codex login",
    ]);
  });

  it("uses the home of the account that needs signing in", () => {
    const cards = providerCards([
      { id: "claude-work", driver: "claudeAgent", state: "off", home: "/work" },
      { id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", home: "/botto" },
    ]);
    expect(cards[0]?.guide.signInCommand).toBe("CLAUDE_CONFIG_DIR=/botto claude auth login");
  });

  it("names the home in a failed turn's guide too", () => {
    const providers: ProviderStatus[] = [{ id: "codex", driver: "codex", state: "needsSignIn", home: "/h/codex" }];
    expect(guideForInstance("codex", providers)?.signInCommand).toBe("CODEX_HOME=/h/codex codex login");
  });

  it("keeps the plain command for a host that names no home", () => {
    expect(guideWithHome(claude, undefined).signInCommand).toBe("claude auth login");
    const providers: ProviderStatus[] = [{ id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn" }];
    expect(guideForInstance("claudeAgent", providers)?.signInCommand).toBe("claude auth login");
  });

  it("names the provider but offers no command before the host reports it", () => {
    const guide = guideForInstance("claudeAgent");
    expect(guide?.name).toBe("Claude");
    expect(guide?.signInCommand).toBeUndefined();
  });

  it("offers no Terminal sign-in for a home Botto can't name", () => {
    const providers: ProviderStatus[] = [
      { id: "claudeAgent", driver: "claudeAgent", state: "needsSignIn", homeUnknown: true },
      { id: "codex", driver: "codex", state: "needsSignIn", homeUnknown: true },
    ];
    expect(providerCards(providers).map((card) => card.guide.signInCommand)).toEqual([undefined, undefined]);
    expect(guideForInstance("codex", providers)?.signInCommand).toBeUndefined();
    expect(providerStep("needsSignIn", undefined)).toBe("Sign in the way the engine’s settings set it up, then come back.");
    expect(providerStep("needsSignIn", "claude auth login")).toBe("Open Terminal, paste this, and follow along in your browser:");
  });

  it("offers the command of an account Botto can name, though one it can't comes first", () => {
    const cards = providerCards([
      { id: "codex-managed", driver: "codex", state: "needsSignIn", homeUnknown: true },
      { id: "codex", driver: "codex", state: "needsSignIn", home: "/data/providers/codex" },
    ]);
    expect(cards[0]?.guide.signInCommand).toBe("CODEX_HOME=/data/providers/codex codex login");
  });

  it("quotes a path the shell would split, and leaves ~/ for the shell to expand", () => {
    expect(guideWithHome(claude, "/Users/a b/it's").signInCommand).toBe(`CLAUDE_CONFIG_DIR='/Users/a b/it'\\''s' claude auth login`);
    expect(guideWithHome(codex, "~/my homes/codex").signInCommand).toBe("CODEX_HOME=~/'my homes/codex' codex login");
    expect(guideWithHome(codex, "~/codex").signInCommand).toBe("CODEX_HOME=~/codex codex login");
    expect(guideWithHome(codex, "/a/~b").signInCommand).toBe("CODEX_HOME='/a/~b' codex login");
  });
});
