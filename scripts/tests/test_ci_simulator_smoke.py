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
    printf '%s\\n' '{"devices":{"iOS":[{"name":"iPhone test","state":"Shutdown","udid":"owned-device"}]}}'
    ;;
  io) touch "$5" ;;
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
if [[ "$SMOKE_MAESTRO_HANGS" != yes ]]; then exit 0; fi
echo 'Waiting for the planted selector'
exec /bin/sleep 60
''')
        maestro.chmod(0o755)

    def run_smoke(self, *, hangs="no", shutdown_already_finished="no", smoke_seconds=5):
        env = {
            **os.environ,
            "PATH": f"{self.runner}{os.pathsep}{os.environ['PATH']}",
            "RUNNER_TEMP": str(self.runner),
            "APP_PATH": str(self.runner / "Botto.app"),
            "MOBILE_SMOKE_DEADLINE": str(int(time.time()) + smoke_seconds),
            "SMOKE_MAESTRO_HANGS": hangs,
            "SMOKE_SHUTDOWN_ALREADY_FINISHED": shutdown_already_finished,
        }
        return subprocess.run(
            ["bash", "-euo", "pipefail", "-c",
             'source Mobile/scripts/ci-simulator-smoke.sh; (run_demo_smoke iPhone)'],
            cwd=ROOT, env=env, capture_output=True, text=True, timeout=12,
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

    def test_slow_watchdog_start_counts_against_the_phase_deadline(self):
        real_python = shutil.which("python3")
        shim = self.runner / "python3"
        shim.write_text(f'''#!/bin/bash
if [[ "$1" == scripts/dev-process.py ]]; then /bin/sleep 3; fi
exec {real_python} "$@"
''')
        shim.chmod(0o755)
        started = time.monotonic()
        result = self.run_smoke(smoke_seconds=2)
        self.assertLess(time.monotonic() - started, 6, result.stdout + result.stderr)
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        self.assertIn("iPhone devices failed (exit 124)", (self.evidence / "phases.log").read_text())
        self.assertIn("foreground deadline passed before the command started",
                      (self.evidence / "devices.log").read_text())
        self.assertFalse((self.runner / "simulator-commands").exists())
