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
