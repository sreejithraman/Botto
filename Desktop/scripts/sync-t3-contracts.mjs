#!/usr/bin/env node
// Copies T3's published contracts (`@t3tools/contracts`), unmodified, from the
// commit `scripts/t3-engine-pin.json` pins, into `vendor/t3-contracts`.
//
//   node scripts/sync-t3-contracts.mjs          replace the vendored copy
//   node scripts/sync-t3-contracts.mjs --check  fail if the copy differs from the pin
//
// Only the package's sources come across; its tests need T3's own tooling.
// Either way, Botto's `effect` dev dependency must be the version T3 builds the
// contracts with, since their types come from it.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const pinPath = join(desktop, "../scripts/t3-engine-pin.json");
const vendor = join(desktop, "vendor/t3-contracts");
const packagePath = "packages/contracts";
const check = process.argv.includes("--check");

const pin = JSON.parse(readFileSync(pinPath, "utf8"));
if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(pin.repository)) throw new Error(`Unexpected repository in ${pinPath}`);
if (!/^[0-9a-f]{40}$/.test(pin.commit)) throw new Error(`Unexpected commit in ${pinPath}`);

const scratch = mkdtempSync(join(tmpdir(), "botto-t3-contracts-"));
try {
  const git = (...args) => execFileSync("git", ["-C", join(scratch, "t3"), ...args], { stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
  execFileSync("git", ["init", "-q", join(scratch, "t3")]);
  git("remote", "add", "origin", pin.repository);
  git("sparse-checkout", "set", "--no-cone", "/LICENSE", "/pnpm-workspace.yaml", `/${packagePath}/`);
  git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", pin.commit);
  git("checkout", "-q", "FETCH_HEAD");
  if (git("rev-parse", "HEAD") !== pin.commit) throw new Error("Fetched the wrong commit.");

  const source = join(scratch, "t3", packagePath);
  const staged = join(scratch, "vendor");
  cpSync(join(scratch, "t3", "LICENSE"), join(staged, "LICENSE"));
  cpSync(join(source, "package.json"), join(staged, "package.json"));
  cpSync(join(source, "src"), join(staged, "src"), {
    recursive: true,
    filter: (path) => !path.endsWith(".test.ts"),
  });
  const provenance = {
    repository: pin.repository,
    ref: pin.ref,
    commit: pin.commit,
    path: packagePath,
    note: "Synced by Desktop/scripts/sync-t3-contracts.mjs. Never edit these files; bump the engine pin and sync again.",
  };
  writeFileSync(join(staged, "PIN.json"), `${JSON.stringify(provenance, null, 2)}\n`);

  const catalog = readFileSync(join(scratch, "t3", "pnpm-workspace.yaml"), "utf8").match(/^\s+effect:\s*"?([^"\s]+)"?\s*$/mu)?.[1];
  const ours = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8")).devDependencies?.effect;
  if (catalog !== ours) {
    console.error(`T3 builds its contracts with effect ${catalog}; package.json has ${ours}. Install effect@${catalog} as an exact dev dependency.`);
    process.exitCode = 1;
  }

  if (check) {
    const differences = compare(staged, vendor);
    if (differences.length > 0) {
      console.error(`vendor/t3-contracts differs from ${pin.ref} (${pin.commit}):\n  ${differences.join("\n  ")}`);
      process.exit(1);
    }
    console.log(`vendor/t3-contracts matches ${pin.ref} (${pin.commit}).`);
  } else {
    if (existsSync(vendor)) rmSync(vendor, { recursive: true });
    cpSync(staged, vendor, { recursive: true });
    console.log(`Vendored @t3tools/contracts from ${pin.ref} (${pin.commit}).`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

function files(root) {
  if (!existsSync(root)) return [];
  const found = [];
  const walk = (directory) => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else found.push(relative(root, path));
    }
  };
  walk(root);
  return found.sort();
}

function compare(expected, actual) {
  const want = files(expected);
  const have = new Set(files(actual));
  const differences = [];
  for (const path of want) {
    if (!have.has(path)) differences.push(`missing ${path}`);
    else if (!readFileSync(join(expected, path)).equals(readFileSync(join(actual, path)))) differences.push(`changed ${path}`);
    have.delete(path);
  }
  for (const path of have) differences.push(`extra ${path}`);
  return differences;
}
