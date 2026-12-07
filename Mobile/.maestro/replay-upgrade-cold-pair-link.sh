#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  echo 'Usage: replay-upgrade-cold-pair-link.sh /path/to/bound/agent-device artifact-directory' >&2
  exit 2
fi

driver=$1
artifacts=$2
flow="$(dirname "${BASH_SOURCE[0]}")/upgrade-cold-pair-link.yaml"
mkdir -p "$artifacts"
resume=()

# A flow can hit the platform prompt once per cold link. Resume the same plan
# after accepting it, so the link and the paired app's cold state stay intact.
for attempt in 1 2 3; do
  result="$artifacts/replay-$attempt.json"
  if "$driver" replay "$flow" --maestro --timeout 120000 ${resume[@]+"${resume[@]}"} --json > "$result"; then
    printf 'D15 replay passed. Replay evidence is in %s\n' "$artifacts"
    exit 0
  fi
  if [[ $attempt == 3 ]] || ! jq -e '
    .error | (.message | contains("(tapOn \"^Open$\")")) and
    (.message | contains("app '\''com.sree.botto'\'' is not running")) and
    .details.divergence.resume.allowed == true
  ' "$result" > /dev/null; then
    jq -r '.error.message // "D15 replay failed without a structured error."' "$result" >&2
    exit 1
  fi
  "$driver" alert accept --json > "$artifacts/confirmation-$attempt.json"
  step=$(jq -er '.error.details.divergence.resume.from' "$result")
  digest=$(jq -er '.error.details.divergence.resume.planDigest' "$result")
  resume=(--from "$step" --plan-digest "$digest")
done
