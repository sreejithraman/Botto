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

# Cleanup and evidence limits count from the watchdog's start, so a launch stall
# cannot skip shutdown after a passing smoke. Once cleanup starts, every phase
# also ends by one shared cleanup deadline inside the job's reserve.
run_simulator_phase() {
  local phase=$1 limit=$2
  shift 2
  run_owned_phase "$phase" "$limit" --timeout "$limit" ${cleanup_deadline:+--deadline "$cleanup_deadline"} -- "$@"
}

# Failure evidence may run after the smoke cutoff, so it ends by a short grace
# past the cutoff, inside the job's reserve and before cleanup's own deadline.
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

cleanup_smoke_simulator() {
  local status=$1
  trap - EXIT
  cleanup_deadline=$(( ${EPOCHSECONDS:-$(date +%s)} + 180 ))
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
  run_smoke_phase bootstatus 300 xcrun simctl bootstatus "$udid" -b
  # The first phase after boot absorbs the launch stall, so install keeps the
  # long limit and the photo import below keeps its own short attempts.
  run_smoke_phase install 420 xcrun simctl install "$udid" "$APP_PATH"
  if [[ "$family" == iPhone && "${RUN_ATTACHMENT_SMOKE:-}" == true ]]; then
    # Seed before the demo smoke so a stalled import fails early and leaves evidence.
    seed_photo_library "$RUNNER_TEMP/mobile-attachments"
  fi
  run_smoke_phase maestro 720 maestro --device "$udid" test --test-output-dir "$output" \
    --debug-output "$output/diagnostics" --flatten-debug-output \
    --format junit --output "$output/results.xml" Mobile/.maestro/demo-smoke.yaml
  if [[ "$family" == iPhone && "${RUN_ATTACHMENT_SMOKE:-}" == true ]]; then
    run_attachment_smoke "$RUNNER_TEMP/mobile-attachments"
  fi
}

count_seeded_pngs() {
  (find "$1" -type f -iname '*.png' 2>/dev/null || true) | wc -l | tr -d ' '
}

seed_photo_library() {
  local scratch=$1 data_path dcim baseline added=0 attempt
  mark_smoke_phase "preparing the Photos smoke fixtures"
  mkdir -p "$scratch"
  python3 - "$scratch" <<'PY'
import pathlib, struct, sys, zlib

destination = pathlib.Path(sys.argv[1])
def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

header = chunk(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 2, 0, 0, 0))
for name, rgb in [('blue', bytes([52, 90, 147])), ('orange', bytes([180, 98, 50]))]:
    pixels = (b'\0' + rgb * 64) * 64
    image = b'\x89PNG\r\n\x1a\n' + header + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')
    (destination / (name + '.png')).write_bytes(image)
PY
  data_path=$(python3 -c '
import json, os, sys
udid = sys.argv[1]
for devices in json.load(sys.stdin)["devices"].values():
    for device in devices:
        if device["udid"] == udid:
            print(device.get("dataPath") or os.path.expanduser(f"~/Library/Developer/CoreSimulator/Devices/{udid}/data"))
            sys.exit(0)
sys.exit(f"No data path for {udid}")
' "$udid" < "$output/devices.json")
  dcim="$data_path/Media/DCIM"
  baseline=$(count_seeded_pngs "$dcim")
  for attempt in 1 2; do
    run_smoke_phase "addmedia-$attempt" 90 xcrun simctl addmedia "$udid" "$scratch/blue.png" "$scratch/orange.png" || true
    added=$(( $(count_seeded_pngs "$dcim") - baseline ))
    mark_smoke_phase "DCIM gained $added PNG files over its baseline of $baseline"
    if (( added >= 2 )); then return 0; fi
  done
  echo "Simulator data path: $data_path"
  find "$dcim" -print 2>/dev/null | head -50 || true
  find "$data_path/Media" -maxdepth 3 -path "$data_path/Media/PhotoData/*" -prune -o -print 2>/dev/null | head -50 || true
  echo "::error::DCIM gained $added of the 2 seeded photos after two addmedia attempts"
  return 1
}

run_attachment_smoke() {
  local app="$1/Botto.app" result=0 started=${EPOCHSECONDS:-$(date +%s)}
  mkdir -p "$output/attachments"
  run_smoke_phase attachment-copy 60 ditto "$APP_PATH" "$app"
  # The paired smoke and welcome-first attachment flow use the same native app.
  run_smoke_phase attachment-embed 150 bash -c 'cd Mobile && exec env EXPO_PUBLIC_BOTTO_DEMO_SMOKE=1 \
    EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1 EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=photos "$2" export:embed \
    --entry-file index.ts --platform ios --dev false --minify false --bytecode \
    --bundle-output "$1/main.jsbundle" --assets-dest "$1"' _ "$app" "${EXPO_CLI:-../node_modules/.bin/expo}"
  run_smoke_phase attachment-sign 60 bash -c 'codesign --force --sign - --preserve-metadata=entitlements "$1" &&
    codesign --verify --strict "$1"' _ "$app"
  run_smoke_phase attachment-install 60 xcrun simctl install "$udid" "$app"
  run_smoke_phase attachment-maestro 360 maestro --device "$udid" test --test-output-dir "$output/attachments" \
    --format junit --output "$output/attachments/results.xml" Mobile/.maestro/space/attachments-photos.yaml || result=$?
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
