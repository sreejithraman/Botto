#!/bin/bash

# Source this from the workflow. Each family runs in its own subshell.
mark_smoke_phase() {
  printf '%s %s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$family" "$1" | tee -a "$output/phases.log"
}

run_simulator_phase() {
  local phase=$1 limit=$2 status=0
  shift 2
  mark_smoke_phase "$phase started (limit ${limit}s)"
  # A detached child can keep a pipe open after the owned process group stops.
  python3 scripts/dev-process.py run --timeout "$limit" -- "$@" > "$output/$phase.log" 2>&1 || status=$?
  if (( status == 0 )); then
    mark_smoke_phase "$phase completed"
  else
    mark_smoke_phase "$phase failed (exit $status)"
  fi
  cat "$output/$phase.log"
  return "$status"
}

run_smoke_phase() {
  local phase=$1 limit=$2 remaining
  shift 2
  remaining=$((MOBILE_SMOKE_DEADLINE - $(date +%s)))
  if (( remaining <= 0 )); then
    mark_smoke_phase "$phase skipped because the smoke deadline expired (exit 124)"
    return 124
  fi
  if (( remaining < limit )); then limit=$remaining; fi
  run_simulator_phase "$phase" "$limit" "$@"
}

cleanup_smoke_simulator() {
  local status=$1
  trap - EXIT
  if (( status != 0 )); then
    run_simulator_phase failure-screenshot 15 xcrun simctl io "$udid" screenshot "$output/failure-screen.png" || true
    run_simulator_phase terminate-xctest 10 xcrun simctl terminate "$udid" \
      dev.mobile.maestro-driver-iosUITests.xctrunner || true
  fi
  if ! run_simulator_phase shutdown 20 xcrun simctl shutdown "$udid" &&
     ! run_simulator_phase shutdown-retry 15 xcrun simctl shutdown "$udid"; then
    if run_simulator_phase shutdown-state 10 bash -c \
         'exec xcrun simctl list devices available -j > "$1"' _ "$output/shutdown-state.json" &&
       python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
sys.exit(0 if any(device["udid"] == sys.argv[1] and device["state"] == "Shutdown"
                  for runtime in devices.values() for device in runtime) else 1)
' "$udid" < "$output/shutdown-state.json"; then
      mark_smoke_phase "shutdown confirmed for $udid"
    else
      mark_smoke_phase "simulator shutdown could not be confirmed for $udid"
      if (( status == 0 )); then status=1; fi
    fi
  fi
  exit "$status"
}

run_demo_smoke() {
  family=$1
  if [[ "${GITHUB_JOB:-}" == mobile-ios ]]; then family=iPad; fi
  output="$RUNNER_TEMP/mobile-smoke/$family"
  mkdir -p "$output"
  run_smoke_phase devices 90 bash -c \
    'exec xcrun simctl list devices available -j > "$1"' _ "$output/devices.json"
  udid=$(python3 -c '
import json, sys
family = sys.argv[1]
for devices in json.load(sys.stdin)["devices"].values():
    for device in devices:
        if device["state"] == "Shutdown" and device["name"].startswith(family):
            print(device["udid"])
            sys.exit(0)
sys.exit(f"No available {family} simulator")
' "$family" < "$output/devices.json")
  mark_smoke_phase "using simulator $udid"
  trap 'cleanup_smoke_simulator "$?"' EXIT
  run_smoke_phase boot 180 xcrun simctl boot "$udid"
  run_smoke_phase bootstatus 180 xcrun simctl bootstatus "$udid" -b
  # Scratch measurement of whether first-boot activity persists after bootstatus.
  if [[ "$family" == iPad ]] && ! run_smoke_phase settle 90 bash -c '
    set -eo pipefail
    previous=
    matching=0
    for sample in 1 2 3 4 5 6; do
      counts=$(xcrun simctl spawn "$1" launchctl print system |
        awk -F " = " "
          /^[[:space:]]*active count = / { active = \$2 }
          /^[[:space:]]*service count = / { services = \$2 }
          END { if (active == \"\" || services == \"\") exit 1;
                printf \"active=%s services=%s\", active, services }")
      printf "%s sample=%s %s\n" "$(date -u "+%Y-%m-%dT%H:%M:%SZ")" "$sample" "$counts"
      if [[ "$counts" == "$previous" ]]; then
        matching=$((matching + 1))
      else
        matching=1
      fi
      if (( matching >= 3 )); then
        echo "Launch service counts stable for three samples"
        exit 0
      fi
      previous=$counts
      if (( sample < 6 )); then sleep 10; fi
    done
    echo "Launch service counts did not stabilize in six samples"
  ' _ "$udid"; then
    mark_smoke_phase "settle sampling incomplete"
  fi
  run_smoke_phase install 180 xcrun simctl install "$udid" "$APP_PATH"
  run_smoke_phase maestro 720 maestro --device "$udid" test --test-output-dir "$output" \
    --debug-output "$output/diagnostics" --flatten-debug-output \
    --format junit --output "$output/results.xml" Mobile/.maestro/demo-smoke.yaml
}
