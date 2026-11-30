/**
 * First run's rules, ported from BottoCore's `T3FirstRun` and BottoMac's
 * `MacProviderCopy`: when a bot still needs setting up, which providers to
 * walk someone through, and what to say. Pure, so Vitest checks them.
 */
import type { Bot, ProviderState, ProviderStatus, Space } from "../../../../contract/model.ts";
import { BottoServiceError } from "../../../../contract/service.ts";

/** The name a new bot comes with (`T3BotBootstrap.defaultManifest`). */
export const defaultBotName = "Botto";

/**
 * A bot nobody has named, drawn or talked to yet. Everything it reads is
 * shared on the host, so every device agrees. A saved look or a v1 avatar
 * (which W21-D2 migrates to a look) is a bot someone set up.
 */
export function needsBotSetup(bot: Bot, spaces: readonly Space[]): boolean {
  const saved = bot as { readonly look?: unknown; readonly appearance?: unknown };
  return (
    bot.name === defaultBotName &&
    saved.look === undefined &&
    saved.appearance === undefined &&
    !spaces.some((space) => space.hasMessages)
  );
}

/** The two providers Botto explains how to set up. */
export interface ProviderGuide {
  readonly driver: string;
  readonly name: string;
  readonly installPage: string;
  /** What to type in Terminal to sign in. */
  readonly signInCommand: string;
}

export const providerGuides: readonly ProviderGuide[] = [
  {
    driver: "claudeAgent",
    name: "Claude",
    installPage: "https://claude.com/product/claude-code",
    signInCommand: "claude auth login",
  },
  {
    driver: "codex",
    name: "Codex",
    installPage: "https://developers.openai.com/codex/cli",
    signInCommand: "codex login",
  },
];

const guideFor = (driver: string) => providerGuides.find((guide) => guide.driver === driver);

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
    const states = providers.filter((provider) => provider.driver === guide.driver).map((provider) => provider.state);
    const state = closest.find((candidate) => states.includes(candidate));
    return state ? [{ guide, state }] : [];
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
export function providerStep(state: ProviderCard["state"]): string {
  switch (state) {
    case "needsSignIn":
      return "Open Terminal, paste this, and follow along in your browser:";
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
