import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import licenses from "./licenseNotices.json";

test.each([
  ["Botto · MIT License", "LICENSE"],
  ["Third-party notices", "THIRD_PARTY_NOTICES.md"],
  ["Allo · SIL Open Font License", "LICENSES/Allo.txt"],
  ["Hermex · MIT License", "LICENSES/Hermex.txt"],
  ["Bloub · MIT License", "LICENSES/Bloub.txt"],
  ["Pele · MIT and ISC licenses", "LICENSES/Pele.txt"],
  ["Open Bot Avatar · MIT License", "LICENSES/OpenBotAvatar.txt"],
  ["Noble Hashes · MIT License", "LICENSES/NobleHashes.txt"],
])("bundles the repository text for %s", (title, path) => {
  const source = readFileSync(resolve(__dirname, "../../..", path), "utf8");
  expect(licenses.find((license) => license.title === title)?.text).toBe(source.trimEnd());
});

test.each(licenses.filter(({ source }) => source.startsWith("node_modules/")))(
  "bundles the installed dependency's notice for $title",
  ({ source, text }) => {
    expect(text).toBe(readFileSync(resolve(__dirname, "../../..", source), "utf8").trimEnd());
  },
);
