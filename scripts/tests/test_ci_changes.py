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
                    self.classify(path), {"native": "false", "desktop": "true", "mobile": "false", "reuse_mobile_app": "false"},
                )

    def test_mobile_only_diff_selects_only_mobile(self):
        self.assertEqual(
            self.classify(b"Mobile/app/index.tsx"),
            {"native": "false", "desktop": "false", "mobile": "true", "reuse_mobile_app": "true"},
        )

    def test_simulator_smoke_script_selects_the_ipad_leg(self):
        self.assertEqual(
            self.classify(b"Mobile/scripts/ci-simulator-smoke.sh"),
            {
                "native": "false",
                "desktop": "false",
                "mobile": "true",
                "mobile_ipad": "true",
                "reuse_mobile_app": "false",
            },
        )
        self.assertNotIn("mobile_ipad", self.classify(b"Mobile/scripts/embed-ci-simulator.sh"))

    def test_shared_javascript_can_reuse_the_mobile_app(self):
        self.assertEqual(
            self.classify(b"Mobile/index.ts", b"Mobile/src/thread.tsx", b"packages/core/src/index.ts"),
            {
                "native": "false",
                "desktop": "true",
                "mobile": "true",
                "mobile_ipad": "true",
                "reuse_mobile_app": "true",
            },
        )

    def test_native_build_inputs_require_a_full_mobile_build(self):
        for path in (b"Mobile/app.config.ts", b"Mobile/package.json", b"packages/core/package.json",
                     b"Mobile/modules/test/ios/Test.swift", b"Mobile/plugins/test.ts", b"Mobile/ios/Podfile",
                     b"Mobile/targets/notification-service/NotificationService.swift", b"Mobile/assets/icon.png",
                     b"Mobile/scripts/embed-ci-simulator.sh", b"Mobile/.maestro/demo-smoke.yaml",
                     b"Mobile/src/new-module/expo-module.config.json", b"Mobile/src/image.png"):
            with self.subTest(path=path):
                selection = self.classify(b"Mobile/app/index.tsx", path)
                self.assertEqual(selection["mobile"], "true")
                self.assertEqual(selection["reuse_mobile_app"], "false")

    def test_workspace_inputs_select_desktop_and_mobile(self):
        for path in (b"package-lock.json", b"package.json",
                     b"tsconfig.base.json", b"Mobile/package.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path),
                    {"native": "false", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
                )

    def test_swift_diff_selects_the_jobs_that_build_it(self):
        for path in (b"App/Example.swift", b"AppTests/ExampleTests.swift",
                     b"AppUITests/ExampleTests.swift", b"Push/Example.swift",
                     b"App/Resources/Assets.xcassets/BottoMark.imageset/Contents.json",
                     b"Botto.xcodeproj/project.pbxproj", b"project.yml",
                     b"Sources/BottoCore/Example.swift", b"Tests/BottoCoreTests/ExampleTests.swift",
                     b"Package.swift", b"Package.resolved"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "true", "desktop": "false", "mobile": "false", "reuse_mobile_app": "false"},
                )

    def test_shared_swift_fixtures_select_all_consumers(self):
        fixture = b"Tests/BottoCoreTests/Fixtures/Pairing/desktop-pairing.json"
        self.assertEqual(
            self.classify(fixture), {"native": "true", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
        )

    def test_push_fixture_runs_core_and_desktop_checks(self):
        self.assertEqual(
            self.classify(b"Push/fixtures/payload-boundary.json"),
            {"native": "true", "desktop": "true", "mobile": "false", "reuse_mobile_app": "false"},
        )

    def test_shared_bot_resources_run_desktop_and_mobile_checks(self):
        for path in (b"Sources/BottoCore/Resources/BottoAvatarCatalog.json",
                     b"Sources/BottoCore/Resources/SpaceGlyphs.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "true", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
                )

    def test_ios_color_assets_run_desktop_token_checks(self):
        self.assertEqual(
            self.classify(b"App/Resources/Assets.xcassets/BottoPaper.colorset/Contents.json"),
            {"native": "true", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
        )

    def test_expo_app_icon_runs_mobile_checks(self):
        self.assertEqual(
            self.classify(b"App/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png"),
            {"native": "true", "desktop": "false", "mobile": "true", "reuse_mobile_app": "false"},
        )

    def test_workflows_and_tooling_select_every_job(self):
        for path in (b".github/workflows/ios.yml", b".github/actions/setup/action.yml",
                     b"scripts/check-core.sh", b"scripts/tests/test_ci_changes.py"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "true", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
                )

    def test_documentation_only_selects_no_macos_jobs(self):
        self.assertEqual(
            self.classify(b"docs/notes.md", b".github/pull_request_template.md"),
            {"native": "false", "desktop": "false", "mobile": "false", "reuse_mobile_app": "false"},
        )

    def test_bundled_licenses_select_native_and_desktop(self):
        for path in (b"LICENSES/Allo.txt", b"LICENSE", b"THIRD_PARTY_NOTICES.md"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "true", "desktop": "true", "mobile": "false", "reuse_mobile_app": "false"},
                )
