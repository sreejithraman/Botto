# iPhone Spaces proof

Build the iOS app with `EXPO_PUBLIC_BOTTO_INTERNAL_TOOLS=1`. The flag enables the isolated
`t3code:///tab-spike` route and adds three pinned Spaces to the in-memory demo. Both flows
restart the process and use its in-memory state.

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
