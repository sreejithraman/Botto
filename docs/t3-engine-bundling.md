# Bundling the Botto Desktop T3 engine

On Apple Silicon, Botto Desktop starts the copy of `t3 serve` shipped with
the app. The upstream command-line release contains the Node.js runtime, so a
Mac running the app needs no separate T3, Node, or Bun installation.

Botto checks the **T3 executable** field in Settings first. You can point it at
an unreleased local build and restart the engine. Clear the field to use the
bundled release, with PATH and the usual macOS binary directories as a fallback.
Use **Engine log** in Settings to inspect startup and engine output. Upstream
publishes the macOS CLI archive for Apple Silicon.

The bundled engine and a Settings override share the server data folder. A newer
engine can migrate that data. Back up the folder shown in Settings before trying
a build you may roll back.

## Adopt a new release

Run these commands from the repo root, substituting the upstream release tag
you want to try.

```sh
scripts/bundle-t3-engine.sh --pin vX.Y.Z
scripts/check-t3-live.py
npm run sync:t3-contracts -w botto-desktop
npm run typecheck -w botto-desktop
npm test -w botto-desktop
```

The first command resolves the upstream tag to its commit, reads the Node version
and published archive checksum, and stages the verified release before updating
[`scripts/t3-engine-pin.json`](../scripts/t3-engine-pin.json). Commit the pin
and synced contracts after testing. For transport changes, also run `swift test --filter T3` and
`swift test --no-parallel`. The upgrade uses the upstream release as published
and leaves any local T3 checkout untouched.

To try a specific release or nightly before updating the pin, run
`scripts/check-t3-live.py --tag vX.Y.Z` with the full upstream tag. The live check
requires an Apple Silicon Mac, Python 3.9+, and the Swift toolchain. It starts
T3 on a free loopback port with disposable data, pairs BottoCore, and checks bot
bootstrap and brain file read/write. It fails if the live test does not complete.
It reports any skipped model-backed channel operations when the disposable engine
has no models. Provider sign-in and model turns are outside this check.

Running `scripts/bundle-t3-engine.sh` with no arguments stages the current pin.
Desktop's electron-builder `afterPack` hook calls the same script with
`--embed` on the app's `Contents/Resources` before signing. First builds need
network access to GitHub. Staging is keyed by the pin file's SHA-256 under
`.artifacts/t3-engine/`, which Git ignores. Subsequent builds reuse the staged
files. Removing that cache makes the next build fetch the pinned release again.

## App bundle layout

```text
Botto.app/Contents/Resources/T3Engine/
├── t3                 upstream executable with embedded Node.js
├── client/            upstream web and pairing assets
├── node_modules/      upstream runtime dependencies and native add-ons
├── resource-monitor/  upstream helper
├── LICENSE            T3's MIT license at the pinned commit
├── NODE-LICENSE       Node.js runtime license and notices
└── pin.json           copy of the Botto engine pin
```

The upstream archive stays intact, including its web assets and adjacent native
packages. This keeps Botto's packaging independent of the server's internal
dependency layout and preserves the upstream HTTP routes. The app runs the
headless `serve` command and uses the same executable to mint Pair Phone links.

## Check engine shutdown

After `npm run package` in `Desktop/`,
`npm run package:engine-check` runs
[`scripts/check-botto-desktop-sigterm.py`](../scripts/check-botto-desktop-sigterm.py)
on `Desktop/dist/mac-arm64/Botto.app`. It covers (SIGTERM, Quit
through the system quit event, a SIGTERM-resistant child, and an engine leader
that exits on its own) with disposable data on free loopback ports, and runs in
the `desktop` CI job.
