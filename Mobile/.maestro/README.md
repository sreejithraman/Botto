# iPhone Spaces proof

Build the iOS app with `EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS=1` and
`EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=paired`. The first flag enables the isolated
`t3code:///tab-spike` route and adds three pinned Spaces to the fixture. The second
starts from a saved pairing to the in-memory workspace. The Settings demo flow can
use the same build to switch from that workspace to Milo and back.

Run `native-tabs-spike.yaml` first and capture the tab bar during the changes from one pin
to four, from four pins to More, and back to one pin. Check that the system bar stays in
place, the selected tab stays selected, and its draft survives. Save the recording alongside
the Maestro results. The replay matcher identifies the draft field but cannot match its
editable value. Verify that `Keep this draft` appears in all three `spike-draft-*` captures
using on-screen text recognition. Report any loss of selection, blank frame, or visible
navigation reset before proceeding to the demo flow.

Run `iphone-spaces.yaml` on iPhone 17 Pro and iPhone SE in light and dark. Save the captures
at their original resolution. Compare the system badges, tab placement, More list, single-line
panel rows and message pill placement with W6 A·5 and the W19 #154 captures.


## Welcome and pairing

Build with `EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1` and run `pairing-link.yaml` on a
fresh iPhone simulator. Use the Device panel's bound driver to write
`https://studio.example/pair#token=sample` to the simulator clipboard before
replay. The app starts with an empty credential store. The flow taps the native
Paste button, inspects the reviewed destination, and connects to the fresh-bot fake.
Both presets use memory for credentials and network-free fake workspaces.

For the in-place upgrade flow, start with the paired SwiftUI app stopped and
install the Expo build over it. Run `bash Mobile/.maestro/replay-upgrade-cold-pair-link.sh`
with the Device panel's bound driver path and an artifact directory. If iOS
shows its first-use confirmation while Botto is closed, the wrapper accepts it
and resumes `upgrade-cold-pair-link.yaml` at the same step. The flow checks both
exact destinations, cancels both reviews and keeps the paired workspace.

## iPad rail and sidebar

Use the same build (`EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS=1`, `EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=paired`).
Run `ipad-shell-landscape.yaml` on iPad Air 11 and iPad Pro 13 in landscape, and in portrait
run `ipad-shell-portrait.yaml` on iPad Air 11 (820 pt, so the sidebar floats over a scrim) and
`ipad-shell-portrait-pushed.yaml` on iPad Pro 13 (1032 pt, so it pushes). Run each in light and dark.
Landscape checks the rail, a pin's long-press menu, the pushed sidebar staying open on pick,
needs-you on the rail and the edge swipe. Both portrait flows check closing on pick and the edge
swipe; the Air closes on the scrim and the Pro with the sidebar button, beside a still-visible
conversation. Agent Device's replay has no orientation command: rotate the simulator first with
`simlock rotate`. Internal-tools builds also accept `t3code:///?morph=0.5` to hold the morph at a
point for frame-by-frame review against W6 A·5 iPad.
