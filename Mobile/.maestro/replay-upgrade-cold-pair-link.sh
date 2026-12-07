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
last_step=0

# A flow can hit the platform prompt once per cold link. Resume the same plan
# after accepting it, so the link and the paired app's cold state stay intact.
for attempt in 1 2 3; do
  result="$artifacts/replay-$attempt.json"
  if "$driver" replay "$flow" --maestro --timeout 120000 ${resume[@]+"${resume[@]}"} --json > "$result"; then
    printf 'D15 replay passed. Replay evidence is in %s\n' "$artifacts"
    exit 0
  fi
  if [[ $attempt == 3 ]] || ! line=$(jq -er --argjson last "$last_step" '
    .error | select(
      .code == "REPLAY_DIVERGENCE" and
      .details.divergence.action == "tapOn \"^Open$\"" and
      (.message | contains("app '\''com.sree.botto'\'' is not running")) and
      .details.divergence.resume.allowed == true and
      (.details.divergence.resume.from | type == "number" and . > $last)
    ) | .details.divergence.step.source.line | numbers
  ' "$result") || [[ $(sed -n "${line}p" "$flow") != '- tapOn: # cold launch confirmation' ]]; then
    printf 'D15 replay failed. Replay evidence is in %s\n' "$result" >&2
    exit 1
  fi
  "$driver" alert accept --json > "$artifacts/confirmation-$attempt.json"
  step=$(jq -er '.error.details.divergence.resume.from' "$result")
  digest=$(jq -er '.error.details.divergence.resume.planDigest' "$result")
  resume=(--from "$step" --plan-digest "$digest")
  last_step=$step
done
