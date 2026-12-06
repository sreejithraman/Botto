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
with the same app data. For Agent Device panel replay, check the exact draft
text in the `t3-space-message` field’s accessibility value. Its Maestro text
selector matches the field label.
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
  the job installs the app and seeds two sample images in its photo library.
  The job checks that two new PNGs landed in the simulator's DCIM folder,
  retries the seed once, and fails before the demo smoke if they are still
  missing. The flow selects both,
  cancels one upload and keeps its sibling, cancels a second batch, and
  sends the kept photo. The flow waits for Done and taps the first two photo
  accessibility labels, which belong to the new fixtures. The picker is a
  remote view, and fetching its hierarchy while it opens or closes has
  wedged the hosted XCTest driver, so the taps that open and close it skip
  Maestro's after-tap hierarchy check and settle before the next wait.
- `attachments-sent-deck.yaml` starts with three files in
  On My iPhone → Downloads. Name them `w107-deck-a.png`, `w107-deck-b.pdf`,
  and `w107-deck-c.txt`. The text file contains `W107 third original`.
  Build with the pairing fixture and leave the attachment delay flag unset.
  Replay on an iPhone 17 Pro in portrait. The flow follows the order
  returned by Files and opens the third card in the reader.
