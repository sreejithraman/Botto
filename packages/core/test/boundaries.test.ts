import { builtinModules } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { API } from "typescript/unstable/sync";
import { expect, test } from "vitest";

const root = join(import.meta.dirname, "../src");
const sources = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file));
const builtins = new Set(builtinModules);

test.each(sources)("%s stays platform-independent", (file) => {
  const source = readFileSync(join(root, file), "utf8");
  const modules = Array.from(
    source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/gu),
    match => match[1]!,
  );
  for (const name of modules) {
    expect(builtins.has(name) || /^(?:node:|(?:electron|react|react-dom|react-native)(?:\/|$))/.test(name), name).toBe(false);
    expect(name, file).not.toMatch(/(?:^|\/)Desktop\/|^open-bot-avatar\/dom(?:\/|$)/u);
    if (name.includes("vendor/t3-contracts") || /^effect(?:\/|$)/u.test(name)) expect(file).toBe("t3/wire.ts");
  }
  expect(source).not.toMatch(/\bBuffer\b|<reference\s+(?:lib=["']dom|types=["']node)/u);
});

// T3 vendors TypeScript implementations, including browser-only IPC and editor
// functions. Its own tsc project checks those. Typecheck every Botto module in
// the ES2024 program, using the exact RPC types inferred from that vendor.
test("all core source typechecks with only ES2024 globals", { timeout: 60_000 }, () => {
  const api = new API();
  try {
    const config = join(root, "../tsconfig.json");
    const program = api.updateSnapshot({ openProjects: [config] }).getProject(config)!.program;
    const files = program.getSourceFileNames();
    expect(files.filter(file => /\blib\.(?:dom|webworker)\b|[/\\]@types[/\\]node[/\\]/u.test(file))).toEqual([]);
    expect(program.getProgramDiagnostics()).toEqual([]);
    for (const source of sources) {
      const file = join(root, source);
      expect(files, source).toContain(file);
      const errors = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)];
      expect(errors.map(error => `TS${error.code}: ${error.text}`), source).toEqual([]);
    }
  } finally {
    api.close();
  }
});
