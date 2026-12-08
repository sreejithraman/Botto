#!/usr/bin/env bash
# Launches the packaged app on the fake and checks it is still running after a few seconds.
set -euo pipefail
app="${1:-}"
if [[ -z "$app" ]]; then
  for bundle in dist/mac*/Botto.app; do
    app="$bundle"
    break
  done
fi
codesign --verify --deep --strict "$app"
data="$(mktemp -d)"
trap 'rm -rf "$data"' EXIT
# On the fake: the engine service would reach for ~/.botto and port 3774.
BOTTO_DESKTOP_SERVICE=fake BOTTO_DESKTOP_USER_DATA="$data" BOTTO_DISABLE_UPDATES=1 "$app/Contents/MacOS/Botto" &
pid=$!
sleep 8
if ! kill -0 "$pid" 2>/dev/null; then
  wait "$pid" || true
  echo "The packaged app exited during startup." >&2
  exit 1
fi
kill "$pid"
wait "$pid" 2>/dev/null || true
[[ -d "$data/Local Storage" || -d "$data/Code Cache" ]] || { echo "The packaged app never opened its window." >&2; exit 1; }
echo "Packaged app started: $app"
