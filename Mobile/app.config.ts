import type { ConfigContext, ExpoConfig } from "expo/config";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const bundleIdentifier = "com.sree.botto";
const deploymentTarget = "18.0";
const fontDirectory = "assets/fonts";
const cameraPermission = "Scan your connection QR code. Botto only uses the camera while you’re scanning.";
const portrait = "UIInterfaceOrientationPortrait";
const landscape = ["UIInterfaceOrientationLandscapeLeft", "UIInterfaceOrientationLandscapeRight"];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Botto",
  slug: "botto",
  scheme: "t3code",
  platforms: ["ios"],
  userInterfaceStyle: "automatic",
  icon: "../App/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
  ios: {
    bundleIdentifier,
    supportsTablet: true,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      BottoPushEnvironment: "$(BOTTO_PUSH_ENVIRONMENT)",
      BottoPushKeychainGroup: "$(BOTTO_PUSH_KEYCHAIN_GROUP)",
      NSCameraUsageDescription: cameraPermission,
      NSLocalNetworkUsageDescription: "Connect directly to your host on your local network.",
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: {
          "100.64.0.0/10": { NSExceptionAllowsInsecureHTTPLoads: true },
        },
      },
      UISupportedInterfaceOrientations: [portrait, ...landscape],
      "UISupportedInterfaceOrientations~ipad": [
        portrait,
        "UIInterfaceOrientationPortraitUpsideDown",
        ...landscape,
      ],
    },
    entitlements: {
      "aps-environment": "$(BOTTO_APNS_ENVIRONMENT)",
      "keychain-access-groups": [
        `$(AppIdentifierPrefix)${bundleIdentifier}`,
        `$(AppIdentifierPrefix)${bundleIdentifier}.push`,
      ],
    },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [{
        NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
        NSPrivacyAccessedAPITypeReasons: ["CA92.1"],
      }],
    },
  },
  plugins: [
    "expo-router",
    ["expo-build-properties", { ios: { deploymentTarget } }],
    ["expo-dev-client", { addGeneratedScheme: false }],
    ["expo-camera", { cameraPermission, microphonePermission: false }],
    ["expo-image-picker", { cameraPermission, microphonePermission: false, photosPermission: false }],
    ["expo-notifications", { enableRemoteNotifications: false }],
    ["./plugins/withBottoNotificationService", { deploymentTarget }],
    "./plugins/withRestoredWindowScene",
    ["expo-font", {
      ios: {
        fonts: readdirSync(join(__dirname, fontDirectory))
          .filter((file) => file.endsWith(".ttf"))
          .sort()
          .map((file) => `${fontDirectory}/${file}`),
      },
    }],
  ],
  extra: {
    ...config.extra,
    internalTools: process.env.EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS === "1",
  },
});
