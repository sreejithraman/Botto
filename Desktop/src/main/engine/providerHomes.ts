import { mkdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * Botto's own Claude and Codex homes (ADR 0020). The engine runs every
 * provider with these as `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, so a bot's
 * sessions, sign-in and settings stay out of the person's own Claude and
 * Codex. They live in the engine data folder, so a side-by-side engine has
 * its own.
 */
export interface ProviderHomes {
  readonly claude: string;
  readonly codex: string;
}

export function providerHomes(baseDirectory: string): ProviderHomes {
  return { claude: join(baseDirectory, "providers", "claude"), codex: join(baseDirectory, "providers", "codex") };
}

/** What the engine's environment gets. A provider's own home setting in T3 still wins over it. */
export function providerHomeEnv(homes: ProviderHomes): { CLAUDE_CONFIG_DIR: string; CODEX_HOME: string } {
  return { CLAUDE_CONFIG_DIR: homes.claude, CODEX_HOME: homes.codex };
}

/** Each home by the T3 driver it serves, for the sign-in command a provider card shows. */
export function homesByDriver(homes: ProviderHomes): Readonly<Record<string, string>> {
  return { claudeAgent: homes.claude, codex: homes.codex };
}

/**
 * Makes both homes, private to this user, before the engine starts. Codex
 * refuses a `CODEX_HOME` that doesn't exist. Each is made on its own, and the
 * ones that couldn't be come back with why.
 */
export async function makeProviderHomes(homes: ProviderHomes): Promise<readonly { provider: "Claude" | "Codex"; code: string }[]> {
  const results = await Promise.allSettled([homes.claude, homes.codex].map((home) => mkdir(home, { recursive: true, mode: 0o700 })));
  return results.flatMap((result, index) => result.status === "rejected"
    ? [{ provider: index === 0 ? "Claude" as const : "Codex" as const, code: (result.reason as NodeJS.ErrnoException).code ?? "error" }]
    : []);
}
