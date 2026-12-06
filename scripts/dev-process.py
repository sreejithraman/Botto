#!/usr/bin/env python3
"""Run a foreground command and own its cancellation."""

import argparse
import math
import os
import signal
import subprocess
import sys
import time


class Refusal(Exception):
    pass


class DeadlineChild:
    """Own a child PID without waiting for the child's exec to return."""

    def __init__(self, argv):
        self.returncode = None
        self.pid = os.fork()
        if self.pid == 0:
            try:
                os.setpgid(0, 0)
                for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGPIPE):
                    signal.signal(sig, signal.SIG_DFL)
                os.execvp(argv[0], argv)
            except OSError as error:
                os.write(2, f'refused: {safe_error(error)}\n'.encode())
            finally:
                os._exit(1)

        # Establish the same group from the parent so a deadline that expires
        # before the child first runs can still stop the child.
        try:
            os.setpgid(self.pid, self.pid)
        except (PermissionError, ProcessLookupError):
            # The child may already have exec'd with its group or exited.
            pass

    def poll(self):
        if self.returncode is None:
            pid, status = os.waitpid(self.pid, os.WNOHANG)
            if pid:
                self.returncode = os.waitstatus_to_exitcode(status)
        return self.returncode

    def wait(self, timeout):
        deadline = time.monotonic() + timeout
        while self.poll() is None:
            if time.monotonic() >= deadline:
                raise subprocess.TimeoutExpired('foreground child', timeout)
            time.sleep(0.05)


def group_contains_only_zombies(group_id: int) -> bool:
    try:
        result = subprocess.run(['ps', '-axo', 'pgid=,stat='], capture_output=True, text=True, timeout=1)
        if result.returncode:
            return False
        states = []
        for row in result.stdout.splitlines():
            group, state = row.split()
            if int(group) == group_id:
                states.append(state)
        return bool(states) and all(state.startswith('Z') for state in states)
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def stop_child(child, grace: float, *, inspect_zombies: bool = True) -> list[str]:
    # No poll/wait/reaper may release this child's PID before the last killpg.
    # Its unreaped PID anchors the session's group even if TERM exits the leader.
    warnings = []
    for sig, delay in ((signal.SIGTERM, grace), (signal.SIGKILL, 0)):
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            pass
        except PermissionError:
            # Darwin killpg returns EPERM for a group containing only zombies.
            if not inspect_zombies or not group_contains_only_zombies(child.pid):
                warnings.append(sig.name + ': EPERM (group delivery unconfirmed)')
        if delay:
            time.sleep(delay)
    child.wait(timeout=2)
    return warnings


def safe_error(error):
    if isinstance(error, subprocess.TimeoutExpired):
        return 'process exit deadline exceeded'
    if isinstance(error, OSError):
        return error.strerror or type(error).__name__
    return str(error)


def parse_grace(value):
    if isinstance(value, bool):
        raise Refusal('grace must be a number from 0 to 30 seconds')
    grace = float(value)
    if not math.isfinite(grace) or not 0 <= grace <= 30:
        raise Refusal('grace must be a number from 0 to 30 seconds')
    return grace


def run_foreground(args):
    argv = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not argv:
        raise Refusal('provide a command after --')
    grace = parse_grace(args.grace)
    timeout = args.timeout
    if timeout is not None and (not math.isfinite(timeout) or timeout <= 0):
        raise Refusal('timeout must be a positive number of seconds')
    if args.deadline is not None:
        if not math.isfinite(args.deadline):
            raise Refusal('deadline must be a finite Unix time')
        # The caller took this deadline before Python started, so a slow start
        # is spent from the same allowance instead of extending it.
        remaining = args.deadline - time.time()
        if remaining <= 0:
            print('foreground deadline passed before the command started', file=sys.stderr)
            return 124
        timeout = remaining if timeout is None else min(timeout, remaining)
    interrupted = None
    child = None

    def request_shutdown(signum, _frame):
        nonlocal interrupted
        if interrupted is None:
            interrupted = signum

    handlers = {sig: signal.getsignal(sig) for sig in
                (signal.SIGCHLD, signal.SIGTERM, signal.SIGINT, signal.SIGHUP)}
    try:
        signal.signal(signal.SIGCHLD, signal.SIG_DFL)
        for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(sig, request_shutdown)
        if interrupted is not None:
            return 128 + interrupted
        deadline = None
        if timeout is None:
            child = subprocess.Popen(argv, start_new_session=True)
        else:
            deadline = time.monotonic() + timeout
            print(f'foreground deadline armed ({timeout:g}s)', file=sys.stderr)
            child = DeadlineChild(argv)
            print(f'foreground process group {child.pid} started', file=sys.stderr)
        while True:
            if interrupted is None:
                status = child.poll()
                if status is not None:
                    if interrupted is not None:
                        return 128 + interrupted
                    return status if status >= 0 else 128 - status
            timed_out = deadline is not None and time.monotonic() >= deadline
            if interrupted is not None or timed_out:
                if timed_out and interrupted is None:
                    print(f'foreground command exceeded its {timeout:g}s deadline', file=sys.stderr)
                for warning in stop_child(child, grace, inspect_zombies=timeout is None):
                    print('foreground stop warning: ' + warning, file=sys.stderr)
                return 124 if interrupted is None else 128 + interrupted
            time.sleep(0.05)
    finally:
        try:
            if child is not None and child.returncode is None:
                stop_child(child, grace, inspect_zombies=timeout is None)
        finally:
            for sig, handler in handlers.items():
                signal.signal(sig, handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='operation', required=True)
    foreground = commands.add_parser('run', help='run a foreground command and own its cancellation')
    foreground.add_argument('--grace', default='1', help='seconds before SIGKILL, from 0 to 30 (default: 1)')
    foreground.add_argument('--timeout', type=float, help='seconds before stopping the owned process group')
    foreground.add_argument('--deadline', type=float,
                            help='Unix time at which to stop the owned process group; exits 124 if already '
                                 'past; with --timeout, whichever ends first applies')
    foreground.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    try:
        return run_foreground(args)
    except (OSError, ValueError, TypeError, Refusal, subprocess.TimeoutExpired) as error:
        print('refused: ' + safe_error(error) + '; no PID lookup or fallback signal attempted', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
