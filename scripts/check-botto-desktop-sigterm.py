#!/usr/bin/env python3
"""Exercise Botto Desktop's Quit and SIGTERM paths with its bundled engine.

The Electron twin of check-botto-mac-sigterm.py. It runs the packaged app on
the engine service with disposable data on free loopback ports, never ~/.botto
or ports 3774 and 3775.
"""

import argparse
import contextlib
import json
import os
from pathlib import Path
from shlex import quote
import signal
import socket
import subprocess
import sys
from tempfile import mkdtemp, TemporaryDirectory
import time
from typing import NamedTuple
from urllib.request import urlopen

# Sends the app the same quit Apple event the Dock, Cmd-Q and logout send.
QUIT_SOURCE = """
import AppKit
guard let pid = Int32(CommandLine.arguments[1]),
      let app = NSRunningApplication(processIdentifier: pid), app.terminate() else { exit(1) }
"""


def wait_for(condition, timeout=5):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.05)
    return False


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def responds(port):
    try:
        with urlopen(f"http://127.0.0.1:{port}/.well-known/t3/environment", timeout=0.4) as response:
            return json.load(response)["orchestrationProtocolVersion"] == 2
    except OSError:
        return False


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        return False


class Process(NamedTuple):
    pid: int
    parent: int
    group: int
    state: str
    start: str
    command: str


def processes():
    env = os.environ.copy()
    locale_override = env.pop("LC_ALL", None)
    if locale_override:
        env["LC_CTYPE"] = locale_override
    env["LC_TIME"] = "C"
    output = subprocess.check_output(
        ["/bin/ps", "-ww", "-axo", "pid=,ppid=,pgid=,stat=,lstart=,command="],
        env=env, text=True,
    )
    for line in output.splitlines():
        fields = line.split(maxsplit=9)
        if len(fields) == 10:
            pid, parent, group, state = fields[:4]
            yield Process(int(pid), int(parent), int(group), state, " ".join(fields[4:9]), fields[9])


def engine_processes(base, snapshot=None):
    argument = f"--base-dir {base}"
    return [row for row in (processes() if snapshot is None else snapshot)
            if argument in row.command and "/T3Engine/t3 serve " in row.command]


def app_log(directory):
    log = directory / "app.log"
    return log.read_text() if log.exists() else ""


class ProcessGroup:
    def __init__(self, group):
        self.id = group
        self.members = {}

    def live_members(self, snapshot=None, *, owned=False):
        observed = [row for row in (processes() if snapshot is None else snapshot) if row.group == self.id]

        # Accept new members only while ownership is established by the caller
        # or by an identity recorded in an earlier snapshot.
        if owned or any(self.members.get(row.pid) == row.start for row in observed):
            self.members.update({row.pid: row.start for row in observed})
        return [row.pid for row in observed if not row.state.startswith("Z") and self.members.get(row.pid) == row.start]

    def stop(self, signals, *, leader_unreaped=False):
        def live_members():
            return self.live_members(owned=leader_unreaped)

        for sig in signals:
            for pid in live_members():
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.kill(pid, sig)
            if wait_for(lambda: not live_members()):
                break
        live = live_members()
        assert not live, f"Smoke process group {self.id} still has live owned PIDs: {live}"


class SmokeProcess(subprocess.Popen):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.group = ProcessGroup(self.pid)

    def live_members(self):
        return self.group.live_members(owned=self.returncode is None)

    def poll(self):
        # Observe the group after the leader exits and before poll reaps it.
        if self.returncode is None and self.pid in self.live_members():
            return None
        return super().poll()

    def wait(self, timeout=None):
        deadline = float("inf") if timeout is None else time.monotonic() + timeout
        while (status := self.poll()) is None:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise subprocess.TimeoutExpired(self.args, timeout)
            time.sleep(min(remaining, 0.05))
        return status

    def stop(self):
        self.group.stop((signal.SIGTERM, signal.SIGKILL), leader_unreaped=self.returncode is None)
        self.wait(timeout=5)


@contextlib.contextmanager
def launch(argv, home, extra_env=None, output=None):
    home.mkdir()
    env = {"PATH": "/usr/bin:/bin", "HOME": str(home), "CFFIXED_USER_HOME": str(home), "TMPDIR": str(home)}
    env.update(extra_env or {})
    sink = output.open("w") if output else subprocess.DEVNULL
    try:
        process = SmokeProcess(
            argv, env=env, start_new_session=True, stdin=subprocess.DEVNULL, stdout=sink, stderr=sink,
        )
        try:
            yield process
        finally:
            process.stop()
    finally:
        if output:
            sink.close()


def exit_status(app, directory, timeout=30, trace=None):
    started = time.monotonic()
    try:
        status = app.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        tree = "\n".join(f"{row.pid} {row.parent} {row.group} {row.command[:160]}" for row in processes()
                         if row.parent == app.pid or row.pid == app.pid)
        timeline = trace.read_text() if trace is not None and trace.exists() else "No quit timeline was recorded."
        raise AssertionError(f"Botto did not exit within {timeout}s.\nProcesses:\n{tree}\n"
                             f"App log:\n{app_log(directory)}\nQuit timeline:\n{timeline}")
    print(f"Botto exited {time.monotonic() - started:.1f}s after the request", flush=True)
    return status


def launch_events(trace, pid):
    try:
        records = [json.loads(line) for line in trace.read_text().splitlines()]
    except (FileNotFoundError, json.JSONDecodeError):
        return []
    return [record for record in records if record.get("pid") == pid]


def assert_watchdog_arming(trace, pid, action):
    phases = [event.get("phase") for event in launch_events(trace, pid)]
    armed = "electron.quit-watchdog-spawned"
    assert "engine.stopped" in phases, f"Missing engine shutdown trace for {action}: {trace}"
    if action == "Quit":
        assert armed in phases[phases.index("engine.stopped") + 1:], (
            f"Quit did not arm the watchdog after the engine stopped: {trace}"
        )
    else:
        assert armed not in phases, f"{action} unexpectedly armed the quit watchdog: {trace}"


def completed_watchdog_quit(trace, pid):
    # Consume each matching phase in order, for this launch only.
    events = iter(launch_events(trace, pid))
    approved = any(event.get("phase") == "quit.answers" and all(answer is True for answer in event["answers"])
                   for event in events)
    stopped = any(event.get("phase") == "engine.stopped" and event.get("engine") == "fulfilled"
                  and event.get("notifications") == "fulfilled" for event in events)
    return approved and stopped and any(event.get("phase") == "electron.forced-exit"
                                        and event.get("signal") == "SIGKILL" for event in events)


def cleanup_owned_engines(base, app_pid, owned_group):
    snapshot = list(processes())
    groups = {} if owned_group is None else {owned_group.id: owned_group}
    for row in engine_processes(base, snapshot):
        if row.group not in groups and not any(
            leader.pid == leader.group == row.group and leader.parent in (app_pid, 1)
            for leader in snapshot
        ):
            continue
        if row.group not in groups:
            groups[row.group] = ProcessGroup(row.group)
        groups[row.group].live_members(snapshot, owned=True)
    for group in groups.values():
        group.stop((signal.SIGKILL,))


def exercise(app_executable, engine, quit_helper, directory, action, override=None, trace=None):
    directory.mkdir()
    other_port = free_port()
    other_base = directory / "independent-data"
    independent = [engine, "serve", "--host", "127.0.0.1", "--port", str(other_port), "--base-dir", other_base]
    with launch(independent, directory / "independent-home") as other:
        assert wait_for(lambda: responds(other_port), 30), "Independent engine did not start"
        assert [row.pid for row in engine_processes(other_base)] == [other.pid]
        port = free_port()
        base = directory / "owned-data"
        user_data = directory / "user-data"
        user_data.mkdir()
        if override is not None:
            # The Settings override, saved where the app keeps it.
            (user_data / "engine.json").write_text(json.dumps({"executableOverride": str(override)}))
        if trace is None:
            trace = directory / "electron-close.jsonl"
        trace.touch()
        app_env = {
            "BOTTO_DESKTOP_SERVICE": "engine",
            "BOTTO_DESKTOP_USER_DATA": str(user_data),
            "BOTTO_DESKTOP_ENGINE_PORT": str(port),
            "BOTTO_DESKTOP_ENGINE_DATA": str(base),
            "BOTTO_DESKTOP_QUIT_TRACE": str(trace),
            "BOTTO_DISABLE_UPDATES": "1",
        }
        with launch([app_executable], directory / "app-home", app_env, directory / "app.log") as app:
            owned_group = None
            failure = None
            try:
                assert wait_for(lambda: engine_processes(base) or app.poll() is not None, 30)
                assert app.poll() is None, f"Botto exited during startup:\n{app_log(directory)}"
                snapshot = list(processes())
                (owned_engine,) = engine_processes(base, snapshot)
                group = owned_engine.group
                leader = owned_engine.pid if override is None else owned_engine.parent
                assert leader == group and any(row[:3] == (group, app.pid, group) for row in snapshot), (
                    "Engine is outside the app's child group"
                )
                owned_group = ProcessGroup(group)
                owned_group.live_members(snapshot, owned=True)
                if override is not None:
                    child_pid = base / "resistant-pid"
                    assert wait_for(lambda: child_pid.exists() and (base / "resistant-ready").exists()), (
                        "SIGTERM-resistant child did not start"
                    )
                    resistant_pid = int(child_pid.read_text())
                    assert resistant_pid in owned_group.live_members()
                    print(f"Wrapped engine has a SIGTERM-responsive leader and a resistant child PID={resistant_pid}", flush=True)
                assert wait_for(lambda: responds(port) or app.poll() is not None, 30) and app.poll() is None, (
                    f"Bundled engine did not start:\n{app_log(directory)}"
                )
                assert wait_for(lambda: "Engine running" in app_log(directory), 30), (
                    f"Botto never saw the engine running:\n{app_log(directory)}"
                )
                print(f"PATH=/usr/bin:/bin; {action}; app={app.pid}; bundled engine={owned_engine.pid}; group={group}; protocol=2", flush=True)
                if action == "SIGTERM":
                    app.send_signal(signal.SIGTERM)
                elif action == "leader exit":
                    os.kill(leader, signal.SIGTERM)
                else:
                    subprocess.run([quit_helper, str(app.pid)], check=True, timeout=10)

                def owned_engine_stopped():
                    return not any(row.group == group for row in processes()) and not listening(port)

                if action == "leader exit":
                    stopped = wait_for(owned_engine_stopped)
                    reported = wait_for(lambda: "Engine failed: T3 exited with status 0." in app_log(directory))
                    still_running = app.poll() is None
                    independent_alive = other.poll() is None and responds(other_port)
                    print(f"{action}: owned process group and listener gone={stopped}; app still running={still_running}; "
                          f"reported failure={reported}; independent engine PID={other.pid} still responds={independent_alive}",
                          flush=True)
                    assert stopped, f"{action} left the app-owned process group or listener"
                    assert still_running and reported, f"{action} was not reported:\n{app_log(directory)}"
                    assert independent_alive, f"{action} stopped the independent engine"
                    app.send_signal(signal.SIGTERM)
                    status = exit_status(app, directory, trace=trace)
                    assert status == 0, f"SIGTERM after {action} exited with status {status}"
                    assert_watchdog_arming(trace, app.pid, "SIGTERM after leader exit")
                    return
                status = exit_status(app, directory, trace=trace)
                stopped = wait_for(owned_engine_stopped)
                independent_alive = other.poll() is None and responds(other_port)
                print(f"{action}: app exit={status}; owned process group and listener gone={stopped}; "
                      f"independent engine PID={other.pid} still responds={independent_alive}", flush=True)
                assert stopped, f"{action} left the app-owned process group or listener"
                assert independent_alive, f"{action} stopped the independent engine"
                if status != 0:
                    assert (action == "Quit" and status == -signal.SIGKILL
                            and wait_for(lambda: completed_watchdog_quit(trace, app.pid), 2)), (
                        f"{action} exited with status {status}:\n{app_log(directory)}"
                    )
                    print("Quit used the shutdown watchdog after the engine stopped", flush=True)
                assert_watchdog_arming(trace, app.pid, action)
            except BaseException as error:
                failure = error
                raise
            finally:
                try:
                    cleanup_owned_engines(base, app.pid, owned_group)
                except Exception as cleanup_failure:
                    if failure is None:
                        raise
                    print(f"Emergency engine cleanup also failed: {cleanup_failure}", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("app", type=Path, help="path to the packaged Apple Silicon Botto.app (Desktop/dist/mac-arm64)")
    parser.add_argument("--trace-dir", type=Path, default=Path("test-results/packaged-engine-shutdown"),
                        help="directory for the per-run quit timelines")
    args = parser.parse_args()
    app = args.app.resolve()
    executable = app / "Contents/MacOS/Botto"
    engine = app / "Contents/Resources/T3Engine/t3"
    for path in (executable, engine):
        if not os.access(path, os.X_OK):
            parser.error(f"Missing {path}")
    args.trace_dir.mkdir(parents=True, exist_ok=True)
    traces = Path(mkdtemp(prefix="run-", dir=args.trace_dir.resolve()))
    print(f"Quit timelines: {traces}", flush=True)
    with TemporaryDirectory(prefix="botto-desktop-sigterm-") as temp:
        temp = Path(temp)
        quit_helper = temp / "quit-app"
        (temp / "quit-app.swift").write_text(QUIT_SOURCE)
        subprocess.run(["/usr/bin/swiftc", "-swift-version", "6", temp / "quit-app.swift", "-o", quit_helper], check=True)
        for action in ("SIGTERM", "Quit"):
            exercise(executable, engine, quit_helper, temp / action, action, trace=traces / f"{action}.jsonl")
        override = temp / "t3-with-resistant-child"
        override.write_text(f"""#!/bin/sh
trap 'exit 0' TERM
{quote(str(engine))} "$@" &
(
    trap '' TERM
    : > resistant-ready
    exec /bin/sleep 60
) &
printf '%s\\n' "$!" > resistant-pid
wait
""")
        override.chmod(0o700)
        exercise(executable, engine, quit_helper, temp / "SIGTERM-with-child", "SIGTERM",
                 override=override, trace=traces / "SIGTERM-with-child.jsonl")
        exercise(executable, engine, quit_helper, temp / "Quit-with-child", "Quit",
                 override=override, trace=traces / "Quit-with-child.jsonl")
        exercise(executable, engine, quit_helper, temp / "leader-exit", "leader exit",
                 override=override, trace=traces / "leader-exit.jsonl")
    print("All Botto Desktop engine shutdown cases passed.", flush=True)


if __name__ == "__main__":
    main()
