const { copyFileSync, mkdirSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { IOSConfig, withXcodeProject } = require("expo/config-plugins");

const targetName = "BottoNotifications";
const appProductType = "com.apple.product-type.application";

module.exports = function withBottoNotificationService(config, { deploymentTarget }) {
  const bundleID = IOSConfig.BundleIdentifier.getBundleIdentifier(config);
  const keychainGroup = '"$(AppIdentifierPrefix)' + bundleID + '.push"';
  const version = config.ios?.infoPlist?.CFBundleShortVersionString ?? IOSConfig.Version.getVersion(config);
  const buildNumber = config.ios?.infoPlist?.CFBundleVersion ?? IOSConfig.Version.getBuildNumber(config);
  const versionSettings = {
    MARKETING_VERSION: String(version),
    CURRENT_PROJECT_VERSION: String(buildNumber),
  };
  // Expo warns about this override. It lets Xcode version overrides reach both bundles.
  config.ios.infoPlist = {
    ...config.ios.infoPlist,
    CFBundleShortVersionString: "$(MARKETING_VERSION)",
    CFBundleVersion: "$(CURRENT_PROJECT_VERSION)",
  };

  return withXcodeProject(config, (mod) => {
    const { projectRoot, platformProjectRoot } = mod.modRequest;
    const targetSource = join(projectRoot, "targets", "notification-service");
    const sharedSource = join(projectRoot, "modules", "botto-push", "ios", "Shared");
    const destination = join(platformProjectRoot, targetName);
    const sharedSwift = readdirSync(sharedSource).filter((file) => file.endsWith(".swift")).sort();
    mkdirSync(destination, { recursive: true });
    for (const file of ["NotificationService.swift", "Info.plist", "BottoNotifications.entitlements"]) {
      copyFileSync(join(targetSource, file), join(destination, file));
    }
    for (const file of sharedSwift) {
      copyFileSync(join(sharedSource, file), join(destination, file));
    }

    const project = mod.modResults;
    const app = project.getTarget(appProductType).target;
    // addTarget writes the app's dependency only when these sections already exist.
    const objects = project.hash.project.objects;
    objects.PBXContainerItemProxy ??= {};
    objects.PBXTargetDependency ??= {};
    let extensionID = project.findTargetKey(targetName) ?? project.findTargetKey(JSON.stringify(targetName));
    if (!extensionID) {
      const target = project.addTarget(targetName, "app_extension", targetName, bundleID + ".notifications");
      extensionID = target.uuid;
      project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", extensionID);
    }
    const extension = project.pbxNativeTargetSection()[extensionID];

    IOSConfig.XcodeUtils.ensureGroupRecursively(project, targetName);
    for (const file of ["NotificationService.swift", ...sharedSwift]) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: targetName + "/" + file,
        groupName: targetName,
        project,
        targetUuid: extensionID,
      });
    }

    const configurations = (target) =>
      IOSConfig.XcodeUtils.getBuildConfigurationsForListId(project, target.buildConfigurationList);
    for (const [, { name, buildSettings }] of configurations(app)) {
      const debug = name === "Debug";
      buildSettings.BOTTO_APNS_ENVIRONMENT = debug ? "development" : "production";
      buildSettings.BOTTO_PUSH_ENVIRONMENT = debug ? "sandbox" : "production";
      buildSettings.BOTTO_PUSH_KEYCHAIN_GROUP = keychainGroup;
      buildSettings.PROVISIONING_PROFILE_SPECIFIER = '"$(BOTTO_APP_PROVISIONING_PROFILE_SPECIFIER)"';
      Object.assign(buildSettings, versionSettings);
    }
    for (const [, { buildSettings }] of configurations(extension)) {
      Object.assign(buildSettings, {
        ...versionSettings,
        APPLICATION_EXTENSION_API_ONLY: "YES",
        BOTTO_PUSH_KEYCHAIN_GROUP: keychainGroup,
        CODE_SIGN_ENTITLEMENTS: targetName + "/BottoNotifications.entitlements",
        GENERATE_INFOPLIST_FILE: "NO",
        INFOPLIST_FILE: targetName + "/Info.plist",
        IPHONEOS_DEPLOYMENT_TARGET: deploymentTarget,
        PROVISIONING_PROFILE_SPECIFIER: '"$(BOTTO_NOTIFICATIONS_PROVISIONING_PROFILE_SPECIFIER)"',
        SUPPORTED_PLATFORMS: '"iphoneos iphonesimulator"',
        SUPPORTS_MACCATALYST: "NO",
        SWIFT_VERSION: "6.0",
        TARGETED_DEVICE_FAMILY: '"1,2"',
      });
    }
    return mod;
  });
};
