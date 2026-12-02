# Space reader flows

Run each flow from a freshly launched demo app on an iPhone 17 Pro in portrait.
The clipboard flow uses a 402 × 874-point screen because it drags an iOS text
selection handle. Keep that flow on this device size until the gesture is
adapted and checked on another size.

These flows require W79's native demo fixture. The Expo program record keeps
`reports/W79-proof/shell-integration/shell-fixture.patch`. Apply it to a
disposable checkout before building the app, or supply the same fixtures
through the Expo CI demo launch mode.

- `reading-history.yaml` opens Lisbon trip from the shell's Spaces panel.
  It needs 400 stored messages and a `proof-stream` action that emits 200 chunks followed by
  “Performance stream 1 complete.” Check that sentence in the final
  screenshot. Some iOS accessibility snapshots truncate long reply labels.
- `copy-across-paragraphs.yaml` opens the standalone Garden plan route. It needs the emoji reply exposed
  as `transcript-text-native-copy-proof`. The `proof-read-clipboard` action
  displays the system clipboard under `proof-clipboard` for comparison.

The composer flows use Milo’s demo on a fresh install with
`EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1`. Run each from a clean app state before
the first launch. The draft flow relaunches with the same app data.
For the steer flow, give the fake service a 90-second reply delay so the turn is
still active when the menu opens. Apply the delay only in the simulator proof
build, in the Milo service constructor in `Mobile/src/shell/Shell.tsx`.
