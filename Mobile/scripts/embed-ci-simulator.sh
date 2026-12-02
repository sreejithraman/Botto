#!/bin/bash
set -euo pipefail

cd "$PROJECT_DIR/.."
app_path="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"

export EXPO_PUBLIC_BOTTO_DEMO_SMOKE=1
export EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=paired
../node_modules/.bin/expo export:embed \
  --entry-file index.ts --platform ios --dev false --minify false --bytecode \
  --bundle-output "$app_path/main.jsbundle" --assets-dest "$app_path"

if ! grep -aFq BottoDemoLaunch "$app_path/main.jsbundle"; then
  echo 'The simulator bundle is missing the demo launch check.' >&2
  exit 1
fi
