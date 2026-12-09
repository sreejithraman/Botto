/**
 * First run's rules, ported from BottoCore's `T3FirstRun` and BottoMac's
 * `MacProviderCopy`: when a bot still needs setting up, which providers to
 * walk someone through, and what to say. Pure, so Vitest checks them.
 */
import type { Bot, ProviderState, ProviderStatus, Space } from "../contract/index.ts";
import { BottoServiceError } from "../contract/index.ts";

/**
 * A bot nobody has named, drawn or talked to yet, as the host says
 * (`T3FirstRun.needsBotSetup`: the default name, no look, no v1 avatar, no
 * messages). The window checks what it can see too, so a host's stale word
 * never puts a bot that has a look or has talked back into first run.
 */
export function needsBotSetup(bot: Bot, spaces: readonly Space[]): boolean {
  return bot.needsSetup === true && bot.look === undefined && !spaces.some((space) => space.hasMessages);
}

/** The two providers Botto explains how to set up. */
export interface ProviderGuide {
  readonly driver: string;
  readonly name: string;
  readonly installPage: string;
  /**
   * What to type in Terminal to sign in, naming the provider's home when the
   * host has one (ADR 0020). None when Botto can't name the home it needs.
   */
  readonly signInCommand?: string;
  /** The variable that names the provider's home. */
  readonly homeVariable: string;
}

export const providerGuides: readonly ProviderGuide[] = [
  {
    driver: "claudeAgent",
    name: "Claude",
    installPage: "https://claude.com/product/claude-code",
    signInCommand: "claude auth login",
    homeVariable: "CLAUDE_CONFIG_DIR",
  },
  {
    driver: "codex",
    name: "Codex",
    installPage: "https://developers.openai.com/codex/cli",
    signInCommand: "codex login",
    homeVariable: "CODEX_HOME",
  },
];

const guideFor = (driver: string) => providerGuides.find((guide) => guide.driver === driver);

/**
 * The guide for signing in to the provider's home. Claude keys its sign-in
 * to the exact `CLAUDE_CONFIG_DIR`, so the path is the host's, unchanged.
 */
export function guideWithHome(guide: ProviderGuide, home: string | undefined): ProviderGuide {
  if (!home) return guide;
  return { ...guide, signInCommand: `${guide.homeVariable}=${shellWord(home)} ${guide.signInCommand}` };
}

/**
 * The guide for one account. No Terminal sign-in until the host has reported
 * the account, or when its home is one Botto can't name: a plain command
 * could sign in to the person's own home instead of the one the engine uses.
 */
function guideForAccount(guide: ProviderGuide, account: ProviderStatus | undefined): ProviderGuide {
  if (!account || account.homeUnknown) {
    const { signInCommand: _, ...rest } = guide;
    return rest;
  }
  return guideWithHome(guide, account.home);
}

/** One shell word: plain when safe, else single-quoted. A leading `~/` stays outside the quotes so the shell expands it. */
function shellWord(value: string): string {
  if (/^[A-Za-z0-9_@%+=:,./~-]+$/.test(value) && !value.slice(1).includes("~")) return value;
  if (value.startsWith("~/")) return `~/${shellWord(value.slice(2))}`;
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/**
 * The guide for the provider a turn ran on: its instance ID names a driver
 * Botto explains, either itself (`claudeAgent`) or through the providers the
 * host reported. Undefined for one Botto doesn't explain.
 */
export function guideForInstance(instanceId: string | undefined, providers: readonly ProviderStatus[] = []): ProviderGuide | undefined {
  if (!instanceId) return undefined;
  const provider = providers.find((candidate) => candidate.id === instanceId);
  const guide = guideFor(instanceId) ?? guideFor(provider?.driver ?? "");
  return guide && guideForAccount(guide, provider);
}

/** Providers to walk someone through, or none while any provider works. A host that reports nothing isn't asking for help. */
export function providersNeedingSetup(providers: readonly ProviderStatus[]): readonly ProviderStatus[] {
  if (providers.some((provider) => provider.state === "ready")) return [];
  return providers.filter((provider) => guideFor(provider.driver) !== undefined);
}

export interface ProviderCard {
  readonly guide: ProviderGuide;
  readonly state: Exclude<ProviderState, "ready">;
}

/** One card per provider, whichever of its accounts is closest to working. */
export function providerCards(providers: readonly ProviderStatus[]): readonly ProviderCard[] {
  const closest = ["needsSignIn", "notWorking", "notInstalled", "off"] as const;
  return providerGuides.flatMap((guide) => {
    const accounts = providers.filter((provider) => provider.driver === guide.driver);
    const state = closest.find((candidate) => accounts.some((provider) => provider.state === candidate));
    // Of accounts in that state, one Botto can give a Terminal sign-in for.
    const account = accounts.find((provider) => provider.state === state && !provider.homeUnknown)
      ?? accounts.find((provider) => provider.state === state);
    return state ? [{ guide: guideForAccount(guide, account), state }] : [];
  });
}

/** Where a provider stands, in a few words. */
export function providerStatusWords(state: ProviderCard["state"]): string {
  switch (state) {
    case "needsSignIn":
      return "Installed. Just needs you to sign in.";
    case "notInstalled":
      return "Not on this Mac yet.";
    case "notWorking":
      return "Installed, but not answering right now.";
    case "off":
      return "Turned off on this Mac.";
  }
}

/** What to do next for a provider. */
export function providerStep(state: ProviderCard["state"], signInCommand?: string): string {
  switch (state) {
    case "needsSignIn":
      return signInCommand
        ? "Open Terminal, paste this, and follow along in your browser:"
        : "Sign in the way the engine’s settings set it up, then come back.";
    case "notWorking":
      return "Open it once from Terminal to see what it needs, then come back.";
    case "off":
      return "Turn it back on in the engine’s settings, then come back.";
    case "notInstalled":
      return "Install it, sign in once, then come back.";
  }
}

/** Why the bot can't think yet, in one line. */
export function providerSummary(providers: readonly ProviderStatus[], botName: string): string {
  return providerCards(providers).some((card) => card.state === "needsSignIn")
    ? `${botName} can’t think until you sign in to Claude or Codex.`
    : `${botName} needs Claude or Codex on this Mac to think.`;
}

/** What to say when setup didn't finish. Trying again is always safe. */
export function setupMessage(error: unknown): string {
  return BottoServiceError.is(error, "invalid") ? "Enter a name." : "That didn’t save. Check the connection, then try again.";
}

export type FirstRunStep =
  /** Name the bot and choose its face. */
  | "meet"
  /** Get a provider working. */
  | "providers";

export interface FirstRunInput {
  readonly bot: Bot | undefined;
  readonly spaces: readonly Space[];
  /** Setup is saving, or checking providers right after. */
  readonly saving: boolean;
  /** Setup saved in this window, though the bot's news may not have arrived yet. */
  readonly saved: boolean;
  /** The last provider check, or undefined before one has answered. */
  readonly providers: readonly ProviderStatus[] | undefined;
  /** The person chose to look around before a provider works. */
  readonly notNow: boolean;
}

/**
 * Which first-run step the window shows, or undefined for the app itself.
 * The provider guide follows setup in the window that saved it; a bot set up
 * before, on this Mac or another device, goes straight Home.
 */
export function firstRunStep(input: FirstRunInput): FirstRunStep | undefined {
  const { bot, spaces } = input;
  if (!bot) return undefined;
  if (input.saving || (!input.saved && needsBotSetup(bot, spaces))) return "meet";
  if (!input.saved || input.notNow) return undefined;
  return input.providers && providersNeedingSetup(input.providers).length > 0 ? "providers" : undefined;
}

/**
 * Whether the window offers provider help on Home and in a Space (BottoMac's
 * `MacProviderBanner`, W34): the bot is set up, the connection's check has
 * answered, and nothing can answer yet. It goes the moment one provider works.
 * First run, while it shows, has its own guide.
 */
export function showsProviderHelp(input: {
  readonly bot: Bot | undefined;
  readonly spaces: readonly Space[];
  readonly connected: boolean;
  readonly providers: readonly ProviderStatus[] | undefined;
}): boolean {
  const { bot, spaces, connected, providers } = input;
  if (!bot || !connected || !providers || needsBotSetup(bot, spaces)) return false;
  return providersNeedingSetup(providers).length > 0;
}
