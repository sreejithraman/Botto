import importlib.util
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock


CLI = Path(__file__).resolve().parents[1] / 'dev-process.py'


class ForegroundProcessTests(unittest.TestCase):
    def test_group_permission_failure_stays_unconfirmed_for_live_or_unreadable_members(self):
        spec = importlib.util.spec_from_file_location('dev_process_group_control', CLI)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        for listing in ('45678 Z\n45678 S\n', '', 'unexpected output'):
            with self.subTest(listing=listing):
                child = mock.Mock(pid=45678, returncode=None)
                def snapshot(*args, **kwargs):
                    self.assertIsNone(child.returncode, 'group anchor was reaped before inspection')
                    return subprocess.CompletedProcess(args, 0, listing, '')
                def reap(*args, **kwargs):
                    child.returncode = -15
                child.wait.side_effect = reap
                with mock.patch.object(module.os, 'killpg', side_effect=PermissionError), \
                        mock.patch.object(module.subprocess, 'run', side_effect=snapshot):
                    warnings = module.stop_child(child, 0)
                self.assertEqual(len(warnings), 2)
                self.assertTrue(all('delivery unconfirmed' in warning for warning in warnings))

    def test_exited_owned_group_does_not_report_unconfirmed_delivery(self):
        spec = importlib.util.spec_from_file_location('dev_process_zombie_control', CLI)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], start_new_session=True)
        try:
            warnings = module.stop_child(child, 0.1)
            self.assertIsNotNone(child.returncode)
            self.assertEqual(warnings, [])
        finally:
            if child.returncode is None:
                child.kill()
                child.wait(timeout=5)

    def test_run_streams_output_and_preserves_native_exit_status(self):
        source = 'import sys; print("native stdout"); print("native stderr", file=sys.stderr); sys.exit(int(sys.argv[1]))'
        for status in (0, 65):
            with self.subTest(status=status):
                result = subprocess.run([sys.executable, str(CLI), 'run', '--',
                                         sys.executable, '-c', source, str(status)],
                                        capture_output=True, text=True, timeout=5)
                self.assertEqual(result.returncode, status)
                self.assertEqual(result.stdout, 'native stdout\n')
                self.assertEqual(result.stderr, 'native stderr\n')

    def test_run_preserves_signal_exit_status(self):
        result = subprocess.run([sys.executable, str(CLI), 'run', '--', sys.executable,
                                 '-c', 'import os, signal; os.kill(os.getpid(), signal.SIGTERM)'],
                                capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 143, result.stderr)

    def test_deadline_stops_the_owned_process_and_returns_timeout_status(self):
        result = subprocess.run([sys.executable, str(CLI), 'run', '--timeout', '0.3', '--grace', '0.1', '--',
                                 sys.executable, '-c', 'import time; time.sleep(60)'],
                                capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 124, result.stderr)
        self.assertIn('foreground command exceeded its 0.3s deadline', result.stderr)

    def test_deadline_stops_a_child_blocked_before_exec(self):
        source = """
import os
import runpy
import signal
import subprocess
import sys
import time

script = sys.argv[1]
original_popen = subprocess.Popen

def blocking_popen(*args, **kwargs):
    def blocking_launch():
        print('child reached exec', flush=True)
        time.sleep(2.5)
    kwargs['preexec_fn'] = blocking_launch
    return original_popen(*args, **kwargs)

def blocking_exec(*args):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    print('child reached exec', flush=True)
    while True:
        time.sleep(60)

subprocess.Popen = blocking_popen
os.execvp = blocking_exec
sys.argv = [script, 'run', '--timeout', '0.5', '--grace', '0.1', '--', sys.executable, '-c', 'pass']
raise SystemExit(runpy.run_path(script)['main']())
"""
        started = time.monotonic()
        result = subprocess.run([sys.executable, '-c', source, str(CLI)],
                                capture_output=True, text=True, timeout=5)
        self.assertLess(time.monotonic() - started, 2.5, result.stdout + result.stderr)
        self.assertEqual(result.returncode, 124, result.stdout + result.stderr)
        self.assertIn('child reached exec', result.stdout)
        self.assertIn('foreground deadline armed (0.5s)', result.stderr)
        self.assertIn('foreground command exceeded its 0.5s deadline', result.stderr)

    def test_deadline_passed_before_python_started_fails_without_running_the_command(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'ran'
            started = time.monotonic()
            result = subprocess.run([sys.executable, str(CLI), 'run', '--deadline', str(time.time() - 1), '--',
                                     sys.executable, '-c', 'import pathlib, sys, time; '
                                     'pathlib.Path(sys.argv[1]).touch(); time.sleep(60)', str(marker)],
                                    capture_output=True, text=True, timeout=5)
            self.assertLess(time.monotonic() - started, 2, result.stderr)
            self.assertEqual(result.returncode, 124, result.stderr)
            self.assertIn('foreground deadline passed before the command started', result.stderr)
            self.assertFalse(marker.exists())

    def test_absolute_deadline_arms_only_the_time_that_remains(self):
        result = subprocess.run([sys.executable, str(CLI), 'run', '--deadline', str(time.time() + 30), '--',
                                 sys.executable, '-c', 'pass'],
                                capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)
        armed = re.search(r'foreground deadline armed \(([^)]+)s\)', result.stderr)
        self.assertIsNotNone(armed, result.stderr)
        self.assertGreater(float(armed.group(1)), 20)
        self.assertLess(float(armed.group(1)), 30)

    def test_timeout_and_deadline_together_stop_at_whichever_ends_first(self):
        for arguments, armed in ((['--timeout', '30', '--deadline', str(time.time() + 0.5)], None),
                                 (['--timeout', '0.3', '--deadline', str(time.time() + 30)], '0.3')):
            with self.subTest(arguments=arguments):
                started = time.monotonic()
                result = subprocess.run([sys.executable, str(CLI), 'run', *arguments, '--grace', '0.1', '--',
                                         sys.executable, '-c', 'import time; time.sleep(60)'],
                                        capture_output=True, text=True, timeout=10)
                self.assertLess(time.monotonic() - started, 5, result.stderr)
                self.assertEqual(result.returncode, 124, result.stderr)
                if armed:
                    self.assertIn(f'foreground deadline armed ({armed}s)', result.stderr)

    def test_deadline_already_past_wins_over_a_timeout(self):
        result = subprocess.run([sys.executable, str(CLI), 'run', '--timeout', '30', '--deadline', str(time.time() - 1),
                                 '--', '/usr/bin/true'], capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 124, result.stderr)
        self.assertIn('foreground deadline passed before the command started', result.stderr)

    def test_run_rejects_a_deadline_that_is_not_finite(self):
        for arguments in (['--deadline', 'nan'], ['--deadline', 'inf']):
            with self.subTest(arguments=arguments):
                result = subprocess.run([sys.executable, str(CLI), 'run', *arguments, '--', '/usr/bin/true'],
                                        capture_output=True, text=True, timeout=5)
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertIn('refused:', result.stderr)

    def test_run_rejects_missing_commands_and_invalid_grace(self):
        for arguments in ([], *(['--grace', grace, '--', '/bin/true'] for grace in ('-1', '31', 'nan', 'inf', 'invalid'))):
            with self.subTest(arguments=arguments):
                result = subprocess.run([sys.executable, str(CLI), 'run', *arguments],
                                        capture_output=True, text=True, timeout=5)
                self.assertEqual(result.returncode, 1)
                self.assertIn('refused:', result.stderr)

    def test_foreground_cancellation_keeps_leader_anchored_until_descendant_stops(self):
        descendant = """
import os, signal, subprocess, time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
leader = os.getppid()
print('descendant-ready', flush=True)
deadline = time.monotonic() + 3
while time.monotonic() < deadline:
    state = subprocess.run(['/bin/ps', '-o', 'stat=', '-p', str(leader)], capture_output=True, text=True).stdout
    if 'Z' in state:
        print('anchor-retained', flush=True)
    print('heartbeat', flush=True)
    time.sleep(0.02)
"""
        source = ('import subprocess, sys, time; '
                  f'subprocess.Popen([sys.executable, "-c", {descendant!r}]); time.sleep(60)')
        for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            with self.subTest(signal=sig), tempfile.TemporaryDirectory() as directory:
                log_path = Path(directory) / 'foreground.log'
                with log_path.open('w') as output:
                    owner = subprocess.Popen([sys.executable, str(CLI), 'run', '--grace', '0.3', '--',
                                              sys.executable, '-c', source], stdout=output, stderr=output)
                    try:
                        deadline = time.monotonic() + 5
                        while 'descendant-ready' not in log_path.read_text() and time.monotonic() < deadline:
                            time.sleep(0.01)
                        self.assertIn('descendant-ready', log_path.read_text())
                        owner.send_signal(sig)
                        self.assertEqual(owner.wait(timeout=4), 128 + sig)
                        stopped = log_path.read_text()
                        self.assertIn('anchor-retained', stopped)
                        time.sleep(0.15)
                        self.assertEqual(log_path.read_text(), stopped, 'descendant outlived foreground cancellation')
                    finally:
                        if owner.poll() is None:
                            owner.terminate()
                            owner.wait(timeout=5)


if __name__ == '__main__':
    unittest.main()
