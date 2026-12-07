"""Write iOS CI job selections from git diff --name-only -z on stdin."""

import sys


paths = tuple(path for path in sys.stdin.buffer.read().split(b"\0") if path)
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
run_all = any(path.startswith((b".github/workflows/", b".github/actions/", b"scripts/"))
              for path in paths)
native = any(
    path.startswith((b"App/", b"AppTests/", b"AppUITests/", b"Push/", b"Sources/",
                     b"Tests/", b"Botto.xcodeproj/", license_directory))
    or path in (*swift_package_files, *license_files, b"project.yml")
    for path in paths
)
shared_js = any(
    path.startswith((b"packages/", swift_fixtures))
    or (path.startswith(ios_assets) and path.endswith(b".colorset/Contents.json"))
    or path in (*shared_catalogs, b"package.json", b"package-lock.json", b"tsconfig.base.json")
    for path in paths
)
desktop = shared_js or any(
    path.startswith((b"Desktop/", license_directory, push_fixtures))
    or path in (*license_files, b"Mobile/package.json")
    for path in paths
)
mobile = shared_js or any(path.startswith(b"Mobile/") or path == expo_icon for path in paths)

for job, selected in (("native", native), ("desktop", desktop), ("mobile", mobile)):
    print(f"{job}={'true' if run_all or selected else 'false'}")

if any(path.startswith((b"Mobile/.maestro/", b"Mobile/src/"))
       or path == b"Mobile/scripts/ci-simulator-smoke.sh" for path in paths):
    print("mobile_ipad=true")

# Reuse an app only when every changed path is known to be JavaScript-only.
js_directories = (b"Mobile/app/", b"Mobile/src/", b"Mobile/tests/", b"Mobile/__mocks__/",
                  b"packages/core/src/", b"packages/core/test/", b"packages/core/tests/")
js_extensions = (b".ts", b".tsx", b".js", b".jsx", b".mjs", b".cjs", b".json")
reuse_mobile_app = mobile and all(
    path == b"Mobile/index.ts"
    or (path.startswith(js_directories) and path.endswith(js_extensions)
        and path.rsplit(b"/", 1)[-1] not in (b"package.json", b"package-lock.json", b"expo-module.config.json"))
    for path in paths
)
print(f"reuse_mobile_app={'true' if reuse_mobile_app else 'false'}")
