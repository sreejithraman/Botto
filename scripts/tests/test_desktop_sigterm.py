from contextlib import contextmanager, suppress
import errno
import importlib
import os
from pathlib import Path
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
smoke = importlib.import_module("check-botto-desktop-sigterm")


def running(pid):
    state = subprocess.run(["/bin/ps", "-p", str(pid), "-o", "stat="], capture_output=True, text=True)
    return bool(state.stdout.strip()) and not state.stdout.strip().startswith("Z")


@unittest.skipUnless(os.name == "posix", "requires POSIX process groups")
class DesktopSmokeCleanupTests(unittest.TestCase):
    def test_emergency_cleanup_keeps_the_original_failure_and_stops_owned_processes(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            case = root / "case"
            ready = root / "child.pid"
            release = root / "release-child"
            script = r"""
import pathlib, subprocess, sys, time
wait = 'import pathlib, sys, time\nwhile not pathlib.Path(sys.argv[1]).exists(): time.sleep(.01)'
child = subprocess.Popen([sys.executable, '-c', wait, sys.argv[2]])
pathlib.Path(sys.argv[1]).write_text(str(child.pid))
time.sleep(60)
"""
            engine = subprocess.Popen(
                [sys.executable, "-c", script, ready, release, "/T3Engine/t3", "serve", "--base-dir", case / "owned-data"],
                start_new_session=True,
            )
            app = SimpleNamespace(pid=os.getpid(), poll=lambda: None)
            launch = smoke.launch

            @contextmanager
            def launch_fixture(argv, home, *_args):
                if home.name == "app-home":
                    yield app
                    return
                independent = [sys.executable, "-c", "import time; time.sleep(60)", "/T3Engine/t3", *argv[1:]]
                with launch(independent, home) as process:
                    yield process

            wait_for = smoke.wait_for
            kill = os.kill
            refusals = []

            try:
                self.assertTrue(wait_for(ready.exists))
                child = int(ready.read_text())
                self.assertEqual(os.getpgid(child), engine.pid)

                def signal_process(pid, sig):
                    if pid == child and sig == signal.SIGKILL:
                        release.touch()
                        refusals.append(pid)
                        raise PermissionError(errno.EPERM, "child exited as the signal was rejected")
                    kill(pid, sig)

                with patch.object(smoke, "launch", launch_fixture), \
                     patch.object(smoke, "responds", return_value=True), \
                     patch.object(smoke, "wait_for", side_effect=lambda check, timeout=5: wait_for(check, 0.5)), \
                     patch.object(smoke.os, "kill", side_effect=signal_process), \
                     patch.object(smoke.os, "killpg", side_effect=PermissionError(errno.EPERM, "group signal rejected")):
                    with self.assertRaisesRegex(AssertionError, "Botto never saw the engine running"):
                        smoke.exercise("Botto", "t3", "quit-app", case, "SIGTERM")
                self.assertEqual(refusals, [child])
                self.assertFalse(running(engine.pid))
                self.assertFalse(running(child))
            finally:
                if ready.exists():
                    child = int(ready.read_text())
                    with suppress(ProcessLookupError):
                        if os.getpgid(child) == engine.pid:
                            os.kill(child, signal.SIGKILL)
                engine.kill()
                engine.wait(timeout=5)

    def test_cleans_recorded_child_when_group_escalation_returns_eperm(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            ready = root / "child.pid"
            release = root / "release"
            leader = """
import os, pathlib, subprocess, sys, time
ready, release = map(pathlib.Path, sys.argv[1:])
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
ready.write_text(str(child.pid))
while not release.exists():
    time.sleep(.01)
"""
            child = None
            kill = os.kill
            delivered = []

            def group_signal(_group, sig):
                if sig == signal.SIGKILL:
                    raise PermissionError(errno.EPERM, "simulated macOS group signal rejection")

            def process_signal(pid, sig):
                delivered.append((pid, sig))
                if sig == signal.SIGTERM:
                    raise PermissionError(errno.EPERM, "simulated refusal during individual cleanup")
                kill(pid, sig)
                raise ProcessLookupError(errno.ESRCH, "simulated exit while signaling")

            wait_for = smoke.wait_for
            try:
                # The old launcher reached the group escalation. The repaired
                # launcher uses the individually recorded child instead.
                with patch.object(smoke.os, "killpg", side_effect=group_signal), \
                     patch.object(smoke.os, "kill", side_effect=process_signal), \
                     patch.object(smoke, "wait_for", side_effect=lambda check, timeout=5: wait_for(check, 0.5)):
                    with smoke.launch([sys.executable, "-c", leader, ready, release], root / "home") as app:
                        self.assertTrue(wait_for(ready.exists))
                        child = int(ready.read_text())
                        self.assertTrue(running(child))
                        release.touch()
                        self.assertEqual(app.wait(timeout=5), 0)
                self.assertEqual(delivered, [(child, signal.SIGTERM), (child, signal.SIGKILL)])
                self.assertFalse(running(child))
            finally:
                if child is not None and running(child) and os.getpgid(child) == app.pid:
                    os.kill(child, signal.SIGKILL)

    def test_cleans_child_started_while_waiting_for_the_leader_to_exit(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            release = root / "release"
            child_file = root / "child.pid"
            leader = """
import pathlib, subprocess, sys, time
child_file, release = map(pathlib.Path, sys.argv[1:])
while not release.exists():
    time.sleep(.01)
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
child_file.write_text(str(child.pid))
"""
            snapshot = smoke.SmokeProcess.live_members

            def release_after_snapshot(process):
                members = snapshot(process)
                release.touch()
                return members

            try:
                with smoke.launch([sys.executable, "-c", leader, child_file, release], root / "home") as app:
                    with patch.object(smoke.SmokeProcess, "live_members", release_after_snapshot):
                        self.assertEqual(app.wait(timeout=5), 0)
                    child = int(child_file.read_text())
                    self.assertTrue(running(child))
                self.assertFalse(running(child))
            finally:
                if child_file.exists():
                    child = int(child_file.read_text())
                    if running(child) and os.getpgid(child) == app.pid:
                        os.kill(child, signal.SIGKILL)
