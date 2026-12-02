const { transformIgnorePatterns } = require("jest-expo/jest-preset");
const [expoPackages, ...excludedTransforms] = transformIgnorePatterns;

module.exports = {
  preset: "jest-expo/ios",
  passWithNoTests: false,
  transformIgnorePatterns: [
    // The shared fake and Markdown/code rendering load these ESM packages.
    expoPackages.replace("(?!(.pnpm|", "(?!(open-bot-avatar|@noble/hashes|mdast-util-from-markdown|mdast-util-to-string|micromark[^/]*|decode-named-character-reference|character-entities|devlop|lowlight|unist-util-stringify-position|.pnpm|"),
    ...excludedTransforms,
  ],
};
