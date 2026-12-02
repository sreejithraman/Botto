from pathlib import Path
import subprocess
import sys
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "classify-ci-changes.py"


class CIChangesTests(unittest.TestCase):
    def classify(self, *paths):
        result = subprocess.run(
            [sys.executable, str(SCRIPT)],
            input=b"".join(path + b"\0" for path in paths),
            capture_output=True, check=True, timeout=10,
        )
        return dict(line.split("=") for line in result.stdout.decode().splitlines())

    def test_desktop_diff_selects_only_desktop(self):
        for path in (b"Desktop/src/main/example.ts", b"Desktop/package.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "false", "native": "false", "desktop": "true", "mobile": "false"},
                )

    def test_mobile_only_diff_selects_only_mobile(self):
        self.assertEqual(
            self.classify(b"Mobile/app/index.tsx"),
            {"core": "false", "native": "false", "desktop": "false", "mobile": "true"},
        )

    def test_workspace_inputs_select_desktop_and_mobile(self):
        for path in (b"packages/core/src/index.ts", b"package-lock.json", b"package.json",
                     b"tsconfig.base.json", b"Mobile/package.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path),
                    {"core": "false", "native": "false", "desktop": "true", "mobile": "true"},
                )

    def test_swift_diff_selects_the_jobs_that_build_it(self):
        for path in (b"App/Example.swift", b"AppTests/ExampleTests.swift",
                     b"AppUITests/ExampleTests.swift", b"Push/Example.swift",
                     b"App/Resources/Assets.xcassets/BottoMark.imageset/Contents.json",
                     b"Botto.xcodeproj/project.pbxproj", b"project.yml"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "false", "native": "true", "desktop": "false", "mobile": "false"},
                )
        for path in (b"Sources/BottoCore/Example.swift", b"Tests/BottoCoreTests/ExampleTests.swift",
                     b"Package.swift", b"Package.resolved"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "true", "native": "true", "desktop": "false", "mobile": "false"},
                )

    def test_shared_swift_and_desktop_fixtures_select_both_consumers(self):
        fixture = b"Tests/BottoCoreTests/Fixtures/Pairing/desktop-pairing.json"
        self.assertEqual(self.classify(fixture), {"core": "true", "native": "false", "desktop": "true", "mobile": "true"})
        self.assertEqual(
            self.classify(fixture, b"App/Example.swift"),
            {"core": "true", "native": "true", "desktop": "true", "mobile": "true"},
        )

    def test_push_fixture_runs_core_and_desktop_checks(self):
        self.assertEqual(
            self.classify(b"Push/fixtures/payload-boundary.json"),
            {"core": "true", "native": "true", "desktop": "true", "mobile": "false"},
        )

    def test_shared_bot_resources_run_desktop_and_mobile_checks(self):
        for path in (b"Sources/BottoCore/Resources/BottoAvatarCatalog.json",
                     b"Sources/BottoCore/Resources/SpaceGlyphs.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "true", "native": "true", "desktop": "true", "mobile": "true"},
                )

    def test_ios_color_assets_run_desktop_token_checks(self):
        self.assertEqual(
            self.classify(b"App/Resources/Assets.xcassets/BottoPaper.colorset/Contents.json"),
            {"core": "false", "native": "true", "desktop": "true", "mobile": "true"},
        )

    def test_workflows_and_tooling_select_every_job(self):
        for path in (b".github/workflows/ios.yml", b".github/actions/setup/action.yml",
                     b"scripts/check-core.sh", b"scripts/tests/test_ci_changes.py"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "true", "native": "true", "desktop": "true", "mobile": "true"},
                )

    def test_documentation_only_selects_no_macos_jobs(self):
        self.assertEqual(
            self.classify(b"docs/notes.md", b".github/pull_request_template.md"),
            {"core": "false", "native": "false", "desktop": "false", "mobile": "false"},
        )

    def test_bundled_licenses_select_native_and_desktop(self):
        for path in (b"LICENSES/Allo.txt", b"LICENSE", b"THIRD_PARTY_NOTICES.md"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"core": "false", "native": "true", "desktop": "true", "mobile": "false"},
                )
