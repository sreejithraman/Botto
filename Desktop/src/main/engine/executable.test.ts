import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EngineError } from "./errors.ts";
import { describeEngine, executableSearchPath, findExecutable, resolveEngineExecutable } from "./executable.ts";
import { engineSettingsFile } from "./settings.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "botto-engine-executable-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("keeps BottoMac's engine override until Desktop saves an override or clears it", () => {
  const oldPath = file("custom/t3");
  const settings = engineSettingsFile(root, () => ({ executableOverride: oldPath, pairingTunnel: "" }));
  expect(settings.executableOverride).toBe(oldPath);
  const tunnel = "https://pair.example.test";
  settings.setPairingTunnel(tunnel);
  const reopened = engineSettingsFile(root, () => ({ executableOverride: oldPath, pairingTunnel: "" }));
  expect(reopened.executableOverride).toBe(oldPath);
  reopened.setExecutableOverride("");
  const cleared = engineSettingsFile(root, () => ({ executableOverride: oldPath, pairingTunnel: "" }));
  expect(cleared.executableOverride).toBe("");
  expect(cleared.pairingTunnel).toBe(tunnel);
});

it("imports a valid native pairing tunnel once, preserving Desktop's existing override", () => {
  writeFileSync(join(root, "engine.json"), JSON.stringify({ executableOverride: "/desktop/t3" }));
  const previous = () => ({ executableOverride: "/native/t3", pairingTunnel: "https://Pair.Example.test/" });
  const settings = engineSettingsFile(root, previous);
  expect(settings.pairingTunnel).toBe("https://pair.example.test");
  expect(settings.executableOverride).toBe("/desktop/t3");
  expect(engineSettingsFile(root).pairingTunnel).toBe("https://pair.example.test");
  settings.setPairingTunnel("");
  expect(engineSettingsFile(root, previous).pairingTunnel).toBe("");
});

it("rejects an invalid native pairing tunnel without losing the executable override", () => {
  const previous = () => ({ executableOverride: "/native/t3", pairingTunnel: "http://pair.example.test" });
  const settings = engineSettingsFile(root, previous);
  expect(settings.pairingTunnel).toBe("");
  expect(settings.executableOverride).toBe("/native/t3");
  expect(engineSettingsFile(root, () => ({ ...previous(), pairingTunnel: "https://later.example.test" })).pairingTunnel).toBe("");
});

it("keeps a tunnel already saved by Desktop without reading native preferences", () => {
  engineSettingsFile(root).setPairingTunnel("https://desktop.example.test");
  const settings = engineSettingsFile(root, () => { throw new Error("unexpected native preference read"); });
  expect(settings.pairingTunnel).toBe("https://desktop.example.test");
});

function file(path: string, mode = 0o755): string {
  const full = join(root, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, "#!/bin/sh\n");
  chmodSync(full, mode);
  return full;
}

const pin = {
  version: "0.1.12",
  commit: "ca81b7b97a1c4b91e5ac25768d0f6629f37732fd",
  runtime: { name: "Node.js", version: "26.13.1" },
};

function search(fields: Partial<Parameters<typeof resolveEngineExecutable>[0]> = {}) {
  return { override: "", searchDirectories: [], home: join(root, "home"), ...fields };
}

function failure(action: () => unknown): string | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof EngineError ? error.code : String(error);
  }
  return undefined;
}

describe("resolveEngineExecutable", () => {
  it("prefers the Settings override, expanding ~", () => {
    file("resources/T3Engine/t3");
    const custom = file("home/bin/t3");
    expect(resolveEngineExecutable(search({ override: "  ~/bin/t3 ", resources: join(root, "resources") }))).toEqual({
      path: custom,
      source: "settings",
    });
  });

  it("refuses an override that is relative, missing, a folder or not executable", () => {
    file("bin/plain", 0o644);
    mkdirSync(join(root, "folder"));
    for (const override of ["t3", join(root, "missing"), join(root, "folder"), join(root, "bin/plain")]) {
      expect(failure(() => resolveEngineExecutable(search({ override }))), override).toBe("invalidExecutable");
    }
  });

  it("accepts an override that links to an executable file", () => {
    const target = file("real/t3");
    symlinkSync(target, join(root, "linked-t3"));
    expect(resolveEngineExecutable(search({ override: join(root, "linked-t3") })).source).toBe("settings");
  });

  it("uses the bundled engine and reads its pin", () => {
    const bundled = file("resources/T3Engine/t3");
    writeFileSync(join(root, "resources/T3Engine/pin.json"), JSON.stringify({ ...pin, extra: true }));
    file("path/t3");
    const engine = resolveEngineExecutable(search({ resources: join(root, "resources"), searchDirectories: [join(root, "path")] }));
    expect(engine).toEqual({ path: bundled, source: "bundled", pin });
    expect(describeEngine(engine)).toBe("T3 engine: bundled v0.1.12 (ca81b7b97a1c, Node.js 26.13.1)");
  });

  it("still uses a bundled engine whose pin is unreadable", () => {
    const bundled = file("resources/T3Engine/t3");
    writeFileSync(join(root, "resources/T3Engine/pin.json"), "{");
    const engine = resolveEngineExecutable(search({ resources: join(root, "resources") }));
    expect(engine).toEqual({ path: bundled, source: "bundled" });
    expect(describeEngine(engine)).toBe(`T3 engine: bundled at ${bundled} (pin metadata unavailable)`);
  });

  it("falls back to the first t3 on PATH", () => {
    file("first/t3", 0o644);
    const second = file("second/t3");
    file("third/t3");
    const engine = resolveEngineExecutable(
      search({ resources: join(root, "no-bundle"), searchDirectories: ["first", "second", "third"].map((d) => join(root, d)) }),
    );
    expect(engine).toEqual({ path: second, source: "path" });
    expect(describeEngine(engine)).toBe(`T3 engine: PATH fallback at ${second}`);
    expect(describeEngine({ path: "/x/t3", source: "settings" })).toBe("T3 engine: Settings override at /x/t3");
  });

  it("says where to set it when there is no engine at all", () => {
    expect(failure(() => resolveEngineExecutable(search({ searchDirectories: [join(root, "empty")] })))).toBe(
      "executableNotFound",
    );
    expect(new EngineError("executableNotFound").message).toMatch(/Set the T3 executable in Botto Settings/);
  });
});

describe("executable search path", () => {
  it("keeps PATH's absolute entries, then the platform's, without repeats", () => {
    expect(executableSearchPath("/a:relative::/usr/bin", ["/opt/homebrew/bin", "/usr/bin"])).toEqual([
      "/a",
      "/usr/bin",
      "/opt/homebrew/bin",
    ]);
    expect(executableSearchPath(undefined, ["/bin"])).toEqual(["/bin"]);
  });

  it("finds a named executable", () => {
    const tailscale = file("tools/tailscale");
    expect(findExecutable("tailscale", [join(root, "none"), join(root, "tools")])).toBe(tailscale);
    expect(findExecutable("tailscale", [join(root, "none")])).toBeUndefined();
  });
});
