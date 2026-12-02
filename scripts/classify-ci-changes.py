"""Write iOS CI job selections from git diff --name-only -z on stdin."""

import sys


paths = sys.stdin.buffer.read().split(b"\0")
swift_package_files = (b"Package.swift", b"Package.resolved")
swift_fixtures = b"Tests/BottoCoreTests/Fixtures/"
push_fixtures = b"Push/fixtures/"
license_files = (b"LICENSE", b"THIRD_PARTY_NOTICES.md")
license_directory = b"LICENSES/"
# Desktop builds the glyph catalog and checks the avatar catalog and iOS color tokens.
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
desktop = any(
    path.startswith((b"Desktop/", b"packages/", license_directory, swift_fixtures, push_fixtures))
    or (path.startswith(ios_assets) and path.endswith(b".colorset/Contents.json"))
    or path in (*shared_catalogs, *license_files, b"package.json", b"package-lock.json",
                b"tsconfig.base.json", b"Mobile/package.json")
    for path in paths
)

for job, selected in (("core", core), ("native", native), ("desktop", desktop)):
    print(f"{job}={'true' if run_all or selected else 'false'}")
