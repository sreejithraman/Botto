# File reader and Save to Files proof

Use an embedded iOS development build that starts the isolated demo with
`--demo`, as in the Mobile iOS smoke job. Run `preview-share.yaml` and
`save-and-readback.yaml` on owned iPhone leases. The flows open the Project
update Space and use the public file cards and Actions menu. The embedded
paired fixture enters the Milo demo through Settings. For a Device panel run,
replay the Maestro flows on the bound Agent Device session.

On the iOS 27 picker, the panel may omit the remote Save toolbar from its
accessibility tree. Check the picker screenshot for On My iPhone. The flow's
coordinate fallback taps Save at its observed position on this device. In
Files, the note's title starts renaming, so the flow checks the file entry
and taps its thumbnail. To check Save cancellation interactively, fling the
top margin of the picker sheet down and verify the reader and Actions return.

For the export run, record the time and run
`scripts/verify-artifact-export.py --require-absent` before Maestro. Pass
`--device` with the lease's exact UDID, `--device-set` with its device set,
`--filename notes.txt`, `--not-before` with the recorded Unix time, and
`--receipt` with the run's absence receipt path. After Maestro reopens the file
in Files, run the same script with `--absence-receipt` pointing to that first
receipt (using its canonical path) and a new `--receipt` path. The second read checks the 80 original
bytes directly in the local Files provider. Keep both receipts with the UI
screenshots and release the owned lease afterward.
