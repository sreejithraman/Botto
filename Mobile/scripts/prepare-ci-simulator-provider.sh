#!/bin/bash
set -euo pipefail

cached_provider=${1:?Expected a cache path for ExpoModulesProvider.swift}
export PODS_ROOT="$PWD/Pods"
support_dir="$PODS_ROOT/Target Support Files/Pods-Botto"
provider="$support_dir/ExpoModulesProvider.swift"
generator="$support_dir/expo-configure-project.sh"

if [[ -f "$cached_provider" ]]; then
  cp "$cached_provider" "$provider"
  echo 'Restored the Expo modules provider from the native build cache.'
else
  # Run Expo's fixed-budget scan before the compiler is using the runner.
  scan_log=$(mktemp)
  trap 'rm -f -- "$scan_log"' EXIT
  if /bin/bash "$generator" > "$scan_log" 2>&1; then
    cat "$scan_log"
  else
    cat "$scan_log" >&2
    if ! grep -Fq 'ExpoModulesMacros scan-modules` timed out' "$scan_log"; then
      exit 1
    fi
    echo 'Expo modules scan timed out, retrying once before Xcode compilation.'
    /bin/bash "$generator"
  fi
fi

if [[ ! -s "$provider" ]] || ! grep -Fq 'import ExpoModulesCore' "$provider"; then
  echo '::error::Expo modules provider is missing or does not import ExpoModulesCore.' >&2
  exit 1
fi
for module in ApplicationModule SQLiteModule BottoDemoLaunchModule BottoFilesModule BottoRichContentModule; do
  if ! grep -Eq "(^|[^[:alnum:]_])${module}\\.self([^[:alnum:]_]|$)" "$provider"; then
    echo "::error::Expo modules provider is missing $module. Check the provider generation log." >&2
    exit 1
  fi
done

if [[ ! -f "$cached_provider" ]]; then
  mkdir -p "$(dirname "$cached_provider")"
  cp "$provider" "$cached_provider"
fi
