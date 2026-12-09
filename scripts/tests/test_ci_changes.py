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



WORKFLOW = Path(__file__).resolve().parents[2] / ".github/workflows/ios.yml"
SELECTION = {"native": "native", "mobile-ios": "mobile", "desktop": "desktop", "desktop-engine": "desktop"}


def workflow_jobs(text):
    """Return each job's runner labels, needs, matrix flags and if condition from ios.yml's layout."""
    jobs, name, in_labels = {}, None, False
    for line in text.split("\njobs:\n", 1)[1].splitlines():
        value = line.split(":", 1)[1].split(" #", 1)[0].strip() if ":" in line else ""
        if in_labels and (not line.strip() or line.strip().startswith("#")):
            continue
        if in_labels and line.startswith("      - "):
            jobs[name]["runs_on"].append(line.strip()[2:].split(" #", 1)[0].strip().lower())
            continue
        in_labels = False
        if line.startswith("  ") and not line.startswith("   ") and line.rstrip().endswith(":"):
            name = line.strip()[:-1]
            jobs[name] = {"needs": [], "runs_on": [], "matrix": False, "max_parallel": None, "if": ""}
        elif name and line.startswith("    runs-on:"):
            # A scalar, an inline [a, b] list, or a block list on the following lines.
            jobs[name]["runs_on"] = [item.strip().lower() for item in value.strip("[]").split(",") if item.strip()]
            in_labels = not value
        elif name and line.startswith("    needs: "):
            jobs[name]["needs"] = [item.strip() for item in value.strip("[]").split(",")]
        elif name and line.startswith("    if: "):
            jobs[name]["if"] = value
        elif name and line.startswith("      matrix:"):
            jobs[name]["matrix"] = True
        elif name and line.startswith("      max-parallel: "):
            jobs[name]["max_parallel"] = int(value)
    return jobs


def macos_runner_problems(text):
    """List the ways one run could hold more than two macOS runners or skip a selected lane job."""
    jobs, problems = workflow_jobs(text), []
    problems += [f"{name} has no parsed runs-on" for name, job in jobs.items() if not job["runs_on"]]
    macos = {name: job for name, job in jobs.items()
             if any("xcode" in label or "macos" in label for label in job["runs_on"])}
    if set(macos) != set(SELECTION):
        problems.append(f"macOS jobs are {sorted(macos)}")
    for name, job in macos.items():
        if job["matrix"] and job["max_parallel"] != 1:
            problems.append(f"{name}: a macOS matrix would run its entries at once")
        if sum(name in other["needs"] for other in macos.values()) > 1:
            problems.append(f"{name} starts more than one lane successor")
        earlier = [other for other in job["needs"] if other in macos]
        if len(earlier) > 1:
            problems.append(f"{name} joins two lanes")
        if earlier:
            # A lane's later job keeps its own selection and still runs after an earlier failure or skip.
            expected = "${{ !cancelled() && needs.changes.outputs.%s == 'true' }}" % SELECTION.get(name)
            if "changes" not in job["needs"] or job["if"] != expected:
                problems.append(f"{name} must need changes and run on {expected}, not {job['if']}")
    lanes = [name for name, job in macos.items() if not any(other in macos for other in job["needs"])]
    if len(lanes) > 2:
        problems.append(f"{len(lanes)} macOS lanes: {lanes}")
    return problems


class MacOSRunnerShareTests(unittest.TestCase):
    def with_extra_job(self, runs_on):
        text = WORKFLOW.read_text()
        return text.replace("\n  verify:\n", f"\n  extra:\n    needs: changes\n{runs_on}    steps:\n"
                            "      - run: true\n\n  verify:\n", 1)

    def test_one_run_holds_at_most_two_macos_runners(self):
        # The account's macOS runners are shared across repositories, so each run uses two lanes.
        self.assertEqual(macos_runner_problems(WORKFLOW.read_text()), [])

    def test_a_third_lane_is_caught_in_every_label_form(self):
        for runs_on in ("    runs-on: xcode-27\n", "    runs-on: [self-hosted, macOS]\n",
                        "    runs-on:\n      - self-hosted\n      - macos\n",
                        "    runs-on: [xcode-27]  # extra lane\n",
                        "    runs-on:\n      - self-hosted\n\n      # Apple silicon\n      - macos\n"):
            with self.subTest(runs_on=runs_on):
                self.assertIn("3 macOS lanes", " ".join(macos_runner_problems(self.with_extra_job(runs_on))))

    def test_a_linux_job_with_a_block_label_list_is_not_a_lane(self):
        text = self.with_extra_job("    runs-on:\n      - self-hosted\n      - linux\n")
        self.assertEqual(macos_runner_problems(text), [])

    def test_a_lane_job_keeps_its_selection(self):
        text = WORKFLOW.read_text().replace(
            "needs: [changes, desktop]\n    if: ${{ !cancelled() && needs.changes.outputs.desktop",
            "needs: [changes, desktop]\n    if: ${{ !cancelled() && needs.changes.outputs.native", 1)
        self.assertTrue(macos_runner_problems(text))

    def test_a_trailing_comment_keeps_the_condition(self):
        text = WORKFLOW.read_text().replace(
            "outputs.desktop == 'true' }}\n    runs-on: xcode-27\n    timeout-minutes: 20",
            "outputs.desktop == 'true' }}  # selected\n    runs-on: xcode-27\n    timeout-minutes: 20", 1)
        self.assertNotEqual(text, WORKFLOW.read_text())
        self.assertEqual(macos_runner_problems(text), [])
