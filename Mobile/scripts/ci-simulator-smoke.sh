#!/bin/bash

# Source this from the workflow. Each family runs in its own subshell.
mark_smoke_phase() {
  printf '%s %s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$family" "$1" | tee -a "$output/phases.log"
}

run_simulator_phase() {
  local phase=$1 limit=$2 status
  shift 2
  mark_smoke_phase "$phase started (limit ${limit}s)"
  if python3 scripts/dev-process.py run --timeout "$limit" -- "$@" 2>&1 | tee "$output/$phase.log"; then
    mark_smoke_phase "$phase completed"
  else
    status=$?
    mark_smoke_phase "$phase failed (exit $status)"
    return "$status"
  fi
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
  if ! run_simulator_phase shutdown 20 xcrun simctl shutdown "$udid"; then
    if ! run_simulator_phase shutdown-retry 15 xcrun simctl shutdown "$udid"; then
      mark_smoke_phase "simulator shutdown could not be confirmed for $udid"
      if (( status == 0 )); then status=1; fi
    fi
  fi
  exit "$status"
}

run_demo_smoke() {
  family=$1
  output="$RUNNER_TEMP/mobile-smoke/$family"
  mkdir -p "$output"
  run_smoke_phase devices 30 xcrun simctl list devices available -j
  udid=$(python3 -c '
import json, sys
family = sys.argv[1]
for devices in json.load(sys.stdin)["devices"].values():
    for device in devices:
        if device["state"] == "Shutdown" and device["name"].startswith(family):
            print(device["udid"])
            sys.exit(0)
sys.exit(f"No available {family} simulator")
' "$family" < "$output/devices.log")
  mark_smoke_phase "using simulator $udid"
  trap 'cleanup_smoke_simulator "$?"' EXIT
  run_smoke_phase boot 180 xcrun simctl boot "$udid"
  run_smoke_phase bootstatus 180 xcrun simctl bootstatus "$udid" -b
  run_smoke_phase install 180 xcrun simctl install "$udid" "$APP_PATH"
  run_smoke_phase maestro 720 maestro --device "$udid" test --test-output-dir "$output" \
    --format junit --output "$output/results.xml" Mobile/.maestro/demo-smoke.yaml
}
