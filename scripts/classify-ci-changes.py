"""Write iOS CI job selections from git diff --name-only -z on stdin."""

import sys


paths = sys.stdin.buffer.read().split(b"\0")
swift_package_files = (b"Package.swift", b"Package.resolved")
swift_fixtures = b"Tests/BottoCoreTests/Fixtures/"
push_fixtures = b"Push/fixtures/"
license_files = (b"LICENSE", b"THIRD_PARTY_NOTICES.md")
license_directory = b"LICENSES/"
# Both JavaScript lanes test the shared catalogs and iOS color tokens.
shared_catalogs = (b"Sources/BottoCore/Resources/BottoAvatarCatalog.json",
                   b"Sources/BottoCore/Resources/SpaceGlyphs.json")
ios_assets = b"App/Resources/Assets.xcassets/"
run_all = any(path.startswith((b".github/workflows/", b".github/actions/", b"scripts/"))
              for path in paths)
core = any(
    path.startswith((b"Sources/", b"Tests/BottoCoreTests/", push_fixtures))
    or path in swift_package_files
    for path in paths
)
native = any(
    path.startswith((b"App/", b"AppTests/", b"AppUITests/", b"Push/", b"Sources/",
                     b"Botto.xcodeproj/", license_directory))
    or (path.startswith(b"Tests/") and not path.startswith(swift_fixtures))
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
mobile = shared_js or any(path.startswith(b"Mobile/") for path in paths)

for job, selected in (("core", core), ("native", native), ("desktop", desktop), ("mobile", mobile)):
    print(f"{job}={'true' if run_all or selected else 'false'}")
