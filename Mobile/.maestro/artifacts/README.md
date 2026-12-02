# File reader and Save to Files proof

Use an embedded iOS development build that starts the isolated demo with
`--demo`, as in the Mobile iOS smoke job. Run `preview-share.yaml` and
`save-and-readback.yaml` on owned iPhone leases. The flows open the Project
update Space and use the public file cards and Actions menu.

For the export run, record the time and run
`scripts/verify-artifact-export.py --require-absent` before Maestro. Pass
`--device` with the lease's exact UDID, `--device-set` with its device set,
`--filename notes.txt`, `--not-before` with the recorded Unix time, and
`--receipt` with the run's absence receipt path. After Maestro reopens the file
in Files, run the same script with `--absence-receipt` pointing to that first
receipt and a new `--receipt` path. The second read checks the 80 original
bytes directly in the local Files provider. Keep both receipts with the UI
screenshots and release the owned lease afterward.
