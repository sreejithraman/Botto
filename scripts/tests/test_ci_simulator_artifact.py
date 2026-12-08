import hashlib
import importlib.util
from pathlib import Path
import subprocess
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile


SCRIPT = Path(__file__).resolve().parents[2] / "Mobile/scripts/restore-ci-simulator-app.py"
SPEC = importlib.util.spec_from_file_location("restore_ci_simulator_app", SCRIPT)
RESTORE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RESTORE)


class SimulatorArtifactTests(unittest.TestCase):
    def test_selects_the_latest_matching_successful_mobile_job_on_main(self):
        def artifact(identity, **overrides):
            return {
                "id": identity, "name": "mobile-ios-app-key", "expired": False,
                "created_at": f"2026-12-02T10:00:{identity:02}Z",
                "workflow_run": {"id": identity, "head_branch": "main", "head_repository_id": 7},
                **overrides,
            }

        def workflow(identity, **overrides):
            return {"id": identity, "path": ".github/workflows/ios.yml", "event": "push",
                    "head_branch": "main", "conclusion": "success", **overrides}

        artifacts = [artifact(1), artifact(2), artifact(3, expired=True), artifact(4),
                     artifact(5, name="mobile-ios-app-other-key"), artifact(6),
                     artifact(7, workflow_run={"id": 7, "head_branch": "main", "head_repository_id": 99}),
                     artifact(8), artifact(9)]
        runs = [workflow(1), workflow(2), workflow(3), workflow(4, event="pull_request"),
                workflow(5), workflow(6, conclusion="failure"), workflow(7), workflow(8),
                workflow(9, path=".github/workflows/other.yml")]
        failed_mobile = {"jobs": [
            {"name": "native", "conclusion": "success"},
            {"name": "mobile-ios", "conclusion": "failure"},
            # A successful retry does not validate an artifact from a different attempt.
            {"name": "mobile-ios", "conclusion": "success",
             "started_at": "2026-12-02T10:10:00Z", "completed_at": "2026-12-02T10:20:00Z"},
        ]}
        passed_mobile = {"jobs": [
            {"name": "mobile-ios", "conclusion": "success",
             "started_at": "2026-12-02T09:50:00Z", "completed_at": "2026-12-02T10:00:10Z"},
        ]}
        with patch.object(RESTORE, "github_json", side_effect=[
            {"artifacts": artifacts}, {"workflow_runs": runs}, failed_mobile, passed_mobile,
        ]):
            self.assertEqual(RESTORE.latest_main_artifact("actions", 7, "mobile-ios-app-key")["id"], 6)

    def test_absent_key_reports_the_reason_for_full_build(self):
        with patch.object(RESTORE, "github_json", return_value={"artifacts": []}) as github:
            with self.assertRaisesRegex(ValueError, "No successful main mobile-ios job.*mobile-ios-app-missing"):
                RESTORE.latest_main_artifact("actions", 7, "mobile-ios-app-missing")
        github.assert_called_once_with("actions/artifacts", "--method", "GET", "-f", "name=mobile-ios-app-missing")

    def test_only_verified_artifact_bytes_can_be_installed(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            app = root / "Botto.app"
            app.mkdir()
            executable = app / "Botto"
            executable.write_text("example simulator executable\n")
            executable.chmod(0o755)
            archive = root / RESTORE.APP_ARCHIVE
            with tarfile.open(archive, "w:gz") as tar:
                tar.add(app, arcname=app.name)
            artifact = root / "artifact.zip"
            with ZipFile(artifact, "w") as zip_file:
                zip_file.write(archive, arcname=archive.name)
            payload = artifact.read_bytes()
            run = subprocess.run

            def run_command(arguments, **kwargs):
                if arguments[0] == "gh":
                    kwargs["stdout"].write(payload)
                elif arguments[0] == "codesign":
                    self.assertTrue(Path(arguments[-1], "Botto").is_file())
                else:
                    run(arguments, **kwargs)

            destination = root / "candidate" / app.name
            with patch.object(RESTORE.subprocess, "run", side_effect=run_command) as command:
                with self.assertRaisesRegex(ValueError, "artifact digest does not match"):
                    RESTORE.restore("actions", {"id": 1, "digest": "sha256:wrong"}, destination)
                self.assertEqual(command.call_count, 1)
                self.assertFalse(destination.exists())

                digest = f"sha256:{hashlib.sha256(payload).hexdigest()}"
                RESTORE.restore("actions", {"id": 1, "digest": digest}, destination)
                self.assertEqual((destination / "Botto").stat().st_mode & 0o777, 0o755)
                self.assertEqual((destination / "Botto").read_text(), executable.read_text())
