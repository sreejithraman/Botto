# Welcome and first run (`start`)

Use [shared setup](../index.md#shared-setup-and-readiness) and an owned fresh
profile. Draft until each selected path runs on its target.

- `start.first-run` — Open iOS with no pairing. Expect **Pair with your Mac**
  and **Explore the demo**. Relaunch and expect the same choices. With a saved
  setup that can't be read, restore access before retrying. An ordinary
  device lock doesn't cause this: the saved setup stays readable after the
  first unlock, so show the failed read first.
  Check that pairing recovery offers **Forget saved setup** for the older setup.
- `start.demo` — Explore the demo. Open the Main Space and another sample
  Space in the drawer. Send a sample message and verify only demo state changes.
- `start.pair.a1` — Paste a fresh Mac pairing link and check the origin
  shown before connecting. Enable HTTP explicitly for a trusted local route.
- `start.pair.a2` — Pair an owned workspace that needs first-run setup.
  Choose a name and face and verify the Main Space opens with the chosen
  name. Relaunch and open the other app to check first run is skipped. Repeat
  with first run open on both devices after the Main Space exists. Finishing on
  one device should close first run on the other and publish the name and face,
  including when accepting the offered name. Check **Settings** from the iPhone
  first-run screen.
- `start.pair.a3` — Open Botto Desktop with no configured model provider.
  Name the bot and choose its face first. Then follow the provider guide
  and verify the new companion and Main Space.
- `start.address` — Repeat address review with a fresh link and an invalid
  input. Verify a canceled review leaves the current workspace available.
- `start.qr` — Scan a fresh Mac QR on a signed physical iPhone. Compare the
  reviewed origin to the selected Mac route, then pair and open a Space.
- `start.external` — Open a fresh `t3code://pair` link from another app.
  Expect the same review before connection. Try an invalid link without
  leaving the current workspace.

[Setup](../../../setup.md) describes supported routes and signing.

## In the Expo app

See [what the Expo app has today](../index.md#what-the-expo-app-has-today)
and its [check kinds](../index.md#expo-targets-and-launch-modes). No row has
run yet.

| Workflow | Check |
| --- | --- |
| `start.first-run` | Maestro, demo, on a fresh install. Maestro, demo, in the isolated launch mode, for the recovery screen when the saved setup can't be read. Signed iPhone for recovery from a real unreadable item. That part is blocked: the saved setup stays readable through an ordinary lock after the first unlock, so a run must first show the read failing. |
| `start.demo` | Maestro, demo: enter and leave the demo. |
| `start.pair` | Maestro, engine, for `.a1` and `.a2`. `.a3` is Mac only. |
| `start.address` | Maestro, engine. |
| `start.qr` | Signed iPhone: scan the Mac’s QR with the camera. |
| `start.external` | Maestro, engine: open the `t3code://pair` link from outside the app. |
