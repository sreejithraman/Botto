const { transformIgnorePatterns } = require("jest-expo/jest-preset");
const [expoPackages, ...excludedTransforms] = transformIgnorePatterns;

module.exports = {
  preset: "jest-expo/ios",
  passWithNoTests: false,
  transformIgnorePatterns: [
    // The shared fake loads these ESM packages through @botto/core.
    expoPackages.replace("(?!(.pnpm|", "(?!(open-bot-avatar|@noble/hashes|.pnpm|"),
    ...excludedTransforms,
  ],
};
