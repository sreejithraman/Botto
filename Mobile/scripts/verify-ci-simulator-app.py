"""Check packaged native resources in the CI simulator app."""

from pathlib import Path
import plistlib
import sys


app = Path(sys.argv[1])
plugins = app / "PlugIns"
extension = plugins / "BottoNotifications.appex"
host_info = plistlib.loads((app / "Info.plist").read_bytes())
extension_info = plistlib.loads((extension / "Info.plist").read_bytes())

assert host_info["CFBundleIdentifier"] == "com.sree.botto"
assert extension_info["CFBundleIdentifier"] == "com.sree.botto.notifications"
assert host_info["BottoPushEnvironment"] == "sandbox"
push_group = host_info["BottoPushKeychainGroup"]
assert push_group.endswith("com.sree.botto.push") and "$(" not in push_group, push_group
for field in ("CFBundleShortVersionString", "CFBundleVersion", "BottoPushKeychainGroup"):
    assert host_info[field] == extension_info[field], (field, host_info[field], extension_info[field])
assert "UIBackgroundModes" not in host_info and "UIBackgroundModes" not in extension_info
assert extension_info["NSExtension"] == {
    "NSExtensionPointIdentifier": "com.apple.usernotifications.service",
    "NSExtensionPrincipalClass": "BottoNotifications.NotificationService",
}
assert (extension / "BottoNotifications").is_file()
assert list(plugins.glob("*.appex")) == [extension]
print("The simulator app embeds one notification extension with matching version and Keychain group.")

rich_content = Path(__file__).resolve().parents[1] / "modules/botto-rich-content/ios"
# The provider exists on both the scaffold and the checkout with a native renderer.
if (rich_content / "Renderer/RichContentDocument.swift").is_file():
    for name in ("capabilities.js", "host.js", "child.js", "pele-1.9.0.js"):
        resource = app / "RichContent" / name
        if not resource.is_file():
            resource = app / name
        assert resource.is_file(), f"Missing Rich Content resource in the simulator app: {name}"
        assert resource.read_bytes() == (rich_content / "RichContent" / name).read_bytes(), name
    print("The simulator app contains all four Rich Content renderer scripts.")
