from datetime import datetime
import os
from pathlib import Path
import shlex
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
    state=Shutdown
    if [[ "$SMOKE_SHUTDOWN_UNCONFIRMED" == yes && -f "$RUNNER_TEMP/booted" ]]; then state=Booted; fi
    ipad_state=$state
    if [[ -f "$RUNNER_TEMP/ipad-shutdown-timed-out" && ! -f "$RUNNER_TEMP/ipad-shutdown-requested" ]]; then
      ipad_state=Booted
    elif [[ "${SMOKE_DELAYED_IPAD_SHUTDOWN:-}" == yes && -f "$RUNNER_TEMP/ipad-shutdown-requested" && ! -f "$RUNNER_TEMP/ipad-polled" ]]; then
      ipad_state=Booted
      touch "$RUNNER_TEMP/ipad-polled"
    fi
    printf '{"devices":{"iOS":[{"name":"iPhone test","state":"%s","udid":"owned-device","dataPath":"%s/sim-data"},{"name":"iPad test","state":"%s","udid":"owned-ipad"}]}}\\n' "$state" "$RUNNER_TEMP" "$ipad_state"
    ;;
  boot)
    if [[ "${SMOKE_SETUP_FAILURE:-}" == boot && ! -f "$RUNNER_TEMP/setup-failed" ]]; then
      touch "$RUNNER_TEMP/setup-failed"
      exit 124
    fi
    touch "$RUNNER_TEMP/booted"
    ;;
  io) touch "$5" ;;
  bootstatus|install)
    if [[ "$2" == install && "$4" == */mobile-attachments/Botto.app && "${SMOKE_ATTACHMENT_INVALID_APP:-}" == yes ]]; then
      echo 'Invalid app bundle' >&2
      exit 1
    fi
    if [[ "$2" == "${SMOKE_SETUP_FAILURE:-}" ]]; then
      if [[ ! -f "$RUNNER_TEMP/setup-failed" || "${SMOKE_SETUP_FAILS_TWICE:-}" == yes ]]; then
        touch "$RUNNER_TEMP/setup-failed"
        echo "planted $2 failure" >&2
        exit "${SMOKE_SETUP_EXIT:-124}"
      fi
    fi
    ;;
  shutdown)
    if [[ "${SMOKE_IPAD_SHUTDOWN_TIMEOUT:-}" == yes && "$3" == owned-ipad && ! -f "$RUNNER_TEMP/ipad-shutdown-timed-out" ]]; then
      touch "$RUNNER_TEMP/ipad-shutdown-timed-out"
      exit 124
    fi
    if [[ "$3" == owned-ipad && ( "${SMOKE_DELAYED_IPAD_SHUTDOWN:-}" == yes || "${SMOKE_IPAD_SHUTDOWN_TIMEOUT:-}" == yes ) ]]; then
      if [[ -n "${SMOKE_IPAD_SHUTDOWN_DELAY:-}" && ! -f "$RUNNER_TEMP/ipad-shutdown-requested" ]]; then
        /bin/sleep "$SMOKE_IPAD_SHUTDOWN_DELAY"
      fi
      touch "$RUNNER_TEMP/ipad-shutdown-requested"
    fi
    if [[ "$SMOKE_SHUTDOWN_UNCONFIRMED" == yes ]]; then exit 124; fi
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
printf 'maestro %s\\n' "$*" >> "$RUNNER_TEMP/simulator-commands"
if [[ "$*" == *"${SMOKE_DRIVER_TIMEOUT_FLOW:-no-flow-selected}"* ]]; then
  if [[ ! -f "$RUNNER_TEMP/driver-startup-failed" || "${SMOKE_DRIVER_TIMEOUT_TWICE:-}" == yes ]]; then
    touch "$RUNNER_TEMP/driver-startup-failed"
    if [[ "${SMOKE_FLOW_STARTED:-}" == yes ]]; then echo 'Waiting for flows to complete...'; fi
    cat >&2 <<'TRACE'
xcuitest.installer.LocalXCTestInstaller$IOSDriverTimeoutException: iOS driver not ready in time
TRACE
    if [[ "${SMOKE_DRIVER_TIMEOUT_OUTSIDE_SESSION:-}" == yes ]]; then exit 1; fi
    cat >&2 <<'TRACE'
    at maestro.cli.session.MaestroSessionManager.createIOS(MaestroSessionManager.kt:446)
    at maestro.cli.command.TestCommand.runShardSuite(TestCommand.kt:477)
TRACE
    exit 1
  fi
  echo 'Waiting for flows to complete...'
fi
if [[ "$*" == *attachments-photos.yaml* && "${SMOKE_ATTACHMENTS_FAIL:-}" == yes ]]; then
  if [[ "${SMOKE_ATTACHMENTS_HIERARCHY:-}" == yes ]]; then
    mkdir -p "$RUNNER_TEMP/mobile-smoke/iPhone/attachments/run/screen-hierarchy"
    echo '{}' > "$RUNNER_TEMP/mobile-smoke/iPhone/attachments/run/screen-hierarchy/failed.json"
  fi
  exit 1
fi
if [[ "$*" == *hierarchy* ]]; then echo '{"planted":"hierarchy"}'; exit 0; fi
if [[ "$SMOKE_MAESTRO_FAIL" == yes ]]; then exit 23; fi
if [[ "$SMOKE_MAESTRO_HANGS" != yes ]]; then exit 0; fi
echo 'Waiting for the planted selector'
exec /bin/sleep 60
''')
        maestro.chmod(0o755)
        (self.runner / "Botto.app").mkdir()
        # Stand-ins for macOS tools, so the tooling job can run this on Linux too.
        for name, script in (("codesign", 'printf "codesign %s\\n" "$*" >> "$RUNNER_TEMP/simulator-commands"\n'),
                             ("ditto", 'cp -R "$1" "$2"\n'),
                             ("expo", 'printf "expo %s %s\\n" "$1" "${EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE:-}" >> "$RUNNER_TEMP/simulator-commands"\n'
                                      'touch "${@: -1}/main.jsbundle"\n')):
            tool = self.runner / name
            tool.write_text("#!/bin/bash\n" + script)
            tool.chmod(0o755)

    def run_smoke(self, *, family="iPhone", hangs="no", shutdown_already_finished="no",
                  smoke_seconds=5, timeout=12, **extra):
        self.smoke_deadline = int(time.time()) + smoke_seconds
        env = {
            **os.environ,
            "EXPO_CLI": str(self.runner / "expo"),
            "PATH": f"{self.runner}{os.pathsep}{os.environ['PATH']}",
            "RUNNER_TEMP": str(self.runner),
            "APP_PATH": str(self.runner / "Botto.app"),
            "MOBILE_SMOKE_DEADLINE": str(self.smoke_deadline),
            "SMOKE_MAESTRO_HANGS": hangs,
            "SMOKE_MAESTRO_FAIL": "no",
            "SMOKE_SHUTDOWN_ALREADY_FINISHED": shutdown_already_finished,
            "SMOKE_SHUTDOWN_UNCONFIRMED": "no",
            **extra,
        }
        return subprocess.run(
            ["bash", "-euo", "pipefail", "-c",
             'source Mobile/scripts/ci-simulator-smoke.sh; (run_demo_smoke "$1")', '_', family],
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
        self.assertEqual(sum("demo-smoke.yaml" in command for command in commands), 1)
        self.assertEqual(commands[-2:], [
            "simctl terminate owned-device dev.mobile.maestro-driver-iosUITests.xctrunner",
            "simctl shutdown owned-device",
        ])

    def test_maestro_retries_a_driver_startup_timeout_on_the_same_simulator(self):
        result = self.run_smoke(smoke_seconds=60, SMOKE_DRIVER_TIMEOUT_FLOW="demo-smoke.yaml")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        attempts = [c for c in self.commands() if c.endswith("demo-smoke.yaml")]
        self.assertEqual(len(attempts), 2)
        for attempt in attempts:
            self.assertIn("maestro --device owned-device test ", attempt)
        self.assertIn("--reinstall-driver", attempts[1].split())
        self.assertIn("IOSDriverTimeoutException", (self.evidence / "maestro.log").read_text())
        self.assertIn("Waiting for flows to complete...", (self.evidence / "maestro-retry.log").read_text())

    def test_maestro_does_not_retry_a_driver_error_after_flow_start(self):
        result = self.run_smoke(smoke_seconds=60, SMOKE_DRIVER_TIMEOUT_FLOW="demo-smoke.yaml",
                                SMOKE_FLOW_STARTED="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(sum(c.endswith("demo-smoke.yaml") for c in self.commands()), 1)
        self.assertFalse((self.evidence / "maestro-retry.log").exists())

    def test_maestro_leaves_other_driver_errors_red(self):
        result = self.run_smoke(smoke_seconds=60, SMOKE_DRIVER_TIMEOUT_FLOW="demo-smoke.yaml",
                                SMOKE_DRIVER_TIMEOUT_OUTSIDE_SESSION="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(sum(c.endswith("demo-smoke.yaml") for c in self.commands()), 1)
        self.assertFalse((self.evidence / "maestro-retry.log").exists())

    def test_ipad_maestro_propagates_a_second_driver_startup_timeout(self):
        result = self.run_smoke(family="iPad", smoke_seconds=60, SMOKE_DRIVER_TIMEOUT_FLOW="demo-smoke.yaml",
                                SMOKE_DRIVER_TIMEOUT_TWICE="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        attempts = [c for c in self.commands() if c.endswith("demo-smoke.yaml")]
        self.assertEqual(len(attempts), 2)
        self.assertTrue(all("--device owned-ipad" in cmd for cmd in attempts))
        self.assertIn("--reinstall-driver", attempts[1].split())
        self.assertIn("iPad maestro-retry failed (exit 1)", result.stdout)

    def test_photos_smoke_reinstalls_the_driver_only_on_retry(self):
        result = self.run_smoke(smoke_seconds=60, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_DRIVER_TIMEOUT_FLOW="attachments-photos.yaml")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        attempts = [c for c in self.commands() if c.endswith("attachments-photos.yaml")]
        self.assertEqual(len(attempts), 2)
        for attempt in attempts:
            self.assertIn("maestro --device owned-device test ", attempt)
        self.assertIn("--no-reinstall-driver", attempts[0].split())
        self.assertIn("--reinstall-driver", attempts[1].split())
        self.assertNotIn("--no-reinstall-driver", attempts[1].split())
        self.assertIn("IOSDriverTimeoutException", (self.evidence / "attachment-maestro.log").read_text())
        retry_log = self.evidence / "attachment-maestro-retry.log"
        self.assertIn("Waiting for flows to complete...", retry_log.read_text())

    def test_device_discovery_keeps_diagnostics_and_accepts_already_shutdown_device(self):
        result = self.run_smoke(shutdown_already_finished="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("CoreSimulator diagnostic", (self.evidence / "devices.log").read_text())
        self.assertIn("iPhone shutdown confirmed for owned-device", result.stdout)

    def test_unconfirmed_shutdown_warns_after_a_passing_smoke(self):
        result = self.run_smoke(SMOKE_SHUTDOWN_UNCONFIRMED="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("::warning::simulator shutdown could not be confirmed for owned-device", result.stdout)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone shutdown started (limit 60s)", markers)
        self.assertIn("iPhone shutdown-retry started (limit 30s)", markers)

    def test_unconfirmed_shutdown_preserves_a_failing_smoke_status(self):
        result = self.run_smoke(SMOKE_MAESTRO_FAIL="yes", SMOKE_SHUTDOWN_UNCONFIRMED="yes")
        self.assertEqual(result.returncode, 23, result.stdout + result.stderr)
        self.assertIn("iPhone simulator shutdown could not be confirmed for owned-device", result.stdout)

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

    def test_slow_watchdog_start_during_cleanup_can_still_confirm_shutdown(self):
        # The 10-second shutdown-state limit starts after the watchdog starts.
        self.delay_watchdog_start(11, only_for="shutdown-state.json")
        result = self.run_smoke(shutdown_already_finished="yes", smoke_seconds=60, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("iPhone shutdown confirmed for owned-device", result.stdout)

    def commands(self):
        return (self.runner / "simulator-commands").read_text().splitlines()

    def log_watchdog_calls(self):
        calls = self.runner / "watchdog-calls"
        shim = self.runner / "python3"
        shim.write_text(f'''#!/bin/bash
if [[ "$1" == scripts/dev-process.py ]]; then printf '%s\\n' "$*" >> "{calls}"; fi
exec {shutil.which("python3")} "$@"
''')
        shim.chmod(0o755)
        return calls

    def test_demo_smoke_allocates_phase_time_by_family(self):
        iphone = self.run_smoke(smoke_seconds=1800)
        self.assertEqual(iphone.returncode, 0, iphone.stdout + iphone.stderr)
        iphone_markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone bootstatus started (limit 300s)", iphone_markers)
        self.assertIn("iPhone install started (limit 420s)", iphone_markers)
        self.assertIn("iPhone maestro started (limit 720s)", iphone_markers)

        ipad = self.run_smoke(family="iPad", smoke_seconds=1800, RUN_ATTACHMENT_SMOKE="true")
        self.assertEqual(ipad.returncode, 0, ipad.stdout + ipad.stderr)
        ipad_markers = (self.runner / "mobile-smoke/iPad/phases.log").read_text()
        self.assertIn("iPad bootstatus started (limit 300s)", ipad_markers)
        self.assertIn("iPad install started (limit 600s)", ipad_markers)
        self.assertIn("iPad maestro started (limit 720s)", ipad_markers)
        self.assertNotIn("iPad attachment-", ipad_markers)

    def test_ipad_bootstatus_timeout_reboots_once_before_running_maestro(self):
        result = self.run_smoke(family="iPad", smoke_seconds=1800, SMOKE_SETUP_FAILURE="bootstatus")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        evidence = self.runner / "mobile-smoke/iPad"
        self.assertIn("planted bootstatus failure", (evidence / "bootstatus.log").read_text())
        self.assertTrue((evidence / "bootstatus-retry.log").is_file())
        self.assertIn("iPad bootstatus-retry started (limit 600s)", result.stdout)
        self.assertEqual(self.commands()[1:8], [
            "simctl boot owned-ipad",
            "simctl bootstatus owned-ipad -b",
            "simctl shutdown owned-ipad",
            "simctl list devices available -j",
            "simctl boot owned-ipad",
            "simctl bootstatus owned-ipad -b",
            f"simctl install owned-ipad {self.runner / 'Botto.app'}",
        ])
        self.assertEqual(sum("demo-smoke.yaml" in command for command in self.commands()), 1)

    def test_ipad_recovery_waits_for_its_own_shutdown_after_simctl_returns(self):
        calls = self.log_watchdog_calls()
        result = self.run_smoke(family="iPad", smoke_seconds=1800, SMOKE_SETUP_FAILURE="bootstatus",
                                SMOKE_DELAYED_IPAD_SHUTDOWN="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        commands = self.commands()
        shutdown = commands.index("simctl shutdown owned-ipad")
        self.assertEqual(commands[shutdown + 1:shutdown + 4], [
            "simctl list devices available -j",
            "simctl list devices available -j",
            "simctl boot owned-ipad",
        ])
        evidence = self.runner / "mobile-smoke/iPad"
        first = (evidence / "setup-retry-shutdown-state-1.json").read_text()
        second = (evidence / "setup-retry-shutdown-state-2.json").read_text()
        self.assertIn('"state":"Booted","udid":"owned-ipad"', first)
        self.assertIn('"state":"Shutdown","udid":"owned-ipad"', second)
        polls = [line.split() for line in calls.read_text().splitlines() if "setup-retry-shutdown-state-" in line]
        deadlines = [int(args[args.index("--deadline") + 1]) for args in polls]
        self.assertEqual(len(deadlines), 2)
        first_poll = next(line for line in (evidence / "phases.log").read_text().splitlines()
                          if "setup-retry-shutdown-state-1 started" in line)
        first_poll_time = datetime.fromisoformat(first_poll.split()[0]).timestamp()
        self.assertLessEqual(max(deadlines) - first_poll_time, 45)

    def test_ipad_recovery_reissues_a_timed_out_shutdown_before_polling(self):
        calls = self.log_watchdog_calls()
        result = self.run_smoke(family="iPad", smoke_seconds=60, SMOKE_SETUP_FAILURE="bootstatus",
                                SMOKE_DELAYED_IPAD_SHUTDOWN="yes", SMOKE_IPAD_SHUTDOWN_TIMEOUT="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        commands = self.commands()
        shutdown = commands.index("simctl shutdown owned-ipad")
        self.assertEqual(commands[shutdown:shutdown + 5], [
            "simctl shutdown owned-ipad",
            "simctl shutdown owned-ipad",
            "simctl list devices available -j",
            "simctl list devices available -j",
            "simctl boot owned-ipad",
        ])
        evidence = self.runner / "mobile-smoke/iPad"
        self.assertTrue((evidence / "setup-retry-shutdown.log").is_file())
        self.assertTrue((evidence / "setup-retry-shutdown-again.log").is_file())
        self.assertIn("iPad setup-retry-shutdown failed (exit 124)", result.stdout)
        self.assertIn("iPad setup-retry-shutdown-again completed", result.stdout)
        shutdown_calls = [line.split() for line in calls.read_text().splitlines() if "simctl shutdown owned-ipad" in line]
        reissue = shutdown_calls[1]
        reissue_deadline = int(reissue[reissue.index("--deadline") + 1])
        reissue_phase = next(line for line in (evidence / "phases.log").read_text().splitlines()
                             if "setup-retry-shutdown-again started" in line)
        reissue_start = datetime.fromisoformat(reissue_phase.split()[0]).timestamp()
        self.assertGreaterEqual(reissue_deadline - reissue_start, 40)
        self.assertLessEqual(reissue_deadline - reissue_start, 45)

    def test_ipad_recovery_confirms_shutdown_after_a_slow_reissue_within_the_smoke_deadline(self):
        result = self.run_smoke(family="iPad", smoke_seconds=13, timeout=20, SMOKE_SETUP_FAILURE="bootstatus",
                                SMOKE_IPAD_SHUTDOWN_TIMEOUT="yes", SMOKE_IPAD_SHUTDOWN_DELAY="8")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        commands = self.commands()
        shutdown = commands.index("simctl shutdown owned-ipad")
        self.assertEqual(commands[shutdown:shutdown + 4], [
            "simctl shutdown owned-ipad",
            "simctl shutdown owned-ipad",
            "simctl list devices available -j",
            "simctl boot owned-ipad",
        ])

    def test_second_install_timeout_fails_before_maestro(self):
        result = self.run_smoke(family="iPad", smoke_seconds=60, SMOKE_SETUP_FAILURE="install",
                                SMOKE_SETUP_FAILS_TWICE="yes")
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        self.assertIn("iPad install-retry failed (exit 124)", result.stdout)
        self.assertEqual(self.commands().count("simctl boot owned-ipad"), 2)
        self.assertFalse(any(command.startswith("maestro ") for command in self.commands()))

    def test_boot_timeout_retries_when_the_simulator_is_already_shutdown(self):
        result = self.run_smoke(family="iPad", smoke_seconds=60, SMOKE_SETUP_FAILURE="boot",
                                shutdown_already_finished="yes")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.commands()[1:5], [
            "simctl boot owned-ipad",
            "simctl shutdown owned-ipad",
            "simctl list devices available -j",
            "simctl boot owned-ipad",
        ])

    def test_setup_timeout_does_not_reboot_a_simulator_that_is_still_booted(self):
        calls = self.log_watchdog_calls()
        result = self.run_smoke(family="iPad", smoke_seconds=7, timeout=16, SMOKE_SETUP_FAILURE="bootstatus",
                                SMOKE_SHUTDOWN_UNCONFIRMED="yes")
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        self.assertIn("iPad setup-retry-shutdown-state-1 completed", result.stdout)
        self.assertIn("iPad recovery shutdown could not be confirmed for owned-ipad", result.stdout)
        self.assertEqual(self.commands().count("simctl boot owned-ipad"), 1)
        self.assertFalse(any("demo-smoke.yaml" in command for command in self.commands()))
        for line in calls.read_text().splitlines():
            if "setup-retry-shutdown-state-" in line:
                args = line.split()
                self.assertLessEqual(int(args[args.index("--deadline") + 1]), self.smoke_deadline)

    def test_other_setup_error_fails_without_rebooting(self):
        result = self.run_smoke(family="iPad", smoke_seconds=60, SMOKE_SETUP_FAILURE="install",
                                SMOKE_SETUP_EXIT="17")
        self.assertEqual(result.returncode, 17, result.stdout + result.stderr)
        self.assertEqual(self.commands().count("simctl boot owned-ipad"), 1)
        self.assertFalse(any(command.startswith("maestro ") for command in self.commands()))

    def refuse_attachment_exec(self):
        # Run the real watchdog with a pre-exec failure in its forked child.
        (self.runner / "refuse-exec.py").write_text('''import errno
import os
import runpy
import sys
from unittest.mock import patch

with patch("os.execvp", side_effect=PermissionError(errno.EPERM, os.strerror(errno.EPERM))):
    runpy.run_path(sys.argv.pop(1), run_name="__main__")
''')
        python = shlex.quote(shutil.which("python3"))
        shim = self.runner / "python3"
        shim.write_text(f'''#!/bin/bash
if [[ "$1" == scripts/dev-process.py && "$*" == *" simctl install "*"/mobile-attachments/Botto.app" ]]; then
  if [[ ! -f "$RUNNER_TEMP/exec-refused" || "${{SMOKE_REFUSE_TWICE:-}}" == yes ]]; then
    touch "$RUNNER_TEMP/exec-refused"
    exec {python} "$RUNNER_TEMP/refuse-exec.py" "$@"
  fi
fi
exec {python} "$@"
''')
        shim.chmod(0o755)

    def test_attachment_install_retries_the_host_refusal_before_the_flow(self):
        self.refuse_attachment_exec()
        result = self.run_smoke(smoke_seconds=60, RUN_ATTACHMENT_SMOKE="true")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("refused: Operation not permitted", (self.evidence / "attachment-install.log").read_text())
        self.assertIn("iPhone attachment-install-retry completed", result.stdout)
        self.assertEqual(sum("attachments-photos.yaml" in command for command in self.commands()), 1)

    def test_second_attachment_install_refusal_fails_before_the_flow(self):
        self.refuse_attachment_exec()
        result = self.run_smoke(smoke_seconds=60, RUN_ATTACHMENT_SMOKE="true", SMOKE_REFUSE_TWICE="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("iPhone attachment-install-retry failed (exit 1)", result.stdout)
        self.assertFalse(any("attachments-photos.yaml" in command for command in self.commands()))

    def test_attachment_install_rejects_another_error_without_retrying(self):
        result = self.run_smoke(smoke_seconds=60, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ATTACHMENT_INVALID_APP="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertNotIn("attachment-install-retry", result.stdout)
        self.assertFalse(any("attachments-photos.yaml" in command for command in self.commands()))

    def test_attachment_smoke_embeds_the_photo_fixture_and_runs_the_photos_flow(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertNotIn("addmedia", markers)
        self.assertFalse([c for c in self.commands() if "addmedia" in c])
        self.assertIn("iPhone attachment-maestro completed", markers)
        self.assertIn("attachment smoke added", markers)
        commands = self.commands()
        order = [next(i for i, c in enumerate(commands) if needle in c)
                 for needle in ("simctl install owned-device " + str(self.runner / "Botto.app"),
                                "Mobile/.maestro/demo-smoke.yaml", "expo export:embed photos", "codesign --force",
                                "simctl install owned-device " + str(self.runner / "mobile-attachments/Botto.app"),
                                "Mobile/.maestro/space/attachments-photos.yaml", "simctl shutdown")]
        self.assertEqual(order, sorted(order), commands)
        self.assertIn("--no-reinstall-driver", commands[order[-2]])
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

    def test_attachment_failure_with_a_hierarchy_skips_the_extra_evidence(self):
        result = self.run_smoke(smoke_seconds=60, timeout=40, RUN_ATTACHMENT_SMOKE="true",
                                SMOKE_ATTACHMENTS_FAIL="yes", SMOKE_ATTACHMENTS_HIERARCHY="yes")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        markers = (self.evidence / "phases.log").read_text()
        self.assertIn("iPhone attachment-maestro failed (exit 1)", markers)
        self.assertNotIn("attachment-failure", markers)

    def test_cleanup_phases_share_one_deadline_and_evidence_phases_end_past_the_cutoff(self):
        calls = self.log_watchdog_calls()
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
