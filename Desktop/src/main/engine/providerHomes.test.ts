import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { homesByDriver, makeProviderHomes, providerHomeEnv, providerHomes } from "./providerHomes.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "botto-provider-homes-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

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
    expect(homesByDriver(providerHomes("/data"))).toEqual({ claudeAgent: "/data/providers/claude", codex: "/data/providers/codex" });
  });

  it("are made private to this user", async () => {
    const homes = providerHomes(join(root, "t3-server"));
    await makeProviderHomes(homes);
    expect(statSync(homes.claude).mode & 0o777).toBe(0o700);
    expect(statSync(homes.codex).mode & 0o777).toBe(0o700);
    await makeProviderHomes(homes);
  });
});
