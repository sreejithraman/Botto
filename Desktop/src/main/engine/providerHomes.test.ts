import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  botWorkspaces, bringBotSessions, claudeProjectFolder, copyBotSessions, copyMarker, personalHomes, providerHomeEnv, providerHomes,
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
    expect(claudeProjectFolder(`/${"a".repeat(250)}`)).toBeUndefined();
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

  beforeEach(() => {
    sources = { claude: join(root, "personal", ".claude"), codex: join(root, "personal", ".codex") };
    homes = providerHomes(join(root, "engine"));
    main = join(root, "bots", "main");
    const project = join(sources.claude, "projects", claudeProjectFolder(main)!);
    write(join(project, "s1.jsonl"), "{\"session\":1}\n");
    write(join(project, "s1", "subagents", "a.jsonl"), "{\"agent\":1}\n");
    write(join(project, "memory", "MEMORY.md"), "remember\n");
    // Not a bot's: someone's own project, sign-in, settings and history stay where they are.
    write(join(sources.claude, "projects", "-Users-a-code", "own.jsonl"), "{}\n");
    write(join(sources.claude, ".credentials.json"), "SECRET");
    write(join(sources.claude, "settings.json"), "{}");
    write(join(sources.claude, "CLAUDE.md"), "personal instructions");
    write(join(sources.codex, "sessions", "2026", "12", "01", "rollout-2026-12-01T10-00-00-aaa.jsonl"), rollout(main, "aaa"));
    write(join(sources.codex, "sessions", "2026", "12", "02", "rollout-2026-12-02T10-00-00-bbb.jsonl"), rollout(join(main, "sub"), "bbb"));
    write(join(sources.codex, "sessions", "2026", "12", "03", "rollout-2026-12-03T10-00-00-ccc.jsonl"), rollout("/Users/a/code", "ccc"));
    // A sibling whose name only starts like the bot's.
    write(join(sources.codex, "sessions", "2026", "12", "04", "rollout-2026-12-04T10-00-00-ddd.jsonl"), rollout(`${main}-other`, "ddd"));
    write(join(sources.codex, "sessions", "2026", "12", "05", "rollout-2026-12-05T10-00-00-eee.jsonl"), "not json\n");
    write(join(sources.codex, "auth.json"), "SECRET");
    write(join(sources.codex, "config.toml"), "model = \"x\"");
  });

  it("copies only the bot's sessions, never sign-in or personal settings, and leaves the originals as they were", async () => {
    const before = { claude: tree(sources.claude), codex: tree(sources.codex) };
    const result = await copyBotSessions({ homes, sources, workspaces: [main] });

    expect(result).toEqual({ copied: { claude: 3, codex: 2 }, complete: true, problems: [] });
    const folder = claudeProjectFolder(main)!;
    const claude = tree(homes.claude);
    delete claude[copyMarker];
    expect(claude).toEqual({
      [`projects/${folder}/s1.jsonl`]: "{\"session\":1}\n",
      [`projects/${folder}/s1/subagents/a.jsonl`]: "{\"agent\":1}\n",
      [`projects/${folder}/memory/MEMORY.md`]: "remember\n",
    });
    const codex = tree(homes.codex);
    delete codex[copyMarker];
    expect(Object.keys(codex).sort()).toEqual([
      "sessions/2026/12/01/rollout-2026-12-01T10-00-00-aaa.jsonl",
      "sessions/2026/12/02/rollout-2026-12-02T10-00-00-bbb.jsonl",
    ]);
    expect({ claude: tree(sources.claude), codex: tree(sources.codex) }).toEqual(before);
  });

  it("runs once: a second start copies nothing, even a session added since", async () => {
    await copyBotSessions({ homes, sources, workspaces: [main] });
    write(join(sources.claude, "projects", claudeProjectFolder(main)!, "s2.jsonl"), "{}\n");
    expect(await copyBotSessions({ homes, sources, workspaces: [main] })).toEqual({ copied: { claude: 0, codex: 0 }, complete: true, problems: [] });
    expect(existsSync(join(homes.claude, "projects", claudeProjectFolder(main)!, "s2.jsonl"))).toBe(false);
  });

  it("never overwrites a session already in Botto's home", async () => {
    const kept = join(homes.claude, "projects", claudeProjectFolder(main)!, "s1.jsonl");
    write(kept, "{\"session\":1}\n{\"newer turn\":true}\n");
    const result = await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(result.copied.claude).toBe(2);
    expect(readFileSync(kept, "utf8")).toBe("{\"session\":1}\n{\"newer turn\":true}\n");
  });

  it("doesn't follow links out of a bot's project folder", async () => {
    const project = join(sources.claude, "projects", claudeProjectFolder(main)!);
    symlinkSync(join(sources.claude, ".credentials.json"), join(project, "linked.jsonl"));
    await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(existsSync(join(homes.claude, "projects", claudeProjectFolder(main)!, "linked.jsonl"))).toBe(false);
  });

  it("tries again next start when a file couldn't be read, and still copies the rest", async () => {
    const blocked = join(sources.claude, "projects", claudeProjectFolder(main)!, "s1.jsonl");
    chmodSync(blocked, 0o000);
    try {
      const first = await copyBotSessions({ homes, sources, workspaces: [main] });
      expect(first.complete).toBe(false);
      expect(first.problems).toEqual([`claude: projects/${claudeProjectFolder(main)}/s1.jsonl: didn't copy (EACCES)`]);
      expect(first.copied).toEqual({ claude: 2, codex: 2 });
      expect(existsSync(join(homes.claude, copyMarker))).toBe(false);
      expect(existsSync(join(homes.codex, copyMarker))).toBe(true);
    } finally {
      chmodSync(blocked, 0o644);
    }
    const second = await copyBotSessions({ homes, sources, workspaces: [main] });
    expect(second).toEqual({ copied: { claude: 1, codex: 0 }, complete: true, problems: [] });
  });

  it("does nothing when Botto's home is the source", async () => {
    expect(await copyBotSessions({ homes: sources, sources, workspaces: [main] })).toEqual({ copied: { claude: 0, codex: 0 }, complete: true, problems: [] });
    expect(existsSync(join(sources.claude, copyMarker))).toBe(false);
  });

  it("says in the server log what it copied, without file names", async () => {
    const home = join(root, "home");
    const bots = join(home, ".botto", "bots", "main");
    mkdirSync(bots, { recursive: true });
    write(join(home, ".claude", "projects", claudeProjectFolder(bots)!, "s.jsonl"), "{}\n");
    const prepare = bringBotSessions({}, home);
    expect(await prepare(homes)).toEqual(["Copied 1 Claude and 0 Codex session files into Botto’s provider homes."]);
    expect(await prepare(homes)).toEqual([]);
  });

  it("brings only the given workspace's sessions into a side-by-side engine's homes", async () => {
    const home = join(root, "home");
    for (const name of ["main", "pip"]) {
      const bot = join(home, ".botto", "bots", name);
      mkdirSync(bot, { recursive: true });
      write(join(home, ".claude", "projects", claudeProjectFolder(bot)!, `${name}.jsonl`), "{}\n");
    }
    const pip = join(home, ".botto", "bots", "pip");
    expect(await bringBotSessions({ BOTTO_DESKTOP_ENGINE_DATA: join(root, "engine") }, home)(homes)).toEqual([]);
    rmSync(homes.claude, { recursive: true, force: true });
    rmSync(homes.codex, { recursive: true, force: true });
    await bringBotSessions({ BOTTO_DESKTOP_ENGINE_DATA: join(root, "engine"), BOTTO_DESKTOP_WORKSPACE_ROOT: pip }, home)(homes);
    expect(Object.keys(tree(join(homes.claude, "projects")))).toEqual([`${claudeProjectFolder(pip)}/pip.jsonl`]);
  });
});
