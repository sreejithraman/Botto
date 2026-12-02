import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const excludedDirectories = new Set(["node_modules", "vendor", "ios", "dist", ".expo", "fixtures"]);
const sourceFile = /\.[cm]?[jt]sx?$/u;
const testFile = /\.(?:spec|test)(?:\.(?:ios|native))?\.[cm]?[jt]sx?$/u;

function checkDirectory(directory, inTests = false) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && !excludedDirectories.has(entry.name)) {
      checkDirectory(path, inTests || ["test", "tests", "__tests__"].includes(entry.name));
    } else if (entry.isFile() && (testFile.test(entry.name) || (inTests && sourceFile.test(entry.name)))) {
      if (readFileSync(path, "utf8").includes("~/.botto")) {
        console.error(`${relative(root, path)}: keep real Botto paths out of tests. Use a fixture file or an injected directory.`);
        process.exitCode = 1;
      }
    }
  }
}

for (const workspace of ["Mobile", "packages/core"]) {
  checkDirectory(join(root, workspace));
}
