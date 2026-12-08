"""Write iOS CI job selections from git diff --name-only -z on stdin."""

import json
import subprocess
import sys


def workspace_lock_path(refs):
    """A workspace-local lock change has the same consumers as its manifest."""
    if len(refs) != 2:
        return b"package-lock.json"
    try:
        before, after = (
            json.loads(subprocess.check_output(
                ["git", "show", f"{ref}:package-lock.json"], stderr=subprocess.DEVNULL,
            ))
            for ref in refs
        )
        if before["lockfileVersion"] != 3 or after["lockfileVersion"] != 3:
            return b"package-lock.json"
        previous_packages = before.pop("packages")
        current_packages = after.pop("packages")
    except (KeyError, TypeError, ValueError, subprocess.CalledProcessError):
        return b"package-lock.json"

    if before != after or not isinstance(previous_packages, dict) or not isinstance(current_packages, dict):
        return b"package-lock.json"

    changed = previous_packages.keys() ^ current_packages.keys()
    changed.update(path for path in previous_packages.keys() & current_packages.keys()
                   if previous_packages[path] != current_packages[path])
    # Hoisted dependencies and workspace links can affect more than one install.
    for workspace in ("Desktop", "Mobile"):
        if changed and all(path == workspace or path.startswith(f"{workspace}/node_modules/") for path in changed):
            return f"{workspace}/package.json".encode()
    return b"package-lock.json"


paths = tuple(path for path in sys.stdin.buffer.read().split(b"\0") if path)
if b"package-lock.json" in paths:
    lock_path = workspace_lock_path(sys.argv[1:])
    paths = tuple(lock_path if path == b"package-lock.json" else path for path in paths)
swift_package_files = (b"Package.swift", b"Package.resolved")
swift_fixtures = b"Tests/BottoCoreTests/Fixtures/"
push_fixtures = b"Push/fixtures/"
license_files = (b"LICENSE", b"THIRD_PARTY_NOTICES.md")
license_directory = b"LICENSES/"
# Both JavaScript lanes test the shared catalogs and iOS color tokens.
shared_catalogs = (b"Sources/BottoCore/Resources/BottoAvatarCatalog.json",
                   b"Sources/BottoCore/Resources/SpaceGlyphs.json")
ios_assets = b"App/Resources/Assets.xcassets/"
expo_icon = ios_assets + b"AppIcon.appiconset/AppIcon.png"
desktop_tools = (b"scripts/bundle-t3-engine.sh", b"scripts/t3-engine-pin.json",
                 b"scripts/check-botto-desktop-sigterm.py", b"scripts/check-botto-desktop-update.py",
                 b"scripts/desktop-release.py")
native_tools = (b"scripts/check-core.sh", b"scripts/check-native.sh", b"scripts/native-selection.py")
shared_native_tools = (b"scripts/dev-process.py",)
shared_js_tools = (b"scripts/shared-fixtures.ts",)
known_tools = desktop_tools + native_tools + shared_native_tools + shared_js_tools
tooling_tests = b"scripts/tests/"

# The tooling job always runs. Unknown helpers and workflow changes keep full coverage.
run_all = any(
    path.startswith((b".github/workflows/", b".github/actions/"))
    or (path.startswith(b"scripts/") and not path.startswith(tooling_tests) and path not in known_tools)
    for path in paths
)
native = any(
    path.startswith((b"App/", b"AppTests/", b"AppUITests/", b"Push/", b"Sources/",
                     b"Tests/", b"Botto.xcodeproj/", license_directory, tooling_tests + b"test_dev"))
    or path in (*swift_package_files, *license_files, *native_tools, *shared_native_tools, b"project.yml")
    for path in paths
)
shared_js = any(
    path.startswith((b"packages/", swift_fixtures))
    or (path.startswith(ios_assets) and path.endswith(b".colorset/Contents.json"))
    or path in (*shared_catalogs, *shared_js_tools, b"package.json", b"package-lock.json", b"tsconfig.base.json")
    for path in paths
)
desktop = shared_js or any(
    path.startswith((b"Desktop/", license_directory, push_fixtures))
    or path in (*license_files, *desktop_tools)
    for path in paths
)
mobile = shared_js or any(path.startswith(b"Mobile/") or path in (expo_icon, *shared_native_tools)
                          for path in paths)

for job, selected in (("native", native), ("desktop", desktop), ("mobile", mobile)):
    print(f"{job}={'true' if run_all or selected else 'false'}")

if any(path.startswith((b"Mobile/.maestro/", b"Mobile/src/"))
       or path == b"Mobile/scripts/ci-simulator-smoke.sh" for path in paths):
    print("mobile_ipad=true")

# Reuse an app only when every changed path is known to leave the native build intact.
non_native_build_paths = (b"Desktop/src/", b"Desktop/tests/", b"Mobile/.maestro/")
js_directories = (b"Mobile/app/", b"Mobile/src/", b"Mobile/tests/", b"Mobile/__mocks__/",
                  b"packages/core/src/", b"packages/core/test/", b"packages/core/tests/")
js_extensions = (b".ts", b".tsx", b".js", b".jsx", b".mjs", b".cjs", b".json")
reuse_mobile_app = mobile and all(
    path.startswith(non_native_build_paths)
    or path == b"Mobile/index.ts"
    or (path.startswith(js_directories) and path.endswith(js_extensions)
        and path.rsplit(b"/", 1)[-1] not in (b"package.json", b"package-lock.json", b"expo-module.config.json"))
    for path in paths
)
print(f"reuse_mobile_app={'true' if reuse_mobile_app else 'false'}")
