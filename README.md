<img src="App/Resources/Assets.xcassets/BottoMark.imageset/BottoMark.svg" width="72" alt="Botto bot-face mark">

# Botto

Botto is a Mac, iPhone, and iPad companion powered by T3 Code Orchestrator v2.
Your Mac runs the work. Pair your phone directly to the Mac over LAN, Tailscale,
or an HTTPS tunnel you operate.

[![iOS checks](https://github.com/sreejithraman/Botto/actions/workflows/ios.yml/badge.svg?branch=main)](https://github.com/sreejithraman/Botto/actions/workflows/ios.yml)

Use the **Main Space** to coordinate your work with Botto. Keep ongoing work
in named **Spaces** with their own history and drafts. Send files and photos,
answer approvals and questions, and preview the files Botto makes.

## Status

Botto is paused and this repository is archived. The Mac betas are no longer
available to download. Known open work is collected in
[#271](https://github.com/sreejithraman/Botto/issues/271).

## Try it

1. Run Botto Desktop [from source](Desktop/README.md). It starts its bundled
   T3 engine. See [engine setup](docs/t3-engine-bundling.md) for custom
   executable paths.
2. Name your bot and choose its face, then follow the provider setup guide if shown.
3. On the Mac, open **Pair a Phone…**. On iPhone or iPad, choose **Pair with your
   Mac** and scan the code or paste the link. Pairing uses a short-lived local
   credential and requires no T3 Cloud account.
4. Choose **Explore the demo** on iPhone or iPad to try sample Spaces without a
   Mac connection.

Botto supports macOS 15, iOS 18, and iPadOS 18 or later. See
[setup and signing](docs/setup.md) for prerequisites and connection recovery,
and [rich replies and files](docs/rich-content.md) for supported previews.

See [Routines](docs/scheduled-automation.md) to schedule work on iPhone, iPad, or Mac.

Optional [encrypted Space notifications](docs/push-notifications.md) use
an owner-operated relay and Apple signing.

## Development

See [Botto Desktop development](Desktop/README.md) to run the Electron app
from source. The iPhone and iPad Xcode project is checked in. Regenerate it with XcodeGen when
[project.yml](project.yml) changes. Debug and Internal builds include
[developer tools](docs/developer-tools.md).

```sh
./scripts/check-core.sh
```

This runs the Swift package tests and a MainActor compatibility build. See
[local checks](docs/local-checks.md), [BottoCore integration](docs/core-integration.md),
and the [verification record](docs/verification.md).

### The Expo app

The iPhone and iPad app is moving from SwiftUI to Expo
([ADR 0019](docs/adr/0019-expo-iphone-and-ipad.md)). Both apps are in the
repository during the move:

- The SwiftUI app in `App/` is the TestFlight build until the Expo app replaces
  it. Its feature work is frozen.
- The Expo app in `Mobile/` shares its rules with Botto Desktop through
  `@botto/core` in `packages/core/`. It can pair with a Mac or open a demo workspace.

Check the shared core and the Expo app from the repository root:

```sh
npm ci -w @botto/core -w @botto/mobile
npm run typecheck -w @botto/core -w @botto/mobile
npm test -w @botto/core -w @botto/mobile
```

[Run the Expo app](docs/setup.md#run-the-expo-app) builds it for a simulator.
[Local checks](docs/local-checks.md#expo-app-and-shared-core) adds the test
isolation guards that CI runs.

## License and credits

Botto is licensed under the [MIT License](LICENSE). Botto uses
[T3 Code](https://github.com/pingdotgg/t3code) and adapts work from
[Hermex](https://github.com/uzairansaruzi/hermex) by Uzair Ansar. See
[third-party notices](THIRD_PARTY_NOTICES.md) and the bundled [licenses](LICENSES/).

See the [changelog](CHANGELOG.md) for release notes,
[Contributing](CONTRIBUTING.md) for changes, and [Security](SECURITY.md) for
sensitive reports.
