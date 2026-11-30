import { describe, expect, test } from "vitest";

import type { Engine } from "../../../../contract/model.ts";
import { describeEngine } from "../../../../main/engine/executable.ts";
import { engineInUse, restartChangesEngine } from "./engine.ts";

describe("the engine in use", () => {
  test("reads each way the supervisor names the engine", () => {
    expect(engineInUse([describeEngine({ source: "settings", path: "/opt/t3" }), "ready"])).toEqual({ kind: "override", path: "/opt/t3" });
    expect(engineInUse([describeEngine({ source: "path", path: "/usr/local/bin/t3" })])).toEqual({ kind: "path", path: "/usr/local/bin/t3" });
    expect(engineInUse(["T3 engine: bundled v0.0.27 (5f1e2d3c4b5a, Node.js 24.11.1)"])).toEqual({ kind: "bundled", version: "0.0.27" });
    expect(engineInUse(["T3 engine: bundled at /Applications/Botto.app/t3 (pin metadata unavailable)"])).toEqual({ kind: "bundled" });
  });

  test("is unknown before a run names it", () => {
    expect(engineInUse([])).toBeUndefined();
    expect(engineInUse(["T3 Code server is ready."])).toBeUndefined();
  });

  test("needs a restart only while a different engine runs", () => {
    const engine = (executableOverride: string, state: Engine["state"] = "running"): Engine => ({ state, executableOverride, routes: {} });
    const bundled = { kind: "bundled" } as const;
    const custom = { kind: "override", path: "/opt/t3" } as const;
    expect(restartChangesEngine(engine(""), bundled)).toBe(false);
    expect(restartChangesEngine(engine("/opt/t3"), bundled)).toBe(true);
    expect(restartChangesEngine(engine("/opt/t3"), custom)).toBe(false);
    expect(restartChangesEngine(engine("/opt/homebrew/bin/t3"), custom)).toBe(true);
    expect(restartChangesEngine(engine(""), custom)).toBe(true);
    expect(restartChangesEngine(engine("/opt/t3", "stopped"), bundled)).toBe(false);
    // BottoMac may have saved a home-relative path; the engine runs it expanded.
    const fromHome = { kind: "override", path: "/Users/alice/bin/t3" } as const;
    expect(restartChangesEngine(engine("~/bin/t3"), fromHome)).toBe(false);
    expect(restartChangesEngine(engine("~/other/t3"), fromHome)).toBe(true);
    expect(restartChangesEngine(engine(" ~/bin/t3 "), fromHome)).toBe(false);
    // A shared tail isn't the same file.
    expect(restartChangesEngine(engine("~/bin/t3"), { kind: "override", path: "/opt/homebrew/bin/t3" })).toBe(true);
  });
});
