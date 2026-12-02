# Local core checks

Run the fast package checks before sharing a change:

```sh
./scripts/check-core.sh
```

The script resolves its checkout root, so an absolute script path also works
from another directory. It runs these steps in order and returns immediately
with the failing command's status:

1. `swift test --no-parallel --scratch-path .artifacts/CoreTests`
2. `swift build --target BottoCore --scratch-path .artifacts/CoreMainActor -Xswiftc -default-isolation -Xswiftc MainActor`

Use the project's Swift toolchain. Both build directories stay inside the
current checkout. The compatibility build checks BottoCore with MainActor as the
default isolation without changing the package's normal isolation setting.
Explicit serial scheduling avoids suite-wide localhost fixture contention under
heavy machine load; concurrency exercised inside individual tests stays intact.
The runner does not select a Simulator, run native/UI tests, or perform Files
export/readback. Use [the full check script](../scripts/check.sh) for that
additional coverage.

The two WKWebView material tests need a canvas-capable Mac to compare mounted avatar pixels and verify exported PNGs. Each test first reads a pixel from a plain 320 × 320 canvas. If that readback is unavailable, Swift Testing reports the test as skipped. On a capable Mac, both run as part of `scripts/check.sh`. [Hosted canvas failure](https://github.com/sreejithraman/Botto/actions/runs/46330951883/job/141560381625)

## Expo app and shared core

The Expo app in `Mobile/` and the shared TypeScript core in `packages/core/`
have their own checks. Run them from the repository root with Node 22,
version 22.13 or newer, as the `mobile-js` CI job does:

```sh
npm ci -w @botto/core -w @botto/mobile
npm run check:test-isolation -w @botto/mobile
NODE_OPTIONS="--import=\"$PWD/Mobile/scripts/guard-test-ports.mjs\"" \
  npm run typecheck -w @botto/core -w @botto/mobile
NODE_OPTIONS="--import=\"$PWD/Mobile/scripts/guard-test-ports.mjs\"" \
  npm test -w @botto/core -w @botto/mobile
```

`check:test-isolation` fails if a core or Mobile test names a real `~/.botto`
path. The port guard makes any test that opens a socket on ports 3774 or 3775
throw, so unit tests inject their transport instead. Core's tests run in
Vitest. The app's run in Jest on core's in-memory fake service, with mocks of
the local native modules in `Mobile/modules/`. Neither needs a simulator.

The `botto-push` module's Swift tests run on a Mac, outside CI for now:

```sh
swift test --package-path Mobile/modules/botto-push
```

There are no Maestro flows or simulator builds of the Expo app in CI yet. A
macOS `mobile-ios` job is planned for them. Until the Expo app replaces the
SwiftUI app, the SwiftUI checks below still run on pull requests that change
their paths, and on every push to `main`, which gates TestFlight.
[Setup](setup.md#run-the-expo-app) says how to run the app.

## Contributor CI and native diagnosis

The [iOS workflow](../.github/workflows/ios.yml) runs independent core, tooling,
`mobile-js`, native, Botto Desktop and Desktop engine jobs. Core checks use the
Swift toolchain and also exercise process ownership on macOS. The tooling job
runs the complete Python suite on Linux. The `mobile-js` job runs the
[Expo app and shared core](#expo-app-and-shared-core) checks on Linux.
On pull requests, the native job builds the app and all tests without running
the Simulator suite. After a merge to `main`, it runs all `BottoTests` serially.

On a pull request, a `changes` job selects which test jobs to run, using
[classify-ci-changes.py](../scripts/classify-ci-changes.py). It compares the
pull request's merge commit with its first parent, and counts both paths of a
rename. The `changes`, tooling and `verify` jobs always run.

| Job | Runs when the pull request changes |
| --- | --- |
| core | `Sources/`, `Tests/BottoCoreTests/`, `Push/fixtures/`, `Package.swift` or `Package.resolved` |
| native | `App/`, `AppTests/`, `AppUITests/`, `Push/`, `Sources/`, `Tests/` (except the shared fixtures), `Botto.xcodeproj/`, `project.yml`, the Swift package files or the license files |
| `mobile-js` | `Mobile/` or anything shared |
| Botto Desktop and Desktop engine | `Desktop/`, `Push/fixtures/`, `Mobile/package.json`, the license files or anything shared |

"Anything shared" means:
- `packages/`;
- the shared fixtures in `Tests/BottoCoreTests/Fixtures/`;
- `Sources/BottoCore/Resources/BottoAvatarCatalog.json` and `SpaceGlyphs.json`;
- each colour set's `Contents.json` under `App/Resources/Assets.xcassets/`;
- the root `package.json`, `package-lock.json` and `tsconfig.base.json`.

The license files are `LICENSE`, `THIRD_PARTY_NOTICES.md` and `LICENSES/`.
A change under `.github/workflows/`, `.github/actions/` or `scripts/` runs every
job. A change to anything else, such as docs, runs no test job. Pushes to
`main` and manual runs with a blank `native_test` run every job. A manual run
with `native_test` set is a focused native diagnostic: it runs core, tooling
and the selected native tests, skips the Botto Desktop and `mobile-js` jobs,
and reports `diagnostic-result` instead of `verify`.

The required `verify` check passes only when the `changes` and tooling jobs
succeed, and each test job either succeeded because it was selected or was
skipped because it wasn't. It fails if a selected job fails, is cancelled or
is skipped. A selected Botto Desktop job needs both of its shards to succeed. The Desktop engine job isn't part of `verify` yet. On `main`, a
newer push replaces an older check that is still waiting, but never cancels a
running one. A passing PR build cannot authorize TestFlight: delivery requires
the full successful iOS **push** run for the exact current `main` revision.

Public repositories run automatically; private repositories use manual dispatch.
Hosted `verify` passed in
[run 41128591325](https://github.com/sreejithraman/Botto/actions/runs/41128591325)
on `e9e17b8` with the earlier single job. The split workflow passed in
[run 41649696137](https://github.com/sreejithraman/Botto/actions/runs/41649696137)
on `9c7412f`: 864 native tests passed and 2 were skipped. A hosted pass covers
that revision's automated suites, not a product recipe. Existing native
readiness failures remain under investigation; their tests stay in the main
release gate.

`./scripts/check-ci.sh` remains the full local sequence: core, tooling, then
native checks. Native-only and focused diagnosis use
[check-native.sh](../scripts/check-native.sh):

```sh
BOTTO_TEST_DESTINATION='platform=iOS Simulator,id=YOUR-SIMULATOR-UUID' \
  ./scripts/check-native.sh AppStoreAvatarTests
```

Omit the selector to run the full native suite. A selector may name a suite or
an exact method as Xcode lists it, without the `BottoTests/` prefix:
`Suite/testFunction()` or `Suite/testFunction(label:)`. An XCTest method may also
omit its parentheses. Quote parentheses.

[native-selection.py](../scripts/native-selection.py) rejects malformed selectors
before building, then checks Xcode's discovery of the built tests. A parameterized
Swift Testing method needs its labels: Xcode runs nothing for
`Suite/testFunction` or `Suite/testFunction()`, and the runner stops and names the
listed identifier. A helper, wrong signature, or empty selection cannot claim a
passing run: every focused run must also show a passing result for its selection
in the `.xcresult`.

Xcode's filtered inventory lists an exact parameterized selection as `(disabled)`,
even when `-only-testing` runs it, so the runner accepts that listed identifier
and relies on the `.xcresult`. Hosted
[run 41789426696](https://github.com/sreejithraman/Botto/actions/runs/41789426696)
ran both arguments of a parameterized method this way on Xcode 27.1 with an iOS
27.0 Simulator. If a focused method executes nothing, the runner fails and names
the enclosing suite. Suite selection is the proven fallback: hosted
[run 41338950508](https://github.com/sreejithraman/Botto/actions/runs/41338950508)
ran both arguments of a parameterized method. Confirm that the intended cases
executed.

Discovered identifiers, build/test status and
`.xcresult` survive result finalization failures where possible. The hosted
native job has a 45-minute budget for the build, Simulator startup, full suite,
and result upload. It registers external result, discovery, and native-log paths
before starting Xcode. The log captures build and test output even when an
interrupted build has not created a result bundle. Its foreground process owner
stops the native runner's process group and reaps the runner on cancellation before the always-upload step reads
those paths. The interrupted run leaves its partial evidence in place without
running finalization. DerivedData stays outside the upload. See
[foreground process ownership](dev-process.md#foreground-commands-and-ci-cancellation).
Keep local runs on an owned device.

For an isolated hosted diagnostic run of a published branch:

```sh
gh workflow run ios.yml --ref YOUR-BRANCH -f native_test=AppStoreAvatarTests
```

Focused manual runs report `diagnostic-result`, not the required `verify`, and
cannot authorize TestFlight delivery. Check runs are independent, so a manual
run cannot cancel the current `main` check. A focused
pass proves only the selected cases; record the actual executed test count.

Both native runners disable verbose Simulator failure diagnostics by default with
`-collect-test-diagnostics never`. Test output and the `.xcresult` under
`.artifacts/CIResults-*.xcresult` for CI or `.artifacts/DerivedData/Logs/Test` for
the full local runner remain available. Independent Files-provider readback
still runs after a failed full local check and cannot mask its exit status.
To opt in to Xcode's verbose collection for a diagnostic run:

```sh
BOTTO_TEST_DESTINATION='platform=iOS Simulator,id=YOUR_OWNED_UUID' \
BOTTO_TEST_DIAGNOSTICS=on-failure ./scripts/check.sh
```

Verbose collection can take several minutes after a failure. The runner accepts
only `never` and `on-failure`; it does not restart Simulator services.

## Hosted native accessibility tests

The shared `RichReplyRuntime` test scope enables accessibility automation inside
the Simulator test process before mounting its SwiftUI fixtures. Without it,
painted rows can report zero accessibility elements to in-process UIKit queries.
A completed external UI-test session does not reliably enable a later test host.

[NativeAccessibilityRuntime](../AppTests/NativeAccessibilityRuntime.swift) uses
the private Simulator automation getter/setter, following the test-host setup
used by [AccessibilitySnapshot](https://github.com/cashapp/AccessibilitySnapshot/blob/main/Sources/AccessibilitySnapshot/Parser/ObjC/ASAccessibilityEnabler.m).
It records the previous setting and restores it at normal process exit. Missing runtime
support fails setup. The helper belongs only to `BottoTests`; it is not app code
and does not run on physical devices.

Use an owned Simulator, a checkout-specific build directory, and serial testing.
For an exact Swift Testing method, quote its identifier including parentheses:

```sh
xcodebuild test -project Botto.xcodeproj -scheme Botto \
  -destination 'platform=iOS Simulator,id=YOUR-SIMULATOR-UUID' \
  -derivedDataPath /tmp/botto-my-check/DerivedData \
  '-only-testing:BottoTests/NativeTranscriptRevisionTests/expandedRawDetailsCopyTheCurrentExactBytesAfterEquivalentUnicodeRevision()' \
  -parallel-testing-enabled NO -collect-test-diagnostics never CODE_SIGNING_ALLOWED=NO
```

Audit the named method and final Swift Testing count. Its XCTest wrapper can
report zero tests before the real Swift Testing run. Revision-test failure
screenshots are retained as `.xcresult` attachments.

Wide import interruption checks need an iPad window at least 681 points wide.
Run `ChatEditingExposureTests` on an owned iPad with
`TEST_RUNNER_BOTTO_RUN_WIDE_IMPORT_TESTS=1` before `xcodebuild test`. The suite
uses the same accessibility runtime; ordinary phone runs leave its wide-only
cases disabled.

## Opt in to checks before push

Hooks are off by default. To run [.githooks/pre-push](../.githooks/pre-push)
(the core checks) before each push from this repository and its linked
worktrees:

```sh
git config --local core.hooksPath .githooks
```

Undo it with `git config --local --unset core.hooksPath`. If you already use
another hooks path, keep it and run `./scripts/check-core.sh` yourself.

## Test the tooling without Swift or Xcode

```sh
python3 scripts/tests/test_local_checks.py
python3 scripts/tests/test_full_checks.py
```

The standard-library suite creates disposable Git repos, uses a harmless
`swift` stub, and performs real pushes to a local bare remote. It covers command
order and working directory, failing-step propagation, and push rejection and
success with the hook enabled. It removes its temporary repos on completion and
does not enable hooks in this checkout.
The full-runner suite also uses Xcode and export-readback stubs to check
diagnostic selection and failure-status preservation without a Simulator.
