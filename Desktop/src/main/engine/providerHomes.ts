import { createHash, randomBytes } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { chmod, copyFile, link, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { createZstdDecompress } from "node:zlib";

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
    // A bot kept elsewhere behind a link is still a bot.
    const isFolder = async (entry: (typeof entries)[number]) =>
      entry.isDirectory() || (entry.isSymbolicLink() && (await stat(join(botsFolder, entry.name)).then((found) => found.isDirectory(), () => false)));
    const folders = await Promise.all(entries.map(async (entry) => (await isFolder(entry)) ? [join(botsFolder, entry.name)] : []));
    names = folders.flat();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return [...new Set([...names, ...extra.filter((path) => isAbsolute(path))])].sort();
}
/** Claude Code's folder name for a working directory under `projects/`, before it shortens long ones. */
export function claudeProjectFolder(workspace: string): string {
  return workspace.replace(/[^a-zA-Z0-9]/g, "-");
}

export interface SessionCopy {
  /** Files copied into Botto's homes this time. */
  readonly copied: { readonly claude: number; readonly codex: number };
  /** Whether every session found is now in Botto's homes. Otherwise the copy runs again next start. */
  readonly complete: boolean;
  /** Why a file didn't copy, without its contents. */
  readonly problems: readonly string[];
}

/** Written into a home once its copy has finished cleanly, so it runs once. */
export const copyMarker = ".botto-session-copy.json";

/**
 * Copies a bot's existing Claude and Codex sessions from the person's own
 * homes into Botto's, so threads started before Botto had its own homes
 * resume there (ADR 0020). Only reads the person's homes.
 *
 * - Claude: each transcript in a bot workspace's `projects/` folder that ran
 *   in that workspace, with its own folder (subagents, tool results) and task
 *   list; the folder's memory only when every transcript in it is the bot's.
 * - Codex: each rollout, active or archived, plain or zstd, that ran in a bot
 *   workspace.
 *
 * Sign-in and settings files are never copied, and links are not followed. A
 * copy is checked against its source before it appears under its own name,
 * never replaces a file, and is readable only by this user. A home whose copy
 * had any problem, an unreadable file included, tries again next start; one
 * that finished cleanly gets a marker and isn't copied again.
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
    // Bound to where the source and its session folders really are, so a link repointed elsewhere, or a folder that appears, is copied from afresh.
    const roots = provider === "claude" ? ["projects", "tasks"] : ["sessions", "archived_sessions"];
    const from = await Promise.all([source, ...roots.map((root) => join(source, root))].map((path) => realpath(path).catch(() => `${path} (missing)`)));
    const done = await copiedWorkspaces(home, from);
    const workspaces = [...new Set(input.workspaces)].filter((workspace) => !done.includes(workspace));
    if (workspaces.length === 0) continue;
    if (await samePath(home, source)) continue;
    const before = problems.length;
    const files = provider === "claude"
      ? await claudeSessionFiles(source, workspaces, problems)
      : await codexSessionFiles(source, workspaces, problems);
    for (const file of files) {
      const outcome = await copyChecked(join(source, file), home, file);
      if (outcome === "copied") copied[provider] += 1;
      else if (outcome !== "present") problems.push(`${provider}: ${file}: ${outcome}`);
    }
    if (problems.length === before) {
      await mkdir(home, { recursive: true, mode: 0o700 });
      const marker = { version: 5, from, workspaces: [...done, ...workspaces], at: new Date().toISOString() };
      const temporary = join(home, `${copyMarker}.${process.pid}-${randomBytes(6).toString("hex")}`);
      await writeFile(temporary, `${JSON.stringify(marker)}\n`, { mode: 0o600, flag: "wx" });
      await rename(temporary, join(home, copyMarker));
    } else {
      complete = false;
    }
  }
  return { copied, complete, problems };
}

/**
 * The workspaces a home already holds every session of. The marker counts a
 * workspace only once all its files copied, so a workspace Botto learns of
 * later (or a failed copy) is still brought next start. An older or unreadable
 * marker, or one from another source home or session folder, counts none:
 * copying again never overwrites.
 */
async function copiedWorkspaces(home: string, from: readonly string[]): Promise<readonly string[]> {
  try {
    const marker = JSON.parse(await readFile(join(home, copyMarker), "utf8")) as { version?: unknown; from?: unknown; workspaces?: unknown };
    if (marker.version !== 5 || JSON.stringify(marker.from) !== JSON.stringify(from) || !Array.isArray(marker.workspaces)) return [];
    return marker.workspaces.filter((workspace): workspace is string => typeof workspace === "string");
  } catch {
    return [];
  }
}

/** A Claude session ID: one plain path segment, never `.` or `..`, so its companions stay inside their folders. */
const sessionID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Paths relative to the Claude home of a bot workspace's transcripts and what belongs to them. */
async function claudeSessionFiles(source: string, workspaces: readonly string[], problems: string[]): Promise<string[]> {
  const projects = join(source, "projects");
  let folders: string[];
  try {
    folders = (await readdir(projects, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch (error) {
    const reason = await unreadable(error, projects);
    if (reason) problems.push(`claude: projects: ${reason}`);
    return [];
  }
  const files = new Set<string>();
  for (const workspace of workspaces) {
    const name = claudeProjectFolder(workspace);
    // Claude shortens a name over 200 characters and adds a hash, so a long one is found by its start.
    const matching = name.length <= 200 ? folders.filter((folder) => folder === name) : folders.filter((folder) => folder.startsWith(`${name.slice(0, 200)}-`));
    for (const folder of matching) {
      const directory = join(projects, folder);
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        problems.push(`claude: projects/${folder}: ${code(error)}`);
        continue;
      }
      // The folder's memory is the bot's only if every transcript in it is, positively.
      let allBots = true;
      const sessions: string[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
        const cwd = await jsonLinesValue(join(directory, entry.name), "plain", (line) => typeof line["cwd"] === "string" ? line["cwd"] : undefined, { scan: true });
        const id = entry.name.slice(0, -".jsonl".length);
        if (cwd.kind === "found" && inWorkspace(cwd.value, [workspace]) && sessionID.test(id)) {
          sessions.push(id);
          continue;
        }
        allBots = false;
        if (cwd.kind === "unreadable" || cwd.kind === "tooLong") problems.push(`claude: projects/${folder}/${entry.name}: ${cwd.kind}`);
      }
      /** A file, or every file in a folder, links not followed. A path that can't be checked is a problem, so the copy tries again. */
      const add = async (path: string) => {
        const [top, inner] = path.split(sep);
        if ((top !== "projects" && top !== "tasks") || !inner || path.split(sep).includes("..")) return;
        const full = join(source, path);
        let stats;
        try {
          stats = await lstat(full);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") problems.push(`claude: ${path}: ${code(error)}`);
          return;
        }
        if (stats.isFile()) files.add(path);
        else if (stats.isDirectory()) await walk(full, (found) => files.add(relative(source, found)), problems);
      };
      for (const session of sessions) {
        await add(join("projects", folder, `${session}.jsonl`));
        await add(join("projects", folder, session));
        await add(join("tasks", session));
      }
      if (sessions.length > 0 && allBots) await add(join("projects", folder, "memory"));
    }
  }
  return [...files].sort();
}

/** Paths relative to the Codex home: rollouts, active or archived, that a bot workspace started. */
async function codexSessionFiles(source: string, workspaces: readonly string[], problems: string[]): Promise<string[]> {
  const candidates: string[] = [];
  for (const folder of ["sessions", "archived_sessions"]) {
    await walk(join(source, folder), (path) => {
      if (/^rollout-.*\.jsonl(\.zst)?$/.test(basename(path))) candidates.push(path);
    }, problems);
  }
  const files: string[] = [];
  for (const path of candidates) {
    const cwd = await jsonLinesValue(path, path.endsWith(".zst") ? "zstd" : "plain", (line) => {
      const payload = line["payload"] as { cwd?: unknown } | undefined;
      return line["type"] === "session_meta" && typeof payload?.cwd === "string" ? payload.cwd : undefined;
    });
    if (cwd.kind === "unreadable" || cwd.kind === "tooLong") problems.push(`codex: ${relative(source, path)}: ${cwd.kind}`);
    else if (cwd.kind === "found" && inWorkspace(cwd.value, workspaces)) {
      files.push(relative(source, path));
    }
  }
  return files;
}

export type LineValue =
  | { readonly kind: "found"; readonly value: string }
  /** The lines read hold no value: the first line, or with `scan` every line. */
  | { readonly kind: "none" }
  | { readonly kind: "unreadable" }
  /** A line is too long to read; whether it holds a value is unknown. */
  | { readonly kind: "tooLong" };

/**
 * The first value `pick` finds in a JSON Lines file: in its first line, or
 * with `scan` in the first line that has one. Reads bytes a line at a time,
 * decoding each whole line once, so a character split across chunks reads
 * right; a line past the cap is never parsed. Stops at the value, closing the
 * file (and its decompressor) on every exit.
 */
export async function jsonLinesValue(
  path: string,
  encoding: "plain" | "zstd",
  pick: (line: Record<string, unknown>) => string | undefined,
  { scan = false, lineLimit = 64 * 1024 * 1024 }: { readonly scan?: boolean; readonly lineLimit?: number } = {},
): Promise<LineValue> {
  const file = createReadStream(path);
  const decompressor = encoding === "zstd" ? createZstdDecompress() : undefined;
  const stream: Readable = decompressor ? file.pipe(decompressor) : file;
  file.on("error", (error) => decompressor?.destroy(error));
  try {
    let parts: Buffer[] = [];
    let length = 0;
    for await (const chunk of stream) {
      let rest = chunk as Buffer;
      let newline: number;
      while ((newline = rest.indexOf(0x0a)) !== -1) {
        if (length + newline > lineLimit) return { kind: "tooLong" };
        parts.push(rest.subarray(0, newline));
        const value = parsedValue(Buffer.concat(parts).toString("utf8"), pick);
        parts = [];
        length = 0;
        rest = rest.subarray(newline + 1);
        if (value !== undefined) return { kind: "found", value };
        if (!scan) return { kind: "none" };
      }
      length += rest.length;
      if (length > lineLimit) return { kind: "tooLong" };
      parts.push(rest);
    }
    const value = parsedValue(Buffer.concat(parts).toString("utf8"), pick);
    return value === undefined ? { kind: "none" } : { kind: "found", value };
  } catch {
    return { kind: "unreadable" };
  } finally {
    decompressor?.destroy();
    file.destroy();
  }
}

function parsedValue(text: string, pick: (line: Record<string, unknown>) => string | undefined): string | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? pick(value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Calls `found` for each regular file under `folder`. Links are not followed. A missing folder has none. */
async function walk(folder: string, found: (path: string) => void, problems: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    const reason = await unreadable(error, folder);
    if (reason) problems.push(`${basename(folder)}: ${reason}`);
    return;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await walk(path, found, problems);
    else if (entry.isFile()) found(path);
  }
}

/**
 * Why a folder that couldn't be listed is a problem, or none when it really
 * isn't there. A missing folder behind a link anywhere on its path (a home or
 * session folder moved to a volume that isn't mounted) is a problem, so the
 * copy tries again once it's back.
 */
async function unreadable(error: unknown, folder: string): Promise<string | undefined> {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") return code(error);
  for (let path = folder; ; path = dirname(path)) {
    const link = await lstat(path).then((found) => found.isSymbolicLink(), () => false);
    if (link && !(await stat(path).then(() => true, () => false))) return "unavailable";
    if (dirname(path) === path) return undefined;
  }
}

/**
 * Copies one file into `home` under `file`, unless it is there already: to a
 * private temporary name first, checked against the source, then linked into
 * place, which never replaces a file. An interrupted copy leaves at most the
 * temporary file, never a partial session under its real name.
 */
async function copyChecked(from: string, home: string, file: string): Promise<"copied" | "present" | string> {
  const to = join(home, file);
  if (await exists(to)) return "present";
  const directory = dirname(to);
  const temporary = join(directory, `.${basename(to)}.botto-copy-${process.pid}-${randomBytes(4).toString("hex")}`);
  try {
    const stats = await lstat(from);
    if (!stats.isFile()) return "not a file";
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await copyFile(from, temporary, constants.COPYFILE_EXCL);
    await chmod(temporary, 0o600);
    // A session still being written can grow while it copies; the copy must match what is there now.
    if ((await digest(from)) !== (await digest(temporary))) return "changed while copying";
    await link(temporary, to);
    return "copied";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EEXIST" ? "present" : `didn't copy (${code(error)})`;
  } finally {
    await rm(temporary, { force: true });
  }
}

function inWorkspace(cwd: string, workspaces: readonly string[]): boolean {
  return workspaces.some((workspace) => cwd === workspace || cwd.startsWith(workspace + sep));
}

function code(error: unknown): string {
  return (error as NodeJS.ErrnoException).code ?? "error";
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

/** Whether two folders are one, links followed, so Botto never copies a home onto itself. */
async function samePath(left: string, right: string): Promise<boolean> {
  const real = (path: string) => realpath(path).catch(() => resolve(path));
  return (await real(left)) === (await real(right));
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
 * (`BOTTO_DESKTOP_ENGINE_DATA`) only the workspace it was given. Either also
 * brings the workspace its saved pairing opens, wherever that is; a lookup
 * that fails or takes too long leaves that workspace for the next start.
 */
export function bringBotSessions(
  env: NodeJS.ProcessEnv,
  home: string,
  savedWorkspace: () => Promise<string | undefined> = async () => undefined,
): (homes: ProviderHomes) => Promise<readonly string[]> {
  return async (homes) => {
    let lookupFailed = false;
    const saved = await savedWorkspace().catch(() => {
      lookupFailed = true;
      return undefined;
    });
    const given = [env["BOTTO_DESKTOP_WORKSPACE_ROOT"], saved]
      .flatMap((workspace) => {
        const path = workspace && (workspace === "~" || workspace.startsWith("~/") ? join(home, workspace.slice(1)) : workspace);
        return path && isAbsolute(path) ? [resolve(path)] : [];
      });
    const named = env["BOTTO_DESKTOP_ENGINE_DATA"] === undefined ? await botWorkspaces(join(home, ".botto", "bots"), given) : given;
    // A provider records the folder it ran in with links resolved, so a workspace reached through a link is looked for by both names.
    const workspaces = [...new Set((await Promise.all(named.map(async (workspace) => [workspace, await realpath(workspace).catch(() => workspace)]))).flat())];
    const result = await copyBotSessions({ homes, sources: personalHomes(env, home), workspaces });
    const lines: string[] = [];
    if (lookupFailed) lines.push("Couldn’t read which workspace Botto is paired to; Botto copies its sessions next start.");
    const { claude, codex } = result.copied;
    if (claude + codex > 0) lines.push(`Copied ${claude} Claude and ${codex} Codex session files into Botto’s provider homes.`);
    if (!result.complete) {
      lines.push(`Botto couldn’t bring every earlier session into its provider homes (${result.problems.length} problems, such as a session folder that can’t be reached); it tries again next start.`);
    }
    return lines;
  };
}
