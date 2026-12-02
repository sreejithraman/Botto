const { transformIgnorePatterns } = require("jest-expo/jest-preset");
const [expoPackages, ...excludedTransforms] = transformIgnorePatterns;
// The shared fake and Markdown/code rendering load these ESM packages.
const esmPackages = [
  "open-bot-avatar", "@noble/hashes", "mdast-util-[^/]*", "micromark[^/]*", "unist-util-[^/]*",
  "decode-named-character-reference", "character-entities", "devlop", "lowlight", "ccount",
  "escape-string-regexp", "longest-streak", "markdown-table", "zwitch",
];

module.exports = {
  preset: "jest-expo/ios",
  passWithNoTests: false,
  transformIgnorePatterns: [
    expoPackages.replace("(?!(.pnpm|", `(?!(.pnpm|${esmPackages.join("|")}|`),
    ...excludedTransforms,
  ],
};
