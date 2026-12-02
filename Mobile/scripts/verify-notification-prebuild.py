"""Verify Expo's generated device entitlements and notification extension."""

from pathlib import Path
from tempfile import TemporaryDirectory
import json
import plistlib
import re
import subprocess


IOS = Path(__file__).resolve().parents[1] / "ios"
APP_ID = "com.sree.botto"
PREFIX = "W72TEAM123."
PUSH_GROUP = PREFIX + APP_ID + ".push"
VERSION = ("2.7.4", "97")


def expand(value, settings):
    if isinstance(value, str):
        return re.sub(r"\$\(([^)]+)\)", lambda match: settings[match[1]], value)
    if isinstance(value, list):
        return [expand(member, settings) for member in value]
    return value


def version(info):
    return info["CFBundleShortVersionString"], info["CFBundleVersion"]


def verify_prebuild(config, aps, push, build_dir):
    xcode = [
        "xcodebuild", "-project", str(IOS / "Botto.xcodeproj"),
        "-configuration", config, "-sdk", "iphoneos", "CODE_SIGNING_ALLOWED=NO",
        f"AppIdentifierPrefix={PREFIX}", f"MARKETING_VERSION={VERSION[0]}",
        f"CURRENT_PROJECT_VERSION={VERSION[1]}",
    ]
    rows = json.loads(subprocess.check_output([*xcode, "-alltargets", "-showBuildSettings", "-json"]))
    settings = {row["target"]: row["buildSettings"] for row in rows}
    for target, app_id, groups, expected_aps, expected_push in (
        ("Botto", APP_ID, [PREFIX + APP_ID, PUSH_GROUP], aps, push),
        ("BottoNotifications", APP_ID + ".notifications", [PUSH_GROUP], None, None),
    ):
        target_settings = settings[target]
        entitlements = plistlib.loads((IOS / target_settings["CODE_SIGN_ENTITLEMENTS"]).read_bytes())
        info = plistlib.loads((IOS / target_settings["INFOPLIST_FILE"]).read_bytes())
        assert target_settings["PRODUCT_BUNDLE_IDENTIFIER"] == app_id, (config, target)
        assert target_settings["IPHONEOS_DEPLOYMENT_TARGET"] == "18.0", (config, target)
        assert target_settings["TARGETED_DEVICE_FAMILY"] == "1,2", (config, target)
        assert expand(entitlements["keychain-access-groups"], target_settings) == groups, (config, target)
        assert expand(entitlements.get("aps-environment"), target_settings) == expected_aps, (config, target)
        assert expand(info.get("BottoPushEnvironment"), target_settings) == expected_push, (config, target)
        assert expand(info["BottoPushKeychainGroup"], target_settings) == PUSH_GROUP, (config, target)
        assert tuple(expand(value, target_settings) for value in version(info)) == VERSION, (config, target)
        assert "UIBackgroundModes" not in info, (config, target)

    products = build_dir / "products"
    subprocess.run([
        *xcode, "-target", "BottoNotifications", f"SYMROOT={products}",
        f"OBJROOT={build_dir / 'intermediates'}", "-quiet", "build",
    ], check=True)
    info = plistlib.loads((products / f"{config}-iphoneos/BottoNotifications.appex/Info.plist").read_bytes())
    assert info["CFBundleIdentifier"] == APP_ID + ".notifications", config
    assert version(info) == VERSION, config
    assert info["MinimumOSVersion"] == "18.0", config
    assert info["BottoPushKeychainGroup"] == PUSH_GROUP, config
    assert info["NSExtension"] == {
        "NSExtensionPointIdentifier": "com.apple.usernotifications.service",
        "NSExtensionPrincipalClass": "BottoNotifications.NotificationService",
    }, config
    print(f"{config}: device entitlement settings and unsigned notification extension verified", flush=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="botto-notification-check-") as work:
        verify_prebuild("Debug", "development", "sandbox", Path(work))
        verify_prebuild("Release", "production", "production", Path(work))
