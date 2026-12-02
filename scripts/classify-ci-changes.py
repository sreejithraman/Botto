"""Write iOS CI job selections from git diff --name-only -z on stdin."""

import sys


paths = sys.stdin.buffer.read().split(b"\0")
swift_package_files = (b"Package.swift", b"Package.resolved")
shared_fixtures = b"Tests/BottoCoreTests/Fixtures/"
run_all = any(path.startswith((b".github/workflows/", b".github/actions/", b"scripts/"))
              for path in paths)
core = any(
    path.startswith((b"Sources/", b"Tests/BottoCoreTests/")) or path in swift_package_files
    for path in paths
)
native = any(
    path.startswith((b"App/", b"AppTests/", b"AppUITests/", b"Push/", b"Sources/",
                     b"Botto.xcodeproj/", b"LICENSES/"))
    or (path.startswith(b"Tests/") and not path.startswith(shared_fixtures))
    or path in (*swift_package_files, b"project.yml", b"LICENSE", b"THIRD_PARTY_NOTICES.md")
    for path in paths
)
desktop = any(
    path.startswith((b"Desktop/", b"packages/", b"LICENSES/", shared_fixtures))
    or path in (b"package.json", b"package-lock.json", b"tsconfig.base.json")
    for path in paths
)

for job, selected in (("core", core), ("native", native), ("desktop", desktop)):
    print(f"{job}={'true' if run_all or selected else 'false'}")
