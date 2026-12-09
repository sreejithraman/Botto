import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  botWorkspaces, bringBotSessions, claudeProjectFolder, copyBotSessions, copyMarker, jsonLinesValue, personalHomes, providerHomeEnv,
  providerHomes,
} from "./providerHomes.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "botto-provider-homes-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** Every file under `folder`, relative, with its text, so a test can see the whole tree at once. */
function tree(folder: string): Record<string, string> {
  const out: Record<string, string> = {};
  const visit = (path: string, prefix: string) => {
    if (!existsSync(path)) return;
    for (const name of readdirSync(path)) {
      const full = join(path, name);
      if (statSync(full).isDirectory()) visit(full, `${prefix}${name}/`);
      else out[`${prefix}${name}`] = readFileSync(full, "utf8");
    }
  };
  visit(folder, "");
  return out;
}

/** Lines that compress poorly, so a compressed file stays large. */
function randomLines(bytes: number): string {
  let text = "";
  while (text.length < bytes) text += `${JSON.stringify({ n: Math.random().toString(36).repeat(8) })}\n`;
  return text;
}

const rollout = (cwd: string, id: string) =>
  `${JSON.stringify({ type: "session_meta", payload: { id, cwd } })}\n{"type":"response_item"}\n`;

describe("Botto's provider homes", () => {
  it("live in the engine data folder, so a side-by-side engine has its own", () => {
    expect(providerHomes("/Users/a/.botto/t3-server")).toEqual({
      claude: "/Users/a/.botto/t3-server/providers/claude",
      codex: "/Users/a/.botto/t3-server/providers/codex",
    });
    expect(providerHomeEnv(providerHomes("/data"))).toEqual({
      CLAUDE_CONFIG_DIR: "/data/providers/claude",
      CODEX_HOME: "/data/providers/codex",
    });
  });

  it("copy from the homes the engine used before: the inherited variables, else ~/.claude and ~/.codex", () => {
    expect(personalHomes({}, "/Users/a")).toEqual({ claude: "/Users/a/.claude", codex: "/Users/a/.codex" });
    expect(personalHomes({ CLAUDE_CONFIG_DIR: "/c", CODEX_HOME: "/x" }, "/Users/a")).toEqual({ claude: "/c", codex: "/x" });
    // A relative or blank value isn't one the engine could have used reliably.
    expect(personalHomes({ CLAUDE_CONFIG_DIR: "rel", CODEX_HOME: " " }, "/Users/a")).toEqual({ claude: "/Users/a/.claude", codex: "/Users/a/.codex" });
  });

  it("name Claude's project folder the way Claude Code does", () => {
    expect(claudeProjectFolder("/Users/sree/.botto/bots/main")).toBe("-Users-sree--botto-bots-main");
  });

  it("find each bot in the bots folder, and an extra root", async () => {
    mkdirSync(join(root, "bots", "main"), { recursive: true });
    mkdirSync(join(root, "bots", "pip"));
    write(join(root, "bots", "notes.txt"), "not a bot");
    expect(await botWorkspaces(join(root, "bots"), ["/elsewhere", "relative"])).toEqual([
      "/elsewhere", join(root, "bots", "main"), join(root, "bots", "pip"),
    ]);
    expect(await botWorkspaces(join(root, "missing"))).toEqual([]);
  });
});

describe("copying a bot's earlier sessions into Botto's homes", () => {
  let sources: { claude: string; codex: string };
  let homes: { claude: string; codex: string };
  let main: string;
  let folder: string;

  /** A Claude transcript as Claude writes one: header lines without `cwd`, then turns with it. */
  const transcript = (cwd: string, text: string) =>
    `{"type":"custom-title"}\n{"type":"queue-operation"}\n${JSON.stringify({ type: "user", cwd, text })}\n`;

  beforeEach(() => {
    sources = { claude: join(root, "personal", ".claude"), codex: join(root, "personal", ".codex") };
    homes = providerHomes(join(root, "engine"));
    main = join(root, "bots", "main");
    folder = claudeProjectFolder(main);
    const project = join(sources.claude, "projects", folder);
    write(join(project, "s1.jsonl"), transcript(main, "hello"));
    write(join(project, "s1", "subagents", "a.jsonl"), "{\"agent\":1}\n");
    write(join(project, "memory", "MEMORY.md"), "remember\n");
    write(join(sources.claude, "tasks", "s1", "1.json"), "{\"task\":1}\n");
    // Not a bot's: someone's own project, sign-in, settings and history stay where they are.
    write(join(sources.claude, "projects", "-Users-a-code", "own.jsonl"), transcript("/Users/a/code", "mine"));
    write(join(sources.claude, "tasks", "own", "1.json"), "{}\n");
    write(join(sources.claude, ".credentials.json"), "SECRET");
    write(join(sources.claude, "settings.json"), "{}");
    write(join(sources.claude, "CLAUDE.md"), "personal instructions");
    write(join(sources.codex, "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-aaa.jsonl"), rollout(main, "aaa"));
    write(join(sources.codex, "sessions", "2026", "12", "02", "rollout-2026-12-02T10-00-00-bbb.jsonl"), rollout(join(main, "sub"), "bbb"));
    write(join(sources.codex, "sessions", "2026", "12", "03", "rollout-2026-12-03T10-00-00-ccc.jsonl"), rollout("/Users/a/code", "ccc"));
    // A sibling whose name only starts like the bot's.
    write(join(sources.codex, "sessions", "2026", "12", "04", "rollout-2026-12-04T10-00-00-ddd.jsonl"), rollout(`${main}-other`, "ddd"));
    write(join(sources.codex, "sessions", "2026", "12", "05", "rollout-2026-12-05T10-00-00-eee.jsonl"), "not json\n");
    // Codex compresses older rollouts and moves archived ones; an archived Space must still resume.
    const compressed = join(sources.codex, "sessions", "2026", "11", "30", "rollout-2026-11-30T10-00-00-fff.jsonl.zst");
    mkdirSync(dirname(compressed), { recursive: true });
    writeFileSync(compressed, zstdCompressSync(Buffer.from(rollout(main, "fff"))));
    write(join(sources.codex, "archived_sessions", "rollout-2026-11-29T10-00-00-ggg.jsonl"), rollout(main, "ggg"));
    write(join(sources.codex, "archived_sessions", "rollout-2026-11-28T10-00-00-hhh.jsonl"), rollout("/Users/a/code", "hhh"));
    write(join(sources.codex, "auth.json"), "SECRET");
    write(join(sources.codex, "config.toml"), "model = \"x\"");
  });

  const withoutMarker = (folder: string) => {
    const files = tree(folder);
    delete files[copyMarker];
    return files;
  };

  it("copies only the bot's sessions, never sign-in or personal settings, and leaves the originals as they were", async () => {
    const before = { claude: tree(sources.claude), codex: tree(sources.codex) };
    const result = await copyBotSessions({ homes, sources, workspaces: [main] });

    expect(result).toEqual({ copied: { claude: 4, codex: 4 }, complete: true, problems: [] });
    expect(withoutMarker(homes.claude)).toEqual({
      [`projects/${folder}/s1.jsonl`]: transcript(main, "hello"),
      [`projects/${folder}/s1/subagents/a.jsonl`]: "{\"agent\":1}\n",
      [`projects/${folder}/memory/MEMORY.md`]: "remember\n",
      "tasks/s1/1.json": "{\"task\":1}\n",
    });
    expect(Object.keys(withoutMarker(homes.codex)).sort()).toEqual([
      "archived_sessions/rollout-2026-11-29T10-00-00-ggg.jsonl",
      "sessions/2026/11/30/rollout-2026-11-30T10-00-00-fff.jsonl.zst",
      "sessions/2026/12/01/rollout-2026-12-01T10-00-00-aaa.jsonl",
      "sessions/2026/12/02/rollout-2026-12-02T10-00-00-bbb.jsonl",
    ]);
    expect({ claude: tree(sources.claude), codex: tree(sources.codex) }).toEqual(before);
  });

  it("makes every copy readable only by this user, with no temporary files left", async () => {
    await copyBotSessions({ homes, sources, workspaces: [main] });
    const copy = join(homes.claude, "projects", folder, "s1.jsonl");
    expect(statSync(copy).mode & 0o777).toBe(0o600);
    expect(Object.keys(tree(homes.claude)).filter((name) => name.includes("botto-copy"))).toEqual([]);
  });

  it("leaves a folder's memory behind when someone else's transcripts share the folder", async () => {
    // `/x/bots/main` and `/x/bots-main` are one Claude folder name.
    write(join(sources.claude, "projects", folder, "other.jsonl"), transcript(`${root}/bots-main`, "not the bot"));
    await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(Object.keys(withoutMarker(homes.claude)).sort()).toEqual([`projects/${folder}/s1.jsonl`, `projects/${folder}/s1/subagents/a.jsonl`, "tasks/s1/1.json"]);
  });

  it("leaves a folder's memory behind while a transcript in it can't be read, and after it turns out not to be the bot's", async () => {
    const other = join(sources.claude, "projects", folder, "other.jsonl");
    write(other, transcript(`${root}/bots-main`, "not the bot"));
    chmodSync(other, 0o000);
    try {
      const first = await copyBotSessions({ homes, sources, workspaces: [main] });
      expect(first.problems).toEqual([`claude: projects/${folder}/other.jsonl: unreadable`]);
      expect(existsSync(join(homes.claude, "projects", folder, "memory", "MEMORY.md"))).toBe(false);
    } finally {
      chmodSync(other, 0o644);
    }
    expect((await copyBotSessions({ homes, sources, workspaces: [main] })).complete).toBe(true);
    expect(existsSync(join(homes.claude, "projects", folder, "memory", "MEMORY.md"))).toBe(false);
  });

  it("finds the workspace however far into a transcript its first turn is", async () => {
    const late = `${'{"type":"queue-operation"}\n'.repeat(2_000)}${JSON.stringify({ type: "user", cwd: main })}\n`;
    write(join(sources.claude, "projects", folder, "late.jsonl"), late);
    await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(existsSync(join(homes.claude, "projects", folder, "late.jsonl"))).toBe(true);
  });

  it("reads a workspace whose name has a character split across read chunks", async () => {
    const accented = join(root, "bots", "café");
    const name = claudeProjectFolder(accented);
    // Pad so the two bytes of "é" in the cwd straddle the 64 KiB read boundary.
    const prefix = `${JSON.stringify({ type: "user", cwd: "" }).slice(0, 0)}{"type":"user","pad":"`;
    const before = `","cwd":"${join(root, "bots", "caf")}`;
    const pad = "x".repeat(64 * 1024 - prefix.length - before.length - 1);
    write(join(sources.claude, "projects", name, "s.jsonl"), `${prefix}${pad}${before}é"}\n`);
    await copyBotSessions({ homes, sources, workspaces: [accented] });
    expect(existsSync(join(homes.claude, "projects", name, "s.jsonl"))).toBe(true);
  });

  it("keeps trying while a session's task list can't be read", async () => {
    const tasks = join(sources.claude, "tasks", "s1");
    chmodSync(tasks, 0o000);
    try {
      const first = await copyBotSessions({ homes, sources, workspaces: [main] });
      expect(first.complete).toBe(false);
      expect(existsSync(join(homes.claude, copyMarker))).toBe(false);
    } finally {
      chmodSync(tasks, 0o755);
    }
    await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(existsSync(join(homes.claude, "tasks", "s1", "1.json"))).toBe(true);
  });

  it("closes every rollout it reads, a large compressed one included", async () => {
    // Larger than a stream's buffer, so reading stops with the file still part read.
    const big = `${JSON.stringify({ type: "session_meta", payload: { id: "big", cwd: main } })}\n${randomLines(4 * 1024 * 1024)}`;
    const path = join(sources.codex, "sessions", "2026", "11", "01", "rollout-2026-11-01T10-00-00-big.jsonl.zst");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, zstdCompressSync(Buffer.from(big)));
    const open = () => readdirSync("/dev/fd").length;
    const before = open();
    await copyBotSessions({ homes, sources, workspaces: [main] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(open()).toBe(before);
    expect(existsSync(join(homes.codex, "sessions", "2026", "11", "01", "rollout-2026-11-01T10-00-00-big.jsonl.zst"))).toBe(true);
  });

  it("finds a long workspace's folder, which Claude shortens and hashes", async () => {
    const long = join(root, "bots", "a".repeat(220));
    const name = `${claudeProjectFolder(long).slice(0, 200)}-1a2b3c`;
    write(join(sources.claude, "projects", name, "long.jsonl"), transcript(long, "hi"));
    await copyBotSessions({ homes, sources, workspaces: [long] });
    expect(existsSync(join(homes.claude, "projects", name, "long.jsonl"))).toBe(true);
  });

  it("runs once: a second start copies nothing, even a session added since", async () => {
    await copyBotSessions({ homes, sources, workspaces: [main] });
    write(join(sources.claude, "projects", folder, "s2.jsonl"), transcript(main, "later"));
    expect(await copyBotSessions({ homes, sources, workspaces: [main] })).toEqual({ copied: { claude: 0, codex: 0 }, complete: true, problems: [] });
    expect(existsSync(join(homes.claude, "projects", folder, "s2.jsonl"))).toBe(false);
  });

  it("never overwrites a session already in Botto's home", async () => {
    const kept = join(homes.claude, "projects", folder, "s1.jsonl");
    write(kept, "{\"newer turn\":true}\n");
    const result = await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(result.copied.claude).toBe(3);
    expect(readFileSync(kept, "utf8")).toBe("{\"newer turn\":true}\n");
  });

  it("doesn't follow links out of a bot's project folder", async () => {
    const project = join(sources.claude, "projects", folder);
    symlinkSync(join(sources.claude, ".credentials.json"), join(project, "linked.jsonl"));
    symlinkSync(join(sources.claude, ".credentials.json"), join(project, "s1", "linked.json"));
    await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(Object.keys(tree(homes.claude)).filter((name) => name.includes("linked"))).toEqual([]);
  });

  it("keeps trying, and copies the rest, while a session can't be read", async () => {
    const blocked = join(sources.codex, "archived_sessions", "rollout-2026-11-29T10-00-00-ggg.jsonl");
    chmodSync(blocked, 0o000);
    try {
      const first = await copyBotSessions({ homes, sources, workspaces: [main] });
      expect(first.complete).toBe(false);
      expect(first.problems).toEqual(["codex: archived_sessions/rollout-2026-11-29T10-00-00-ggg.jsonl: unreadable"]);
      expect(first.copied).toEqual({ claude: 4, codex: 3 });
      expect(existsSync(join(homes.claude, copyMarker))).toBe(true);
      expect(existsSync(join(homes.codex, copyMarker))).toBe(false);
    } finally {
      chmodSync(blocked, 0o644);
    }
    const second = await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(second).toEqual({ copied: { claude: 0, codex: 1 }, complete: true, problems: [] });
  });

  it("does nothing when Botto's home is the source, even through a link", async () => {
    mkdirSync(join(root, "engine", "providers"), { recursive: true });
    symlinkSync(sources.claude, homes.claude);
    const result = await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(result.copied.claude).toBe(0);
    expect(existsSync(join(sources.claude, copyMarker))).toBe(false);
  });

  it("brings a workspace it learns of later, though the first one is done", async () => {
    await copyBotSessions({ homes, sources, workspaces: [main] });
    const later = join(root, "elsewhere", "bot");
    write(join(sources.claude, "projects", claudeProjectFolder(later), "s9.jsonl"), transcript(later, "hi"));
    const result = await copyBotSessions({ homes, sources, workspaces: [main, later] });
    expect(result).toEqual({ copied: { claude: 1, codex: 0 }, complete: true, problems: [] });
    expect(existsSync(join(homes.claude, "projects", claudeProjectFolder(later), "s9.jsonl"))).toBe(true);
    expect(JSON.parse(readFileSync(join(homes.claude, copyMarker), "utf8")).workspaces).toEqual([main, later]);
  });

  it("never takes a transcript named . or .. for a session, so nothing outside its folder comes along", async () => {
    write(join(sources.claude, "projects", folder, "..jsonl"), transcript(main, "dot"));
    write(join(sources.claude, "projects", folder, "...jsonl"), transcript(main, "dot dot"));
    await copyBotSessions({ homes, sources, workspaces: [main] });
    const copied = Object.keys(withoutMarker(homes.claude)).sort();
    expect(copied).toEqual([`projects/${folder}/s1.jsonl`, `projects/${folder}/s1/subagents/a.jsonl`, "tasks/s1/1.json"]);
  });

  it("says in the server log what it copied, without file names", async () => {
    const home = join(root, "home");
    const bot = join(home, ".botto", "bots", "main");
    mkdirSync(bot, { recursive: true });
    write(join(home, ".claude", "projects", claudeProjectFolder(bot), "s.jsonl"), transcript(bot, "hi"));
    const prepare = bringBotSessions({}, home);
    expect(await prepare(homes)).toEqual(["Copied 1 Claude and 0 Codex session files into Botto’s provider homes."]);
    expect(await prepare(homes)).toEqual([]);
  });

  it("brings only the given workspace's sessions into a side-by-side engine's homes", async () => {
    const home = join(root, "home");
    for (const name of ["main", "pip"]) {
      const bot = join(home, ".botto", "bots", name);
      mkdirSync(bot, { recursive: true });
      write(join(home, ".claude", "projects", claudeProjectFolder(bot), `${name}.jsonl`), transcript(bot, "hi"));
    }
    const pip = join(home, ".botto", "bots", "pip");
    expect(await bringBotSessions({ BOTTO_DESKTOP_ENGINE_DATA: join(root, "engine") }, home)(homes)).toEqual([]);
    rmSync(homes.claude, { recursive: true, force: true });
    rmSync(homes.codex, { recursive: true, force: true });
    await bringBotSessions({ BOTTO_DESKTOP_ENGINE_DATA: join(root, "engine"), BOTTO_DESKTOP_WORKSPACE_ROOT: pip }, home)(homes);
    expect(Object.keys(tree(join(homes.claude, "projects")))).toEqual([`${claudeProjectFolder(pip)}/pip.jsonl`]);
  });

  it("brings the workspace the saved pairing opens, wherever it is", async () => {
    const home = join(root, "home");
    const saved = join(home, "Work", "bot");
    write(join(home, ".claude", "projects", claudeProjectFolder(saved), "w.jsonl"), transcript(saved, "hi"));
    await bringBotSessions({}, home, async () => "~/Work/bot")(homes);
    expect(Object.keys(tree(join(homes.claude, "projects")))).toEqual([`${claudeProjectFolder(saved)}/w.jsonl`]);
  });

  it("finds a workspace reached through a link, which providers record by its real path", async () => {
    const home = join(root, "home");
    const real = join(home, "Volumes", "Work", "bot");
    mkdirSync(real, { recursive: true });
    symlinkSync(real, join(home, "bot-link"));
    const recorded = realpathSync(real);
    write(join(home, ".claude", "projects", claudeProjectFolder(recorded), "r.jsonl"), transcript(recorded, "hi"));
    write(join(home, ".codex", "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-rrr.jsonl"), rollout(recorded, "rrr"));
    await bringBotSessions({}, home, async () => "~/bot-link")(homes);
    expect(existsSync(join(homes.claude, "projects", claudeProjectFolder(recorded), "r.jsonl"))).toBe(true);
    expect(existsSync(join(homes.codex, "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-rrr.jsonl"))).toBe(true);
  });

  it("still copies the bots when the saved pairing can't be read", async () => {
    const home = join(root, "home");
    const bot = join(home, ".botto", "bots", "main");
    mkdirSync(bot, { recursive: true });
    write(join(home, ".claude", "projects", claudeProjectFolder(bot), "s.jsonl"), transcript(bot, "hi"));
    const lines = await bringBotSessions({}, home, () => Promise.reject(new Error("locked")))(homes);
    expect(lines).toEqual([
      "Couldn’t read which workspace Botto is paired to; Botto copies its sessions next start.",
      "Copied 1 Claude and 0 Codex session files into Botto’s provider homes.",
    ]);
  });

  it("brings a bot kept elsewhere behind a link in the bots folder", async () => {
    const home = join(root, "home");
    const away = join(root, "away", "old");
    mkdirSync(away, { recursive: true });
    mkdirSync(join(home, ".botto", "bots"), { recursive: true });
    symlinkSync(away, join(home, ".botto", "bots", "old"));
    const recorded = realpathSync(away);
    write(join(home, ".claude", "projects", claudeProjectFolder(recorded), "o.jsonl"), transcript(recorded, "hi"));
    await bringBotSessions({}, home, async () => undefined)(homes);
    expect(existsSync(join(homes.claude, "projects", claudeProjectFolder(recorded), "o.jsonl"))).toBe(true);
  });

  it("tries again while a session folder behind a link is unavailable, and copies once it's back", async () => {
    const volume = join(root, "volume");
    const personal = { claude: join(root, "linked", ".claude"), codex: join(root, "linked", ".codex") };
    mkdirSync(personal.claude, { recursive: true });
    mkdirSync(personal.codex, { recursive: true });
    symlinkSync(join(volume, "projects"), join(personal.claude, "projects"));
    symlinkSync(join(volume, "sessions"), join(personal.codex, "sessions"));
    const first = await copyBotSessions({ homes, sources: personal, workspaces: [main] });
    expect(first.complete).toBe(false);
    expect(first.problems).toEqual(["claude: projects: unavailable", "sessions: unavailable"]);
    write(join(volume, "projects", folder, "v.jsonl"), transcript(main, "back"));
    write(join(volume, "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-vvv.jsonl"), rollout(main, "vvv"));
    expect(await copyBotSessions({ homes, sources: personal, workspaces: [main] })).toEqual({ copied: { claude: 1, codex: 1 }, complete: true, problems: [] });
  });

  it("tries again while a link above the source home leads nowhere", async () => {
    const disk = join(root, "disk");
    symlinkSync(disk, join(root, "provider-disk"));
    const personal = { claude: join(root, "provider-disk", ".claude"), codex: join(root, "provider-disk", ".codex") };
    const first = await copyBotSessions({ homes, sources: personal, workspaces: [main] });
    expect(first.problems).toEqual(["claude: projects: unavailable", "sessions: unavailable", "archived_sessions: unavailable"]);
    write(join(disk, ".codex", "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-ddd.jsonl"), rollout(main, "ddd"));
    expect(await copyBotSessions({ homes, sources: personal, workspaces: [main] })).toEqual({ copied: { claude: 0, codex: 1 }, complete: true, problems: [] });
  });

  it("copies afresh when the source home's link points somewhere new", async () => {
    const link = join(root, "linked-codex");
    symlinkSync(sources.codex, link);
    await copyBotSessions({ homes, sources: { ...sources, codex: link }, workspaces: [main] });
    const elsewhere = join(root, "elsewhere-codex");
    write(join(elsewhere, "sessions", "2026", "12", "09", "rollout-2026-12-09T10-00-00-nnn.jsonl"), rollout(main, "nnn"));
    rmSync(link);
    symlinkSync(elsewhere, link);
    expect((await copyBotSessions({ homes, sources: { ...sources, codex: link }, workspaces: [main] })).copied).toEqual({ claude: 0, codex: 1 });
  });

  it("copies afresh when a session folder's link points somewhere new", async () => {
    const personal = { claude: join(root, "own", ".claude"), codex: join(root, "own", ".codex") };
    mkdirSync(personal.codex, { recursive: true });
    const empty = join(root, "empty-sessions");
    mkdirSync(empty);
    symlinkSync(empty, join(personal.codex, "sessions"));
    expect((await copyBotSessions({ homes, sources: personal, workspaces: [main] })).complete).toBe(true);
    const restored = join(root, "restored-sessions");
    write(join(restored, "2026", "12", "01", "rollout-2026-12-01T10-00-00-rst.jsonl"), rollout(main, "rst"));
    rmSync(join(personal.codex, "sessions"));
    symlinkSync(restored, join(personal.codex, "sessions"));
    expect((await copyBotSessions({ homes, sources: personal, workspaces: [main] })).copied).toEqual({ claude: 0, codex: 1 });
  });

  it("says in the log when the copy didn't finish, without file names", async () => {
    const home = join(root, "home");
    const bot = join(home, ".botto", "bots", "main");
    mkdirSync(bot, { recursive: true });
    symlinkSync(join(root, "nowhere"), join(home, ".codex"));
    expect(await bringBotSessions({}, home)(homes)).toEqual([
      "Botto couldn’t bring every earlier session into its provider homes (2 problems, such as a session folder that can’t be reached); it tries again next start.",
    ]);
  });

  it("copies again from a different source home, though the first is done", async () => {
    await copyBotSessions({ homes, sources, workspaces: [main] });
    const other = { claude: join(root, "other", ".claude"), codex: join(root, "other", ".codex") };
    write(join(other.codex, "sessions", "2026", "12", "09", "rollout-2026-12-09T10-00-00-ooo.jsonl"), rollout(main, "ooo"));
    expect((await copyBotSessions({ homes, sources: other, workspaces: [main] })).copied).toEqual({ claude: 0, codex: 1 });
  });
});

describe("reading the first value in a JSON Lines file", () => {
  const cwd = (line: Record<string, unknown>) => typeof line["cwd"] === "string" ? line["cwd"] : undefined;
  const line = JSON.stringify({ cwd: "/bots/main", pad: "x".repeat(100) });
  const file = (name: string, text: string | Buffer) => {
    const path = join(root, name);
    writeFileSync(path, text);
    return path;
  };

  it("reads a line exactly at the cap, and refuses one byte more without parsing it", async () => {
    for (const ending of ["\n", ""]) {
      const path = file("cap.jsonl", `${line}${ending}`);
      expect(await jsonLinesValue(path, "plain", cwd, { lineLimit: line.length })).toEqual({ kind: "found", value: "/bots/main" });
      expect(await jsonLinesValue(path, "plain", cwd, { lineLimit: line.length - 1 })).toEqual({ kind: "tooLong" });
    }
  });

  it("reads Windows line endings, counting the carriage return toward the cap", async () => {
    const path = file("crlf.jsonl", `{"type":"x"}\r\n${line}\r\n`);
    expect(await jsonLinesValue(path, "plain", cwd, { scan: true })).toEqual({ kind: "found", value: "/bots/main" });
    expect(await jsonLinesValue(path, "plain", cwd, { scan: true, lineLimit: line.length })).toEqual({ kind: "tooLong" });
  });

  it("closes the file when a line is too long or the compressed data is broken", async () => {
    const big = file("big.jsonl.zst", zstdCompressSync(Buffer.from(`${"x".repeat(4 * 1024 * 1024)}\n`)));
    const broken = file("broken.jsonl.zst", Buffer.alloc(4096, 7));
    const open = () => readdirSync("/dev/fd").length;
    const before = open();
    expect(await jsonLinesValue(big, "zstd", cwd, { lineLimit: 1024 })).toEqual({ kind: "tooLong" });
    expect(await jsonLinesValue(broken, "zstd", cwd, { scan: true })).toEqual({ kind: "unreadable" });
    expect(await jsonLinesValue(join(root, "missing.jsonl"), "plain", cwd)).toEqual({ kind: "unreadable" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(open()).toBeLessThanOrEqual(before);
  });
});
