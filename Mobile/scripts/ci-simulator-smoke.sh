#!/bin/bash

# Source this from the workflow. Each family runs in its own subshell.
mark_smoke_phase() {
  printf '%s %s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$family" "$1" | tee -a "$output/phases.log"
}

run_owned_phase() {
  local phase=$1 limit=$2 status=0
  shift 2
  mark_smoke_phase "$phase started (limit ${limit}s)"
  # A detached child can keep a pipe open after the owned process group stops.
  python3 scripts/dev-process.py run "$@" > "$output/$phase.log" 2>&1 || status=$?
  if (( status == 0 )); then
    mark_smoke_phase "$phase completed"
  else
    mark_smoke_phase "$phase failed (exit $status)"
  fi
  cat "$output/$phase.log"
  return "$status"
}

# Cleanup limits count from the watchdog's start, so a launch stall
# cannot skip shutdown after a passing smoke. Once cleanup starts, every phase
# also ends by one shared cleanup deadline inside the job's reserve.
run_simulator_phase() {
  local phase=$1 limit=$2
  shift 2
  run_owned_phase "$phase" "$limit" --timeout "$limit" ${cleanup_deadline:+--deadline "$cleanup_deadline"} -- "$@"
}

# Failure evidence may run after the smoke cutoff. It ends within 90s of the
# cutoff, which leaves cleanup and the upload room in the job's reserve.
run_evidence_phase() {
  local phase=$1 limit=$2
  shift 2
  run_owned_phase "$phase" "$limit" --timeout "$limit" --deadline "$(( MOBILE_SMOKE_DEADLINE + 90 ))" -- "$@"
}

# Smoke limits count from here, before Python starts: launches can stall for
# minutes right after a boot. Each phase also ends by the smoke deadline.
run_smoke_phase() {
  local phase=$1 limit=$2 now deadline
  shift 2
  now=${EPOCHSECONDS:-$(date +%s)}
  deadline=$(( now + limit ))
  if (( deadline > MOBILE_SMOKE_DEADLINE )); then deadline=$MOBILE_SMOKE_DEADLINE; fi
  if (( deadline <= now )); then
    mark_smoke_phase "$phase skipped because the smoke deadline expired (exit 124)"
    return 124
  fi
  run_owned_phase "$phase" "$(( deadline - now ))" --deadline "$deadline" -- "$@"
}

run_maestro_smoke() {
  local phase=$1 limit=$2 driver_flag=$3 evidence=$4 flow=$5 status=0
  local log="$output/$phase.log"
  local args=(--test-output-dir "$evidence" --format junit --output "$evidence/results.xml" "$flow")
  shift 5
  run_smoke_phase "$phase" "$limit" maestro --device "$udid" test "$driver_flag" "$@" "${args[@]}" || status=$?
  # Maestro 2.13.0 creates the iOS session before printing the test-suite start marker.
  if (( status != 1 )) ||
     ! grep -Eq '^xcuitest\.installer\.LocalXCTestInstaller\$IOSDriverTimeoutException:' "$log" ||
     ! grep -Eq '^[[:space:]]+at maestro\.cli\.session\.MaestroSessionManager\.createIOS\(' "$log" ||
     ! grep -Eq '^[[:space:]]+at maestro\.cli\.command\.TestCommand\.runShardSuite\(' "$log" ||
     grep -Fq 'Waiting for flows to complete...' "$log"; then
    return "$status"
  fi
  echo "::warning::$family Maestro iOS driver timed out during startup. Reinstalling and retrying once."
  run_smoke_phase "$phase-retry" "$limit" maestro --device "$udid" test --reinstall-driver \
    --debug-output "$evidence/diagnostics-retry" --flatten-debug-output "${args[@]}"
}

confirm_smoke_shutdown() {
  local run_phase=$1 phase=$2 state_file="$output/$2.json"
  "$run_phase" "$phase" 10 bash -c \
    'exec xcrun simctl list devices available -j > "$1"' _ "$state_file" &&
    python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
sys.exit(0 if any(device["udid"] == sys.argv[1] and device["state"] == "Shutdown"
                  for runtime in devices.values() for device in runtime) else 1)
' "$udid" < "$state_file"
}

wait_for_ipad_shutdown() {
  local shutdown_status=$1 now=${EPOCHSECONDS:-$(date +%s)} attempt=1
  local deadline=$(( now + 45 ))
  if (( deadline > MOBILE_SMOKE_DEADLINE )); then deadline=$MOBILE_SMOKE_DEADLINE; fi
  # Use the shorter deadline for every state command in this recovery.
  local MOBILE_SMOKE_DEADLINE=$deadline
  if (( shutdown_status == 124 )); then
    run_smoke_phase setup-retry-shutdown-again "$(( deadline - now ))" xcrun simctl shutdown "$udid" || true
    now=${EPOCHSECONDS:-$(date +%s)}
  fi
  while (( now < deadline )); do
    if confirm_smoke_shutdown run_smoke_phase "setup-retry-shutdown-state-$attempt"; then
      return 0
    fi
    now=${EPOCHSECONDS:-$(date +%s)}
    if (( now + 2 >= deadline )); then break; fi
    sleep 2
    now=${EPOCHSECONDS:-$(date +%s)}
    attempt=$(( attempt + 1 ))
  done
  mark_smoke_phase "recovery shutdown could not be confirmed for $udid"
  return 1
}

cleanup_smoke_simulator() {
  local status=$1
  trap - EXIT
  cleanup_deadline=$(( ${EPOCHSECONDS:-$(date +%s)} + 180 ))
  if (( status != 0 )); then
    run_simulator_phase failure-screenshot 15 xcrun simctl io "$udid" screenshot "$output/failure-screen.png" || true
    run_simulator_phase terminate-xctest 10 xcrun simctl terminate "$udid" \
      dev.mobile.maestro-driver-iosUITests.xctrunner || true
  fi
  if ! run_simulator_phase shutdown 60 xcrun simctl shutdown "$udid" &&
     ! run_simulator_phase shutdown-retry 30 xcrun simctl shutdown "$udid"; then
    if confirm_smoke_shutdown run_simulator_phase shutdown-state; then
      mark_smoke_phase "shutdown confirmed for $udid"
    else
      mark_smoke_phase "simulator shutdown could not be confirmed for $udid"
      if (( status == 0 )); then
        echo "::warning::simulator shutdown could not be confirmed for $udid"
      fi
    fi
  fi
  exit "$status"
}

run_demo_setup() {
  local suffix=$1 bootstatus_limit=$2 install_limit=$3
  run_smoke_phase "boot$suffix" 180 xcrun simctl boot "$udid" &&
    run_smoke_phase "bootstatus$suffix" "$bootstatus_limit" xcrun simctl bootstatus "$udid" -b &&
    run_smoke_phase "install$suffix" "$install_limit" xcrun simctl install "$udid" "$APP_PATH"
}

run_demo_smoke() {
  local retry_bootstatus_limit=300 install_limit=420 setup_status=0
  family=$1
  if [[ "$family" == iPad ]]; then
    # Start recovery at the usual readiness limit and give the retry more time.
    retry_bootstatus_limit=600
    install_limit=600
  fi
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
  run_demo_setup "" 300 "$install_limit" || setup_status=$?
  if (( setup_status == 124 )); then
    local shutdown_status=0
    echo "::warning::$family simulator setup timed out. Rebooting once if shutdown can be confirmed."
    run_smoke_phase setup-retry-shutdown 60 xcrun simctl shutdown "$udid" || shutdown_status=$?
    if [[ "$family" == iPad ]]; then
      wait_for_ipad_shutdown "$shutdown_status" || return "$setup_status"
    elif (( shutdown_status != 0 )) && ! confirm_smoke_shutdown run_smoke_phase setup-retry-shutdown-state; then
      return "$setup_status"
    fi
    run_demo_setup -retry "$retry_bootstatus_limit" "$install_limit" || return $?
  elif (( setup_status != 0 )); then
    return "$setup_status"
  fi
  # The hosted driver alone has taken over seven minutes to become ready.
  run_maestro_smoke maestro 720 --reinstall-driver "$output" Mobile/.maestro/demo-smoke.yaml \
    --debug-output "$output/diagnostics" --flatten-debug-output || return $?
  if [[ "$family" == iPhone && "${RUN_ATTACHMENT_SMOKE:-}" == true ]]; then
    run_attachment_smoke "$RUNNER_TEMP/mobile-attachments"
  fi
}

run_attachment_smoke() {
  local app="$1/Botto.app" result=0 install_status=0 started=${EPOCHSECONDS:-$(date +%s)}
  mkdir -p "$1" "$output/attachments"
  # Hosted Macs vary a lot: embed took 53-65s on healthy runs and passed 150s on a
  # slow one, sign took 6-17s and then 60s+, install 8-13s and then 60s+. The limits
  # below allow several times the healthy time; the smoke cutoff still bounds the sum.
  # The Photos flow took 1m56s on a healthy run and 4m52s on a slow one (47678727045).
  run_smoke_phase attachment-copy 120 ditto "$APP_PATH" "$app"
  # The paired smoke and welcome-first attachment flow use the same native app.
  run_smoke_phase attachment-embed 360 bash -c 'cd Mobile && exec env EXPO_PUBLIC_BOTTO_DEMO_SMOKE=1 \
    EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1 EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=photos "$2" export:embed \
    --entry-file index.ts --platform ios --dev false --minify false --bytecode \
    --bundle-output "$1/main.jsbundle" --assets-dest "$1"' _ "$app" "${EXPO_CLI:-../node_modules/.bin/expo}"
  run_smoke_phase attachment-sign 180 bash -c 'codesign --force --sign - --preserve-metadata=entitlements "$1" &&
    codesign --verify --strict "$1"' _ "$app"
  run_smoke_phase attachment-install 180 xcrun simctl install "$udid" "$app" || install_status=$?
  if (( install_status != 0 )); then
    # dev-process.py can print this refusal before xcrun starts on a hosted runner.
    if (( install_status != 1 )) || ! grep -Fxq 'refused: Operation not permitted' "$output/attachment-install.log"; then
      return "$install_status"
    fi
    echo "::warning::$family attachment install could not start. Retrying once."
    run_smoke_phase attachment-install-retry 180 xcrun simctl install "$udid" "$app" || return $?
  fi
  run_maestro_smoke attachment-maestro 600 --no-reinstall-driver "$output/attachments" \
    Mobile/.maestro/space/attachments-photos.yaml || result=$?
  if (( result != 0 )) &&
     [[ -z "$(find "$output/attachments" -path '*/screen-hierarchy/*.json' -print -quit)" ]]; then
    # Assertion failures leave debug artifacts, but startup errors and timeouts may not.
    run_evidence_phase attachment-failure-screenshot 30 maestro --device "$udid" test --no-reinstall-driver \
      --test-output-dir "$output/attachments" Mobile/.maestro/space/attachments-failure-evidence.yaml || true
    run_evidence_phase attachment-failure-hierarchy 30 bash -c \
      'exec maestro --device "$1" hierarchy --no-reinstall-driver > "$2"' _ "$udid" "$output/attachments/failure-hierarchy.txt" || true
  fi
  mark_smoke_phase "attachment smoke added $(( ${EPOCHSECONDS:-$(date +%s)} - started )) seconds"
  return "$result"
}
