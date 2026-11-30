import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { OutputFile, ServiceSnapshot } from "../contract/model.ts";
import { BottoServiceError } from "../contract/service.ts";
import { findLocalFile, type LocalFileService } from "./localFiles.ts";

let dir: string;
let root: string;
let outside: string;
let engineData: string;

const output = (relativePath: string): OutputFile => ({
  name: relativePath.slice(relativePath.lastIndexOf("/") + 1),
  relativePath,
  mimeType: "text/plain",
});

/** `dataFolder: null` is an engine that names no data folder. */
function service(outputs: readonly string[], workspaceRoot = root, dataFolder: string | null = engineData): LocalFileService {
  return {
    loadBrain: async () => ({ soulMarkdown: "", memoryMarkdown: "", skills: [], workspaceRoot }),
    listOutputs: async () => outputs.map(output),
    snapshot: async () =>
      ({ engine: { state: "running", executableOverride: "", routes: {}, ...(dataFolder === null ? {} : { dataFolder }) } }) as unknown as ServiceSnapshot,
  };
}

async function refusal(work: Promise<unknown>): Promise<string> {
  const error = await work.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!BottoServiceError.is(error)) throw new Error("expected a refusal");
  return `${error.code}: ${error.message}`;
}

beforeEach(() => {
  // macOS's temp folder is behind a link (/var -> /private/var); answers are real paths.
  dir = realpathSync(mkdtempSync(join(tmpdir(), "botto-local-files-")));
  root = join(dir, "workspace");
  outside = join(dir, "elsewhere");
  engineData = join(dir, "t3-server");
  mkdirSync(engineData);
  mkdirSync(join(root, "outputs", "trip"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(root, "outputs", "plan.md"), "# Plan");
  writeFileSync(join(root, "outputs", "trip", "day 1.md"), "Day 1");
  writeFileSync(join(root, "SOUL.md"), "soul");
  writeFileSync(join(outside, "secret.txt"), "secret");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("finding a local file", () => {
  test("gives the real path of a listed output, and of the bot's folder", async () => {
    const host = service(["outputs/plan.md", "outputs/trip/day 1.md"]);
    expect(await findLocalFile(host, { kind: "output", relativePath: "outputs/plan.md" })).toEqual({
      path: join(root, "outputs", "plan.md"),
      kind: "file",
    });
    expect(await findLocalFile(host, { kind: "output", relativePath: "outputs/trip/day 1.md" })).toEqual({
      path: join(root, "outputs", "trip", "day 1.md"),
      kind: "file",
    });
    expect(await findLocalFile(host, { kind: "botFolder" })).toEqual({ path: root, kind: "folder" });
  });

  test("follows a link to the bot's folder", async () => {
    const link = join(dir, "link-to-workspace");
    symlinkSync(root, link);
    expect(await findLocalFile(service(["outputs/plan.md"], link), { kind: "output", relativePath: "outputs/plan.md" })).toEqual({
      path: join(root, "outputs", "plan.md"),
      kind: "file",
    });
  });

  test("refuses a path from the renderer, in any shape", async () => {
    const host = service(["outputs/plan.md"]);
    for (const value of [
      join(root, "outputs", "plan.md"),
      { path: join(outside, "secret.txt") },
      { kind: "output", path: join(outside, "secret.txt") },
      { kind: "output", relativePath: join(outside, "secret.txt") },
      { kind: "output", relativePath: "outputs/../SOUL.md" },
      { kind: "output", relativePath: "outputs/./plan.md" },
      { kind: "output", relativePath: "outputs//plan.md" },
      { kind: "output", relativePath: "outputs" },
      { kind: "output", relativePath: "SOUL.md" },
      { kind: "output", relativePath: "outputs\\..\\SOUL.md" },
      { kind: "output", relativePath: "outputs/plan.md\0.txt" },
      { kind: "folder", relativePath: "outputs/plan.md" },
      null,
      undefined,
    ]) {
      expect(await refusal(findLocalFile(host, value))).toBe("invalid: That file isn’t in Botto’s folder.");
    }
  });

  test("refuses an output the service doesn't list now", async () => {
    // On disk, but not listed: the renderer can't name a file the service never handed it.
    expect(await refusal(findLocalFile(service([]), { kind: "output", relativePath: "outputs/plan.md" }))).toBe(
      "notFound: That file isn’t in Botto’s folder anymore.",
    );
  });

  test("refuses a listed output that's gone from disk", async () => {
    expect(await refusal(findLocalFile(service(["outputs/gone.md"]), { kind: "output", relativePath: "outputs/gone.md" }))).toBe(
      "notFound: That file isn’t in Botto’s folder anymore.",
    );
  });

  test("refuses a listed output whose link leads outside the bot's folder", async () => {
    symlinkSync(join(outside, "secret.txt"), join(root, "outputs", "secret.txt"));
    symlinkSync(outside, join(root, "outputs", "away"));
    writeFileSync(join(outside, "inside-away.txt"), "x");
    const host = service(["outputs/secret.txt", "outputs/away/inside-away.txt"]);
    expect(await refusal(findLocalFile(host, { kind: "output", relativePath: "outputs/secret.txt" }))).toBe(
      "invalid: That file isn’t in Botto’s folder.",
    );
    expect(await refusal(findLocalFile(host, { kind: "output", relativePath: "outputs/away/inside-away.txt" }))).toBe(
      "invalid: That file isn’t in Botto’s folder.",
    );
  });

  test("refuses a folder, such as an app bundle, as an output", async () => {
    mkdirSync(join(root, "outputs", "Tool.app", "Contents"), { recursive: true });
    expect(await refusal(findLocalFile(service(["outputs/Tool.app"]), { kind: "output", relativePath: "outputs/Tool.app" }))).toBe(
      "invalid: That isn’t a file in Botto’s folder.",
    );
  });

  test("gives the engine's data folder from the service, never from the renderer", async () => {
    expect(await findLocalFile(service([]), { kind: "engineData" })).toEqual({ path: engineData, kind: "folder" });
    // A path riding along is dropped; the service's folder is what's shown.
    expect(await findLocalFile(service([]), { kind: "engineData", path: outside })).toEqual({ path: engineData, kind: "folder" });
    const link = join(dir, "link-to-data");
    symlinkSync(engineData, link);
    expect(await findLocalFile(service([], root, link), { kind: "engineData" })).toEqual({ path: engineData, kind: "folder" });
    // Whatever the bot's folder is doing.
    expect(await findLocalFile(service([], join(dir, "missing")), { kind: "engineData" })).toEqual({ path: engineData, kind: "folder" });
  });

  test("refuses when the engine's data folder isn't on this computer", async () => {
    for (const dataFolder of [null, "", "t3-server", join(dir, "missing"), join(root, "SOUL.md")]) {
      expect(await refusal(findLocalFile(service([], root, dataFolder), { kind: "engineData" }))).toBe(
        "notFound: The engine’s data folder isn’t on this computer.",
      );
    }
  });

  test("refuses when the bot's folder isn't on this computer", async () => {
    for (const workspaceRoot of [join(dir, "missing"), "workspace", "", join(root, "SOUL.md")]) {
      expect(await refusal(findLocalFile(service(["outputs/plan.md"], workspaceRoot), { kind: "botFolder" }))).toBe(
        "notFound: Botto’s folder isn’t on this computer.",
      );
    }
  });
});
