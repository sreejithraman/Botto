import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "classify-ci-changes.py"


class CIChangesTests(unittest.TestCase):
    def classify(self, *paths, refs=(), cwd=None):
        result = subprocess.run(
            [sys.executable, str(SCRIPT), *refs],
            input=b"".join(path + b"\0" for path in paths),
            cwd=cwd, capture_output=True, check=True, timeout=10,
        )
        return dict(line.split("=") for line in result.stdout.decode().splitlines())

    def test_desktop_diff_selects_desktop_without_mobile_or_native(self):
        for path in (b"Desktop/src/main/example.ts", b"Desktop/package.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "false", "desktop": "false", "mobile": "false", "reuse_mobile_app": "false"},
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

    def test_desktop_code_and_maestro_flows_do_not_invalidate_the_mobile_app(self):
        self.assertEqual(
            self.classify(b"packages/core/src/index.ts", b"Desktop/src/main/index.ts",
                          b"Desktop/tests/e2e/conversation.spec.ts", b"Mobile/.maestro/demo-smoke.yaml"),
            {
                "native": "false", "desktop": "true", "mobile": "true",
                "mobile_ipad": "true", "reuse_mobile_app": "true",
            },
        )

    def test_native_build_inputs_require_a_full_mobile_build(self):
        for path in (b"Mobile/app.config.ts", b"Mobile/package.json", b"packages/core/package.json",
                     b"Mobile/modules/test/ios/Test.swift", b"Mobile/plugins/test.ts", b"Mobile/ios/Podfile",
                     b"Mobile/targets/notification-service/NotificationService.swift", b"Mobile/assets/icon.png",
                     b"Mobile/scripts/embed-ci-simulator.sh", b"Desktop/package.json",
                     b"Mobile/src/new-module/expo-module.config.json", b"Mobile/src/image.png"):
            with self.subTest(path=path):
                selection = self.classify(b"Mobile/app/index.tsx", path)
                self.assertEqual(selection["mobile"], "true")
                self.assertEqual(selection["reuse_mobile_app"], "false")

    def test_workspace_inputs_select_desktop_and_mobile(self):
        for path in (b"package-lock.json", b"package.json",
                     b"tsconfig.base.json"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path),
                    {"native": "false", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
                )

    def test_pr_lockfile_checks_only_the_workspaces_that_use_changed_entries(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True).strip()

            def lock_tree(packages):
                lock = {"lockfileVersion": 3, "packages": packages}
                (root / "package-lock.json").write_text(json.dumps(lock))
                git("add", "package-lock.json")
                return git("write-tree")

            git("init", "-q")
            package_paths = ("Desktop", "Mobile", "node_modules/react")
            base_packages = {path: {"version": "1.0.0"} for path in package_paths}
            base = lock_tree(base_packages)

            for package, expected in (
                ("Desktop", ("true", "false")),
                ("Mobile", ("false", "true")),
                ("node_modules/react", ("true", "true")),
            ):
                with self.subTest(package=package):
                    head = lock_tree({**base_packages, package: {"version": "2.0.0"}})
                    selection = self.classify(b"package-lock.json", refs=(base, head), cwd=root)
                    self.assertEqual((selection["desktop"], selection["mobile"]), expected)
                    self.assertEqual(selection["native"], "false")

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
                     b"scripts/new-helper.sh", b"scripts/classify-ci-changes.py"):
            with self.subTest(path=path):
                self.assertEqual(
                    self.classify(path), {"native": "true", "desktop": "true", "mobile": "true", "reuse_mobile_app": "false"},
                )

    def test_known_ci_helpers_select_their_consumers(self):
        for path, expected in (
            (b"scripts/bundle-t3-engine.sh", (False, True, False)),
            (b"scripts/t3-engine-pin.json", (False, True, False)),
            (b"scripts/check-botto-desktop-sigterm.py", (False, True, False)),
            (b"scripts/check-core.sh", (True, False, False)),
            (b"scripts/check-native.sh", (True, False, False)),
            (b"scripts/native-selection.py", (True, False, False)),
            (b"scripts/dev-process.py", (True, False, True)),
            (b"scripts/shared-fixtures.ts", (False, True, True)),
            (b"scripts/tests/test_dev_process.py", (True, False, False)),
            (b"scripts/tests/test_ci_changes.py", (False, False, False)),
        ):
            with self.subTest(path=path):
                selection = self.classify(path)
                self.assertEqual(
                    tuple(selection[job] == "true" for job in ("native", "desktop", "mobile")), expected,
                )
                self.assertEqual(selection["reuse_mobile_app"], "false")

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
