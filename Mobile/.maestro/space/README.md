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

The composer flows use Milo’s demo with `EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1`.
Each flow clears app data on its first launch. The draft flow then relaunches
with the same app data. Read **Save the main draft for tomorrow.** in
`main-draft-restored-after-relaunch` and **Draft a separate research note.** in
`research-draft-restored-after-relaunch`. The captures are required because the
Maestro selector sees the field label and the draft is its editable value.
For the steer flow, also set `EXPO_PUBLIC_BOTTO_COMPOSER_FIXTURE=1` when
bundling the app. The two flags give Milo a 90-second reply delay so the
turn is still active when the menu opens.

## Attachments

Build with `EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1`. For the Files replay, use
`EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=1` for an eight-second upload delay.
The hosted Photos replay uses `EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=photos`.
That fixture lets the surviving photo stage and holds the other uploads
until the replay cancels them.

- `attachments-files.yaml` starts with `w107-notes.txt` in Files under
  On My iPhone → Downloads and on the simulator clipboard. Copy the file
  from Files before launching the replay. The flow pastes it, removes it,
  selects it from the picker, and sends it without a text draft.
- `attachments-photos.yaml` runs on the hosted iPhone smoke device after
  the job installs the app. The job builds it with
  `EXPO_PUBLIC_BOTTO_ATTACHMENT_FIXTURE=photos` (with the pairing fixture), so choosing Photo library
  returns two fixture PNGs and never opens the system photo picker. The flow
  picks both, cancels one upload and keeps its sibling, cancels a second batch,
  and sends the kept photo. Only builds with that variable set bypass the
  picker; normal and production builds open PHPicker as usual.
  The hosted smoke bypasses PHPicker because Maestro 2.13.0's iOS driver waits
  3 seconds for a static screen after every tap and then fetches the view
  hierarchy. That fetch asks the remote picker (`com.apple.mobileslideshow.photospicker`)
  while it is tearing down and wedged hosted runs for minutes, and no flow
  command can skip it. The real picker pick, cancel, Cancel All and send are
  checked on a device in the end-of-program batch instead.
- `attachments-sent-deck.yaml` starts with three files in
  On My iPhone → Downloads. Name them `w107-deck-a.png`, `w107-deck-b.pdf`,
  and `w107-deck-c.txt`. The text file contains `W107 third original`.
  Build with the pairing fixture and leave the attachment delay flag unset.
  Replay on an iPhone 17 Pro in portrait. The flow follows the order
  returned by Files and opens the third card in the reader.
