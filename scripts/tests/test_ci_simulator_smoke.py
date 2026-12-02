import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
import unittest


ROOT = Path(__file__).resolve().parents[2]


class SimulatorSmokeTests(unittest.TestCase):
    def test_maestro_hang_releases_the_runner_and_retains_evidence(self):
        with TemporaryDirectory() as directory:
            runner = Path(directory)
            xcrun = runner / "xcrun"
            xcrun.write_text('''#!/bin/bash
set -euo pipefail
printf '%s\\n' "$*" >> "$RUNNER_TEMP/simulator-commands"
case "$2" in
  list) printf '%s\\n' '{"devices":{"iOS":[{"name":"iPhone test","state":"Shutdown","udid":"owned-device"}]}}' ;;
  io) touch "$5" ;;
esac
''')
            xcrun.chmod(0o755)
            maestro = runner / "maestro"
            maestro.write_text('''#!/bin/bash
echo 'Waiting for the planted selector'
exec /bin/sleep 60
''')
            maestro.chmod(0o755)
            env = {
                **os.environ,
                "PATH": f"{runner}{os.pathsep}{os.environ['PATH']}",
                "RUNNER_TEMP": directory,
                "APP_PATH": str(runner / "Botto.app"),
                "MOBILE_SMOKE_DEADLINE": str(int(time.time()) + 5),
            }
            result = subprocess.run(
                ["bash", "-euo", "pipefail", "-c",
                 'source Mobile/scripts/ci-simulator-smoke.sh; (run_demo_smoke iPhone)'],
                cwd=ROOT, env=env, capture_output=True, text=True, timeout=12,
            )
            self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
            evidence = runner / "mobile-smoke/iPhone"
            markers = (evidence / "phases.log").read_text()
            self.assertIn("iPhone maestro failed (exit 124)", markers)
            self.assertIn("iPhone maestro failed (exit 124)", result.stdout)
            self.assertIn("Waiting for the planted selector", (evidence / "maestro.log").read_text())
            self.assertTrue((evidence / "failure-screen.png").is_file())
            commands = (runner / "simulator-commands").read_text().splitlines()
            self.assertEqual(commands[-2:], [
                "simctl terminate owned-device dev.mobile.maestro-driver-iosUITests.xctrunner",
                "simctl shutdown owned-device",
            ])
