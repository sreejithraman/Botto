import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import time
import unittest


ROOT = Path(__file__).resolve().parents[2]


class SimulatorSmokeTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.runner = Path(directory.name)
        self.evidence = self.runner / "mobile-smoke/iPhone"
        xcrun = self.runner / "xcrun"
        xcrun.write_text('''#!/bin/bash
set -euo pipefail
printf '%s\\n' "$*" >> "$RUNNER_TEMP/simulator-commands"
case "$2" in
  list)
    echo 'CoreSimulator diagnostic' >&2
    printf '{"devices":{"iOS":[{"name":"iPhone test","state":"Shutdown","udid":"owned-device","dataPath":"%s/sim-data"}]}}\\n' "$RUNNER_TEMP"
    ;;
  io) touch "$5" ;;
  addmedia)
    if [[ "${SMOKE_ADDMEDIA_FAILS:-}" == yes ]]; then exit 1; fi
    mkdir -p "$RUNNER_TEMP/sim-data/Media/DCIM/100APPLE"
    cp "${@:4}" "$RUNNER_TEMP/sim-data/Media/DCIM/100APPLE/"
    ;;
  shutdown)
    if [[ "$SMOKE_SHUTDOWN_ALREADY_FINISHED" == yes ]]; then
      echo 'Unable to shutdown device in current state: Shutdown' >&2
      exit 1
    fi
    ;;
esac
''')
        xcrun.chmod(0o755)
        maestro = self.runner / "maestro"
        maestro.write_text('''#!/bin/bash
printf 'maestro %s\\n' "${*: -1}" >> "$RUNNER_TEMP/simulator-commands"
if [[ "$*" == *attachments-photos.yaml* && "${SMOKE_ATTACHMENTS_FAIL:-}" == yes ]]; then
  if [[ "${SMOKE_ATTACHMENTS_HIERARCHY:-}" == yes ]]; then
    mkdir -p "$RUNNER_TEMP/mobile-smoke/iPhone/attachments/run/screen-hierarchy"
    echo '{}' > "$RUNNER_TEMP/mobile-smoke/iPhone/attachments/run/screen-hierarchy/failed.json"
  fi
  exit 1
fi
if [[ "$*" == *hierarchy* ]]; then echo '{"planted":"hierarchy"}'; exit 0; fi
if [[ "$SMOKE_MAESTRO_HANGS" != yes ]]; then exit 0; fi
echo 'Waiting for the planted selector'
exec /bin/sleep 60
''')
        maestro.chmod(0o755)
        (self.runner / "Botto.app").mkdir()
        # Stand-ins for macOS tools, so the tooling job can run this on Linux too.
        for name, script in (("codesign", 'printf "codesign %s\\n" "$*" >> "$RUNNER_TEMP/simulator-commands"\n'),
                             ("ditto", 'cp -R "$1" "$2"\n'),
                             ("expo", 'printf "expo %s\\n" "$1" >> "$RUNNER_TEMP/simulator-commands"\n'
                                      'touch "${@: -1}/main.jsbundle"\n')):
            tool = self.runner / name
            tool.write_text("#!/bin/bash\n" + script)
            tool.chmod(0o755)

    def run_smoke(self, *, hangs="no", shutdown_already_finished="no", smoke_seconds=5, timeout=12, **extra):
        self.smoke_deadline = int(time.time()) + smoke_seconds
        env = {
            **os.environ,
            **extra,
            "EXPO_CLI": str(self.runner / "expo"),
            "PATH": f"{self.runner}{os.pathsep}{os.environ['PATH']}",
            "RUNNER_TEMP": str(self.runner),
            "APP_PATH": str(self.runner / "Botto.app"),
            "MOBILE_SMOKE_DEADLINE": str(self.smoke_deadline),
            "SMOKE_MAESTRO_HANGS": hangs,
            "SMOKE_SHUTDOWN_ALREADY_FINISHED": shutdown_already_finished,
        }
        return subprocess.run(
            ["bash", "-euo", "pipefail", "-c",
             'source Mobile/scripts/ci-simulator-smoke.sh; (run_demo_smoke iPhone)'],
            cwd=ROOT, env=env, capture_output=True, text=True, timeout=timeout,
        )

    def test_maestro_hang_releases_the_runner_and_retains_evidence(self):
        result = self.run_smoke(hangs="yes")
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone maestro failed (exit 124)", markers)
        self.assertIn("iPhone maestro failed (exit 124)", result.stdout)
        self.assertIn("Waiting for the planted selector", (self.evidence / "maestro.log").read_text())
        self.assertTrue((self.evidence / "failure-screen.png").is_file())
        commands = (self.runner / "simulator-commands").read_text().splitlines()
        self.assertEqual(commands[-2:], [
            "simctl terminate owned-device dev.mobile.maestro-driver-iosUITests.xctrunner",
            "simctl shutdown owned-device",
        ])

    def test_device_discovery_keeps_diagnostics_and_accepts_already_shutdown_device(self):
        result = self.run_smoke(shutdown_already_finished="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("CoreSimulator diagnostic", (self.evidence / "devices.log").read_text())
        self.assertIn("iPhone shutdown confirmed for owned-device", result.stdout)

    def delay_watchdog_start(self, seconds, *, only_for=""):
        shim = self.runner / "python3"
        shim.write_text(f'''#!/bin/bash
if [[ "$1" == scripts/dev-process.py && "$*" == *"{only_for}"* ]]; then /bin/sleep {seconds}; fi
exec {shutil.which("python3")} "$@"
''')
        shim.chmod(0o755)

    def test_slow_watchdog_start_counts_against_the_phase_deadline(self):
        self.delay_watchdog_start(6)
        result = self.run_smoke(smoke_seconds=4, timeout=30)
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        self.assertIn("iPhone devices failed (exit 124)", (self.evidence / "phases.log").read_text())
        self.assertIn("foreground deadline passed before the command started",
                      (self.evidence / "devices.log").read_text())
        self.assertFalse((self.runner / "simulator-commands").exists())

    def test_slow_watchdog_start_during_cleanup_still_shuts_down_a_passing_smoke(self):
        # Cleanup limits run from the watchdog's own start; the job ceiling bounds a stall there.
        self.delay_watchdog_start(21, only_for="simctl shutdown")
        result = self.run_smoke(smoke_seconds=60, timeout=40)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("iPhone shutdown completed", (self.evidence / "phases.log").read_text())
        self.assertIn("simctl shutdown owned-device", (self.runner / "simulator-commands").read_text())

    def commands(self):
        return (self.runner / "simulator-commands").read_text().splitlines()

    def test_attachment_smoke_seeds_photos_after_install_and_runs_the_photos_flow(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone DCIM gained 2 PNG files over its baseline of 0", markers)
        self.assertIn("iPhone attachment-maestro completed", markers)
        self.assertIn("attachment smoke added", markers)
        commands = self.commands()
        order = [next(i for i, c in enumerate(commands) if c.startswith(prefix))
                 for prefix in ("simctl install owned-device " + str(self.runner / "Botto.app"), "simctl addmedia",
                                "maestro Mobile/.maestro/demo-smoke.yaml", "expo export:embed", "codesign --force",
                                "simctl install owned-device " + str(self.runner / "mobile-attachments/Botto.app"),
                                "maestro Mobile/.maestro/space/attachments-photos.yaml", "simctl shutdown")]
        self.assertEqual(order, sorted(order), commands)
        self.assertTrue((self.runner / "mobile-attachments/Botto.app/main.jsbundle").is_file())

    def test_attachment_failure_keeps_photos_evidence_and_fails_the_smoke(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ATTACHMENTS_FAIL="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone attachment-maestro failed (exit 1)", markers)
        self.assertIn("iPhone attachment-failure-screenshot completed", markers)
        self.assertIn('"planted":"hierarchy"', (self.evidence / "attachments/failure-hierarchy.txt").read_text())
        self.assertTrue((self.evidence / "failure-screen.png").is_file())
        self.assertIn("simctl shutdown owned-device", self.commands())

    def test_photo_import_that_never_lands_fails_after_one_retry(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ADDMEDIA_FAILS="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("DCIM gained 0 of the 2 seeded photos after two addmedia attempts", result.stdout)
        self.assertEqual(sum(c.startswith("simctl addmedia") for c in self.commands()), 2)
        self.assertNotIn("maestro Mobile/.maestro/demo-smoke.yaml", self.commands())

    def test_attachment_failure_with_a_hierarchy_skips_the_extra_evidence(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ATTACHMENTS_FAIL="yes", SMOKE_ATTACHMENTS_HIERARCHY="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone attachment-maestro failed (exit 1)", markers)
        self.assertNotIn("attachment-failure", markers)

    def test_cleanup_phases_share_one_deadline_and_evidence_phases_end_past_the_cutoff(self):
        calls = self.runner / "watchdog-calls"
        shim = self.runner / "python3"
        shim.write_text(f'''#!/bin/bash
if [[ "$1" == scripts/dev-process.py ]]; then printf '%s\\n' "$*" >> "{calls}"; fi
exec {shutil.which("python3")} "$@"
''')
        shim.chmod(0o755)
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ATTACHMENTS_FAIL="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        lines = calls.read_text().splitlines()
        def watchdog_args(subcommand):
            line = next(line for line in lines if subcommand in line)
            return line.split(" -- ", 1)[0].split()
        for evidence in ("attachments-failure-evidence.yaml", "hierarchy --no-reinstall-driver"):
            args = watchdog_args(evidence)
            self.assertIn("--timeout", args, evidence)
            self.assertEqual(args[args.index("--deadline") + 1], str(self.smoke_deadline + 90), evidence)
        deadlines = set()
        for cleanup in ("simctl io owned-device screenshot", "simctl terminate", "simctl shutdown"):
            args = watchdog_args(cleanup)
            self.assertIn("--timeout", args, cleanup)
            deadlines.add(args[args.index("--deadline") + 1])
        self.assertEqual(len(deadlines), 1, lines)
        self.assertLessEqual(int(deadlines.pop()) - time.time(), 180)
