# Source releases

The first Botto source release is **0.1.0**. Release tags use the `v` prefix,
for example `v0.1.0`.

[Internal TestFlight delivery](testflight.md) has a separate GitHub workflow,
signing setup, and beta acceptance path. A source release does not publish an
Apple build.

## Prepare a release

1. Start from the reviewed `main` branch. Set `Botto` and `BottoNotifications`
   to the same `MARKETING_VERSION` in `project.yml`, then
   regenerate the project with XcodeGen 2.46.0.
2. Run the [contributor checks](../CONTRIBUTING.md#check-a-change), including the
   relevant UI and file-export workflows. Verify signed T3 pairing, live Space workflows, and physical notification
   delivery separately from unsigned tests.
   Resolve failures and update the [verification record](verification.md).
3. Clone the exact candidate into a clean directory. Follow the README and run
   checks there without relying on local source checkouts or generated files.
4. Refresh any published sample-data screenshots. Review source, fixtures,
   documentation, dependencies, media, and archive metadata for private content.
   Keep credentials and signing material out of source and release assets.
5. Preserve `LICENSE`, `LICENSES/`, `THIRD_PARTY_NOTICES.md`, and component licenses.
   Keep source pins and captured-fixture provenance accurate.
6. Update the changelog with the version, actual release date, behavior changes,
   and known limitations. State experimental push prerequisites explicitly.

## Publish

1. Confirm that hosted CI passes on the exact commit to be tagged. Local results
   do not substitute for the hosted run.
2. Create an annotated version tag, such as `v0.1.0`, on that commit.
3. Publish the matching GitHub source release using the changelog entry. Include
   relevant compatibility limits and the verification scope. An App Store or
   TestFlight build is a separate distribution process.

Rebuild and recheck the candidate after any source change. An earlier screenshot
or test result does not cover later source.

## Botto Desktop releases

`Botto.app` (`com.sree.botto.mac`) is distributed outside the Mac App Store as a
Developer ID–signed, Apple-notarized `.zip` archive. Homebrew installs it from
`sreejithraman/homebrew-tap`.

- **Beta channel:** `brew install --cask sreejithraman/tap/botto@beta` (`Casks/botto@beta.rb`, GitHub prerelease tag `vX.Y.Z-beta.B`, Sparkle `<sparkle:channel>beta</sparkle:channel>`).
- **Stable channel:** `brew install --cask sreejithraman/tap/botto` (`Casks/botto.rb`, GitHub release tag `vX.Y.Z`, default Sparkle channel).
- **Versioning.** Keep the macOS `CFBundleVersion` increasing across beta and
  stable releases. Electron also uses the SemVer in `Desktop/package.json`.

### Botto Desktop beta

`v0.2.0-beta.2` is the first Electron release. The ZIP contains `Botto.app`
for Apple Silicon on macOS 15 or later. Sparkle in SwiftUI beta.1 reads the
beta item in `appcast.xml` and replaces its existing `Botto.app`. It compares
bundle builds `1` and `2` even though both show macOS version `0.2.0`. The
existing `botto@beta` cask downloads the same ZIP for Homebrew installs and
upgrades.

Once Electron is installed, Check for Updates uses `electron-updater` with
the GitHub Releases provider. On macOS, Squirrel checks the app's code signing
identity and installs the downloaded bundle on normal Quit. Beta uses
`beta-mac.yml` and can also take a newer stable release with `latest-mac.yml`.
Stable uses `latest-mac.yml`. Keep the full ZIP, its blockmap and the channel
metadata together on each release, and keep the same Developer ID team.
Electron reads the existing update preferences from the macOS bundle domain.
The beta bundle opts in to beta updates when there is no saved preference.
Keep the [Sparkle appcast](https://raw.githubusercontent.com/sreejithraman/Botto/main/appcast.xml)
reachable for people upgrading from SwiftUI. Keep signing its entries with
the key trusted by the shipped SwiftUI bundle. The release script stages the
appcast and cask for publication.

#### Prepare the release tools

Install the workspace dependencies with `npm ci`. Unpack
`Sparkle-2.9.6.tar.xz` from the [Sparkle 2.9.6 release](https://github.com/sparkle-project/Sparkle/releases/tag/2.9.6).
Set `BOTTO_GENERATE_APPCAST` to the absolute path of the extracted
`bin/generate_appcast` executable.

#### Rehearse without release credentials

From the repository root, use a scratch directory on this Mac. In the commands
below, use the intended release's version and a build greater than the latest
one in the Sparkle feed.

```sh
rehearsal="$(mktemp -d)"
python3 scripts/desktop-release.py --ad-hoc --version 0.2.0 --build 3 --output-dir "$rehearsal/desktop"
npm run package:smoke -w botto-desktop -- "$rehearsal/desktop/mac-arm64/Botto.app"
python3 scripts/desktop-release.py --dry-run --version 0.2.0 --build 3 \
  --verify-rehearsal --verify-dir "$rehearsal/desktop"
```

This creates rehearsal-only drafts. The bundle launches on the fake service
with disposable data, and the appcast uses a one-time Ed25519 key. To rehearse
the handoff, build the SwiftUI Mac app from a separate checkout of
`v0.2.0-beta.1` with signing disabled and `BOTTO_UPDATE_CHANNEL=beta`. In a
disposable copy of that app, set
`SUFeedURL` to the loopback appcast and `SUPublicEDKey` to the public key from
the rehearsal bundle. Ad-hoc sign the copy. Serve only the candidate ZIP and
a copy of the appcast that points its candidate enclosure to loopback.
Launch the SwiftUI copy with an isolated home, disable the push relay, and
leave the native engine asleep. Use **Check for Updates…**, **Install Update**,
and **Install and Relaunch**. Verify that the same app path now contains the
Electron bundle, reports the candidate build, and opens a window on the fake
service.

#### Stage the signed release drafts

After approval to use release credentials, set `BOTTO_DEVELOPER_ID_IDENTITY`
to the Developer ID Application name or Team ID in Keychain. Use the team
that signed beta.1. Set `BOTTO_NOTARY_PROFILE` to the `notarytool` Keychain
profile, and optionally set `BOTTO_NOTARY_KEYCHAIN` if it lives in a separate
keychain. With no notarytool profile set, the script uses the authenticated
`asc` CLI. Sparkle reads the `botto` account from Keychain or the key file at
`BOTTO_SPARKLE_KEY_FILE` when supplied. That key must match the public key in
the shipped SwiftUI bundle.

```sh
python3 scripts/desktop-release.py --package --version 0.2.0 --build 3 \
  --release-notes-file path/to/release-notes.txt
```

The packaging hook verifies the bundle and embedded engine, notarizes the
app and staples it before electron-builder makes the ZIP and updater metadata.
The script stages a checksum, a copy of `appcast.xml` with the notes embedded,
and `botto@beta.rb` alongside the release assets. Packaging verifies the staged
drafts and prints their proposed destinations. Recheck the saved release drafts
before publication with the same verification and the shipped Sparkle key.

```sh
python3 scripts/desktop-release.py --dry-run --version 0.2.0 --build 3 \
  --verify-dir .artifacts/desktop-v0.2.0-beta.3
```

Before a separate publication decision, repeat the upgrade with the shipped
SwiftUI beta.1 ZIP and the finished, notarized Electron ZIP. Keep the SwiftUI
bundle intact. Pass `-SUFeedURL http://localhost:<port>/appcast.xml` as a
launch argument to the SwiftUI executable and point the candidate enclosure at
the same loopback server. Use disposable home directories and leave the SwiftUI
engine asleep. Let Sparkle finish staging and quit normally. Launch Electron
from the replaced path on the fake service with `BOTTO_DESKTOP_SERVICE=fake`,
`BOTTO_DESKTOP_USER_DATA` set to a scratch directory, and `BOTTO_DISABLE_UPDATES=1`.
Verify the installed signature and notarization ticket. Run the signed Squirrel
fixture separately with `npm run test:update -w botto-desktop`.

Confirm that the approved ZIP and matching metadata are reachable before making
the corresponding appcast entry or Homebrew cask visible. A fix after
publication needs a greater build number and a newer Electron version for
installed users to receive it.
