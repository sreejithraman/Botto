const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { withAppDelegate } = require("expo/config-plugins");
// Expo’s pinned config-plugins package keeps its idempotent template merge helper at this path.
const { mergeContents } = require("@expo/config-plugins/build/utils/generateCode");

module.exports = function withRestoredWindowScene(config) {
  return withAppDelegate(config, (mod) => {
    const app = mod.modResults;
    if (app.language !== "swift") throw new Error("Botto requires the Expo Swift app delegate");
    app.contents = mergeContents({
      src: app.contents,
      newSrc: readFileSync(join(__dirname, "RestoredWindowScene.swift"), "utf8").trimEnd(),
      tag: "botto-restored-window-scene",
      anchor: /^class AppDelegate: .*ExpoReactNativeFactoryProvider.*\{$/m,
      offset: 1,
      comment: "//",
    }).contents;
    return mod;
  });
};
