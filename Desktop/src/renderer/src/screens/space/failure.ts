/**
 * What a failed turn says (W34, user story 10): why, in plain words, and the
 * next step. The engine's own words are diagnostics, kept behind Show details
 * and never the main text. Pure, so Vitest checks each reason.
 */
import type { RunFailure } from "../../../../contract/model.ts";

export interface FailureWords {
  readonly title: string;
  readonly next: string;
  /** The fix is the provider guide: nothing on this Mac can answer. */
  readonly fix?: "providerHelp";
}

export interface FailureInput {
  readonly failure: RunFailure;
  /** The provider the turn ran on, such as "Claude", when Botto can name it. */
  readonly providerName?: string | undefined;
  /** Its sign-in command, such as `claude auth login`, when Botto knows it. */
  readonly signInCommand?: string | undefined;
  /** Provider help shows: nothing on this Mac can answer yet. */
  readonly providerHelp: boolean;
  /** Of the providers Botto explains, one only needs a sign-in. */
  readonly signInNeeded: boolean;
  readonly now: Date;
  /** For tests: the locale and time zone reset times read in. */
  readonly locale?: string;
  readonly timeZone?: string;
}

const sendAgain = "then send your message again.";

/**
 * While nothing on this Mac can answer, that is why a turn failed, whatever the
 * provider said, so the guide is the fix. A dropped connection or a usage limit
 * is still that.
 */
export function pointsToProviderHelp(failure: RunFailure | undefined, providerHelp: boolean): boolean {
  return providerHelp && failure !== undefined && failure.reason !== "connection" && failure.reason !== "usageLimit";
}

export function failureWords(input: FailureInput): FailureWords {
  const { failure, providerHelp } = input;
  const provider = input.providerName ?? "the model";
  const Provider = capitalized(provider);
  if (pointsToProviderHelp(failure, providerHelp)) {
    return {
      title: input.signInNeeded ? "I can’t answer until you sign in to Claude or Codex." : "I need Claude or Codex on this Mac to answer.",
      next: `Set one up, ${sendAgain}`,
      fix: "providerHelp",
    };
  }
  switch (failure.reason) {
    case "usageLimit":
      return { title: `I’ve reached ${provider}’s usage limit for now.`, next: resetWords(input) };
    case "connection":
      return { title: `I couldn’t reach ${provider}.`, next: `Check this Mac’s internet connection, ${sendAgain}` };
    case "permission":
      return {
        title: `${Provider} needs you to sign in again.`,
        next: input.signInCommand
          ? `Run ${input.signInCommand} in Terminal, ${sendAgain}`
          : `Sign in to ${provider} again, ${sendAgain}`,
      };
    case "request":
      return {
        title: `${Provider} couldn’t take this message.`,
        next: "Try it shorter or with fewer files, or choose another model for this Space.",
      };
    case "provider":
      return {
        title: `${Provider} stopped before it could answer.`,
        next: `Send your message again. If it keeps happening, the details say what ${provider} reported.`,
      };
    case "unknown":
      return { title: "Something went wrong, so I stopped.", next: "Send your message again." };
  }
}

function resetWords(input: FailureInput): string {
  const other = "or choose another model for this Space.";
  const reset = input.failure.resetAt ? new Date(input.failure.resetAt) : undefined;
  if (!reset || Number.isNaN(reset.getTime())) return `Wait a while and send your message again, ${other}`;
  if (reset.getTime() <= input.now.getTime()) return "It should be back now. Send your message again.";
  const zone = input.timeZone ? { timeZone: input.timeZone } : {};
  const sameDay =
    reset.toLocaleDateString(input.locale, zone) === input.now.toLocaleDateString(input.locale, zone);
  const time = reset.toLocaleTimeString(input.locale, { hour: "numeric", minute: "2-digit", ...zone });
  const when = sameDay ? `at ${time}` : `${reset.toLocaleDateString(input.locale, { weekday: "long", ...zone })} at ${time}`;
  return `It resets ${when}. Send your message again then, ${other}`;
}

function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
