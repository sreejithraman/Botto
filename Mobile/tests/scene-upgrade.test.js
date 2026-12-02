const { execFileSync } = require("node:child_process");

test("prebuild wires restored application scenes into the Expo app delegate exactly once", async () => {
  const archive = require.resolve("expo/template.tgz");
  const original = execFileSync("tar", ["-xOf", archive, "package/ios/HelloWorld/AppDelegate.swift"], { encoding: "utf8" });
  const appConfig = require("../app.config").default({ config: {} });
  const plugin = "./plugins/withRestoredWindowScene";
  expect(appConfig.plugins).toContain(plugin);
  const apply = require("../plugins/withRestoredWindowScene")({}).mods.ios.appDelegate;
  const generate = async (contents) => (await apply({
    modResults: { language: "swift", contents },
    modRequest: { nextMod: async (result) => result },
  })).modResults.contents;
  const generated = await generate(original);
  expect(generated).toContain("UIScene.willConnectNotification");
  expect(generated).toContain("scene.session.role == .windowApplication");
  expect(generated).toContain("!(scene.delegate is ExpoAppSceneDelegate)");
  expect(generated).toContain("let delegate = RestoredSceneDelegate()");
  expect(generated).toContain("scene.delegate = delegate");
  expect(generated).toMatch(/guard window == nil else \{ return \}\s+super\.scene\(scene, willConnectTo: session, options: connectionOptions\)/);
  expect(await generate(generated)).toBe(generated);
});
