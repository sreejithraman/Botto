import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

SCRIPT = Path(__file__).resolve().parents[1] / "desktop-release.py"


class DesktopReleaseTests(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.root = Path(workspace.name)
        scripts = self.root / "scripts"
        scripts.mkdir()
        self.command = [sys.executable, str(scripts / SCRIPT.name)]
        for script in (SCRIPT, SCRIPT.with_name("macos_release.py")):
            shutil.copyfile(script, scripts / script.name)
        (self.root / "Desktop").mkdir()
        (self.root / "Desktop" / "package.json").write_text('{"version": "0.2.0-beta.3"}')
        (self.root / "appcast.xml").write_text(
            '<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">'
            '<channel><item><sparkle:version>1</sparkle:version>'
            '<sparkle:shortVersionString>0.2.0</sparkle:shortVersionString>'
            '<sparkle:channel>beta</sparkle:channel></item></channel></rss>'
        )

    def test_beta_dry_run_lists_every_destination_without_creating_files(self):
        output = self.root / "release"
        result = subprocess.run(
            [*self.command, "--dry-run", "--channel", "beta",
             "--version", "0.2.0", "--build", "2", "--output-dir", str(output)],
            cwd=self.root, check=True, capture_output=True, text=True,
        )
        self.assertFalse(output.exists())
        plan = json.loads(result.stdout)
        self.assertEqual(plan["release"], "sreejithraman/Botto/releases/tag/v0.2.0-beta.2")
        self.assertEqual(plan["releaseType"], "prerelease")
        self.assertEqual(plan["assets"], [
            "Botto-0.2.0-beta.2.zip", "Botto-0.2.0-beta.2.zip.sha256",
            "Botto-0.2.0-beta.2.zip.blockmap", "beta-mac.yml",
        ])
        self.assertEqual(plan["appcast"], "sreejithraman/Botto:main/appcast.xml")
        self.assertEqual(plan["cask"], "sreejithraman/homebrew-tap:main/Casks/botto@beta.rb")

    def test_default_plan_uses_the_desktop_package_version(self):
        result = subprocess.run([*self.command, "--dry-run"], check=True, capture_output=True, text=True)
        self.assertEqual(json.loads(result.stdout)["release"], "sreejithraman/Botto/releases/tag/v0.2.0-beta.3")

    def test_stable_dry_run_uses_latest_metadata_and_stable_cask(self):
        result = subprocess.run(
            [*self.command, "--dry-run", "--channel", "stable",
             "--version", "0.2.0", "--build", "3"], capture_output=True, text=True, check=True,
        )
        plan = json.loads(result.stdout)
        self.assertEqual(plan["release"], "sreejithraman/Botto/releases/tag/v0.2.0")
        self.assertEqual(plan["releaseType"], "release")
        self.assertEqual(plan["assets"][-1], "latest-mac.yml")
        self.assertEqual(plan["cask"], "sreejithraman/homebrew-tap:main/Casks/botto.rb")

    def test_rejects_a_build_that_sparkle_already_shipped(self):
        result = subprocess.run(
            [*self.command, "--dry-run", "--version", "0.2.0", "--build", "1"],
            capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("greater than the shipped Sparkle build", result.stderr)

    def test_rejects_an_older_marketing_version_even_when_its_build_is_newer(self):
        result = subprocess.run(
            [*self.command, "--dry-run", "--version", "0.1.0", "--build", "2"],
            capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("newer release than the shipped version", result.stderr)

    def test_refuses_to_stage_over_the_shipped_feed(self):
        appcast = self.root / "appcast.xml"
        before = appcast.read_bytes()
        result = subprocess.run(
            [*self.command, "--package", "--output-dir", str(self.root)],
            capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("empty release output directory", result.stderr)
        self.assertEqual(appcast.read_bytes(), before)

    def test_signed_packaging_requires_an_explicit_developer_id(self):
        env = os.environ.copy()
        env.pop("BOTTO_DEVELOPER_ID_IDENTITY", None)
        result = subprocess.run(
            [*self.command, "--package", "--output-dir", str(self.root / "release")],
            env=env, capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("BOTTO_DEVELOPER_ID_IDENTITY", result.stderr)

    def test_rehearsal_does_not_use_a_cached_appcast_generator(self):
        output = self.root / "release"
        cached = self.root / "SourcePackages/artifacts/sparkle/Sparkle/bin/generate_appcast"
        cached.parent.mkdir(parents=True)
        cached.write_text("#!/bin/sh\nexit 99\n")
        cached.chmod(0o755)
        env = os.environ.copy()
        env.pop("BOTTO_GENERATE_APPCAST", None)
        env.update(RUNNER_TEMP=str(self.root), PATH=str(self.root))
        result = subprocess.run(
            [*self.command, "--ad-hoc", "--output-dir", str(output)],
            cwd=self.root, env=env, capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Set BOTTO_GENERATE_APPCAST", result.stderr)
        self.assertFalse(output.exists())

    def test_publication_verification_checks_the_electron_launch_environment(self):
        output = self.root / "release"
        output.mkdir()
        archive = output / "Botto-0.2.0-beta.3.zip"
        shipped_key = "zbTM0ULfizspD3tHs18HlVImI3PlS6wKDGbzBZuLaao="
        for key, launch_env, error in [
            (shipped_key, {"MallocNanoZone": "0"}, "appcast.xml"),
            (shipped_key, {"MallocNanoZone": "0", "BOTTO_DESKTOP_SERVICE": "fake"},
             "Rehearsal bundle cannot pass publication verification"),
            ("rehearsal-key", {"MallocNanoZone": "0"}, "must use the shipped Sparkle public key"),
        ]:
            with self.subTest(key=key, launch_env=launch_env):
                with ZipFile(archive, "w") as bundle:
                    bundle.writestr("Botto.app/Contents/Info.plist", plistlib.dumps({
                        "CFBundleIdentifier": "com.sree.botto.mac",
                        "CFBundleVersion": "3",
                        "CFBundleShortVersionString": "0.2.0",
                        "BottoUpdateChannel": "beta",
                        "LSMinimumSystemVersion": "15.0",
                        "SUPublicEDKey": key,
                        "LSEnvironment": launch_env,
                    }))
                digest = hashlib.sha256(archive.read_bytes()).hexdigest()
                (output / f"{archive.name}.sha256").write_text(f"{digest}  {archive.name}\n")
                result = subprocess.run(
                    [*self.command, "--dry-run", "--verify-dir", str(output)],
                    capture_output=True, text=True,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(error, result.stderr)
