# Owned development processes

Use Python 3.9+ on macOS. This helper runs one foreground command and owns its
cancellation. It cannot attach to a PID, find jobs by name, or stop an existing
backend or Simulator. For background work, use your agent host's own background
tasks.

## Foreground commands and CI cancellation

Use `run` when the caller owns the foreground command and needs its exit status
and streaming output:

```sh
exec python3 scripts/dev-process.py run -- ./scripts/check-native.sh
```

In CI, `exec` makes this helper the step's cancellation owner. It launches the
native runner in a new process group. INT, TERM, and HUP stop that owned group:
TERM, a one-second grace, then KILL and a bounded wait for the child. The helper
does not return to artifact upload while its foreground child is still running.
`--grace` can select zero to thirty seconds. Cancellation exits with 128 plus
the signal number. Use `--timeout SECONDS` to apply the same cleanup at a
deadline. The timed path arms the deadline before forking and watches the child
process group without waiting for the child's exec to finish. When the deadline
expires, the helper logs it to stderr, stops the group, and exits 124. Normal
completion preserves the command's exit status, including 124. Stdout and stderr
stay attached to the caller.

Use `--deadline UNIX_TIME` when the caller takes the deadline before Python
starts. Time spent launching Python counts against it. If the deadline has
already passed, the helper exits 124 without starting the command. With both
options, whichever ends first applies. The simulator smoke uses `--deadline` for
its main phases because process launches can stall for minutes right after a
simulator boots. Its cleanup phases use `--timeout`, so a stall cannot skip
shutdown after a passing smoke, plus one shared cleanup `--deadline` that keeps
them inside the job's reserve.

The timed child gets its own process group but stays in the caller's session.
It is meant for commands without a controlling terminal, such as CI steps.

Darwin can report EPERM when only zombies remain in the group. The untimed path
checks that anchored group for running members before reaping the leader. The
timed path logs EPERM as unconfirmed delivery without starting another process.

The command must retain its leader until its work finishes. Descendants that
leave the process group or change credentials are outside this ownership
contract. SIGKILL or host loss can prevent cleanup; no later PID lookup is used
to recover control.

Run the disposable process tests without Swift, Xcode, or shared services:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover \
  -s scripts/tests -p test_dev_process.py -v
```

The ownership design uses Apple's documented [new-session semantics](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/setsid.2.html),
[process-group signaling](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/kill.2.html),
and [child waiting](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/wait.2.html).
Apple's [group-signal implementation](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/kern_sig.c)
excludes zombies and can return EPERM when no live member accepts a signal. The
tests exercise that behavior and observe the unreaped leader during
cancellation on macOS; they do not force system PID reuse.
