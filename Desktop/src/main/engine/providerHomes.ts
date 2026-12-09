import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, open, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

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

/** Where the engine kept sessions before Botto had its own homes: the inherited variables, else `~/.claude` and `~/.codex`. */
export function personalHomes(env: NodeJS.ProcessEnv, home: string): ProviderHomes {
  const inherited = (name: string) => {
    const value = env[name]?.trim();
    return value && isAbsolute(value) ? value : undefined;
  };
  return { claude: inherited("CLAUDE_CONFIG_DIR") ?? join(home, ".claude"), codex: inherited("CODEX_HOME") ?? join(home, ".codex") };
}

/** The bot workspaces whose sessions move with Botto: each folder in the bots folder, and any extra root. */
export async function botWorkspaces(botsFolder: string, extra: readonly string[] = []): Promise<string[]> {
  let names: string[] = [];
  try {
    const entries = await readdir(botsFolder, { withFileTypes: true });
    names = entries.filter((entry) => entry.isDirectory()).map((entry) => join(botsFolder, entry.name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return [...new Set([...names, ...extra.filter((path) => isAbsolute(path))])].sort();
}

/** Claude Code's folder name for a working directory under `projects/`. Longer names are hashed by Claude and skipped here. */
export function claudeProjectFolder(workspace: string): string | undefined {
  const name = workspace.replace(/[^a-zA-Z0-9]/g, "-");
  return name.length <= 200 ? name : undefined;
}

export interface SessionCopy {
  /** Files copied into Botto's homes this time. */
  readonly copied: { readonly claude: number; readonly codex: number };
  /** Set once every session is in Botto's homes; later starts skip the copy. */
  readonly complete: boolean;
  /** Why a file didn't copy, without its contents. */
  readonly problems: readonly string[];
}

/** Written into a home once its copy has finished, so it runs once. */
export const copyMarker = ".botto-session-copy.json";

/**
 * Copies a bot's existing Claude and Codex sessions from the person's own
 * homes into Botto's, so threads started before Botto had its own homes
 * resume there. Only reads the person's homes. Never overwrites a file in
 * Botto's homes, checks each copy against its source, and removes a copy that
 * doesn't match. Sign-in files are never copied: only Claude's `projects/`
 * folders for the bot workspaces and Codex rollouts whose `cwd` is in one.
 * Each home is copied once; a home that had a problem tries again next start.
 */
export async function copyBotSessions(input: {
  readonly homes: ProviderHomes;
  readonly sources: ProviderHomes;
  readonly workspaces: readonly string[];
}): Promise<SessionCopy> {
  const problems: string[] = [];
  const copied = { claude: 0, codex: 0 };
  let complete = true;
  for (const provider of ["claude", "codex"] as const) {
    const home = input.homes[provider];
    const source = input.sources[provider];
    if (await exists(join(home, copyMarker))) continue;
    if (samePath(home, source)) continue;
    const before = problems.length;
    const files = provider === "claude"
      ? await claudeSessionFiles(source, input.workspaces, problems)
      : await codexSessionFiles(source, input.workspaces, problems);
    for (const file of files) {
      const outcome = await copyChecked(join(source, file), join(home, file));
      if (outcome === "copied") copied[provider] += 1;
      else if (outcome !== "present") problems.push(`${provider}: ${file}: ${outcome}`);
    }
    if (problems.length === before) {
      await mkdir(home, { recursive: true, mode: 0o700 });
      await writeFile(join(home, copyMarker), `${JSON.stringify({ version: 1, from: source, at: new Date().toISOString() })}\n`);
    } else {
      complete = false;
    }
  }
  return { copied, complete, problems };
}

/** Paths relative to the Claude home: every regular file in a bot workspace's `projects/` folder. */
async function claudeSessionFiles(source: string, workspaces: readonly string[], problems: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const workspace of workspaces) {
    const folder = claudeProjectFolder(workspace);
    if (folder === undefined) {
      problems.push(`claude: ${workspace}: path too long to find its sessions`);
      continue;
    }
    await walk(join(source, "projects", folder), (path) => files.push(relative(source, path)), problems);
  }
  return files;
}

/** Paths relative to the Codex home: rollouts under `sessions/` that a bot workspace started. */
async function codexSessionFiles(source: string, workspaces: readonly string[], problems: string[]): Promise<string[]> {
  const candidates: string[] = [];
  await walk(join(source, "sessions"), (path) => {
    if (/^rollout-.*\.jsonl$/.test(path.slice(path.lastIndexOf(sep) + 1))) candidates.push(path);
  }, problems);
  const files: string[] = [];
  for (const path of candidates) {
    const cwd = await rolloutCwd(path);
    if (cwd !== undefined && workspaces.some((workspace) => cwd === workspace || cwd.startsWith(workspace + sep))) {
      files.push(relative(source, path));
    }
  }
  return files;
}

/** The working directory in a rollout's first line, `session_meta`. */
async function rolloutCwd(path: string): Promise<string | undefined> {
  let handle;
  try {
    handle = await open(path, "r");
    const buffer = Buffer.alloc(256 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, bytesRead).toString("utf8");
    const newline = text.indexOf("\n");
    const first: unknown = JSON.parse(newline === -1 ? text : text.slice(0, newline));
    if (!first || typeof first !== "object") return undefined;
    const { type, payload } = first as { type?: unknown; payload?: { cwd?: unknown } };
    return type === "session_meta" && typeof payload?.cwd === "string" ? payload.cwd : undefined;
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
}

/** Calls `found` for each regular file under `folder`. Links are not followed. A missing folder has none. */
async function walk(folder: string, found: (path: string) => void, problems: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") problems.push(`${folder}: ${(error as NodeJS.ErrnoException).code ?? "unreadable"}`);
    return;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await walk(path, found, problems);
    else if (entry.isFile()) found(path);
  }
}

/** Copies one file unless the target exists, then checks the copy matches. */
async function copyChecked(from: string, to: string): Promise<"copied" | "present" | string> {
  if (await exists(to)) return "present";
  try {
    await mkdir(dirname(to), { recursive: true, mode: 0o700 });
    await copyFile(from, to, constants.COPYFILE_EXCL);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "EEXIST" ? "present" : `didn't copy (${code ?? "error"})`;
  }
  // A session still being written can grow while it copies; the copy must match what was read.
  const [source, copy] = await Promise.all([digest(from), digest(to)]);
  if (source === copy) return "copied";
  await rm(to, { force: true });
  return "changed while copying";
}

function digest(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(path).on("data", (chunk) => hash.update(chunk)).on("error", reject).on("end", () => resolve(hash.digest("hex")));
  });
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

function samePath(left: string, right: string): boolean {
  return relative(left, right) === "";
}

/** Makes both homes, private to this user, before the engine starts. Codex refuses a `CODEX_HOME` that doesn't exist. */
export async function makeProviderHomes(homes: ProviderHomes): Promise<void> {
  await mkdir(homes.claude, { recursive: true, mode: 0o700 });
  await mkdir(homes.codex, { recursive: true, mode: 0o700 });
}

/**
 * The supervisor's `prepareProviderHomes` for this Mac: copies the bot
 * workspaces' sessions from the person's own homes, and says what happened
 * in a line for the server log. File names and contents stay out of it.
 * The real engine brings every bot in `~/.botto/bots`; a side-by-side engine
 * (`BOTTO_DESKTOP_ENGINE_DATA`) only the workspace it was given.
 */
export function bringBotSessions(env: NodeJS.ProcessEnv, home: string): (homes: ProviderHomes) => Promise<readonly string[]> {
  return async (homes) => {
    const extra = env["BOTTO_DESKTOP_WORKSPACE_ROOT"];
    const given = extra && isAbsolute(extra) ? [extra] : [];
    const workspaces = env["BOTTO_DESKTOP_ENGINE_DATA"] === undefined ? await botWorkspaces(join(home, ".botto", "bots"), given) : given;
    const result = await copyBotSessions({ homes, sources: personalHomes(env, home), workspaces });
    const lines: string[] = [];
    const { claude, codex } = result.copied;
    if (claude + codex > 0) lines.push(`Copied ${claude} Claude and ${codex} Codex session files into Botto’s provider homes.`);
    if (!result.complete) lines.push(`${result.problems.length} session files didn’t copy into Botto’s provider homes; Botto tries again next start.`);
    return lines;
  };
}
