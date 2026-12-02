# Botto verification map

Use these recipes to verify the T3 workspace, the iPhone and iPad app, and Botto Desktop.
A recipe is draft until its assertions run on the recorded target and revision. The
[verification record](../../verification.md) lists the checks actually observed.

## Capability inventory

| Feature | Recipe | Workflows |
| --- | --- | --- |
| Start | [Welcome and first run](features/start.md) | `start.first-run`, `start.demo`, `start.pair`, `start.address`, `start.qr`, `start.external` |
| Pairing | [Pairing and reconnection](features/auth.md) | `auth.access`, `auth.interruption`, `auth.recovery` |
| Space navigation | [Spaces drawer](features/inbox.md) | `inbox.find`, `inbox.activity`, `inbox.pins`, `inbox.navigation` |
| Workspace files | [Botto's page files and captures](features/library.md) | `library.navigation`, `library.outputs`, `library.captures` |
| Spaces | [Main Space and permanent Spaces](features/chats.md) | `chats.choose`, `chats.isolation`, `chats.recovery` |
| Conversation | [Send, draft, and read](features/chat.md) | `chat.send`, `chat.drafts`, `chat.history`, `chat.reading-position` |
| Requests | [Answer and stop work](features/requests.md) | `requests.approval`, `requests.question`, `requests.recovery`, `requests.stop` |
| Bot | [Set up and inspect the companion](features/bots.md) | `bots.create`, `bots.interruption`, `bots.profile` |
| Avatars | [Choose a look and observe motion](features/avatars.md) | `avatars.edit`, `avatars.setup`, `avatars.identity`, `avatars.textures`, `avatars.greeting`, `avatars.motion`, `avatars.containment` |
| Uploads | [Attach files and photos](features/uploads.md) | `uploads.file`, `uploads.photo`, `uploads.paste`, `uploads.sent`, `uploads.budget`, `uploads.retirement` |
| Rich replies | [Read interactive replies and diagrams](features/rich.md) | `rich.read`, `rich.source-expand`, `rich.zoom`, `rich.boundaries`, `rich.scroll-lifetime`, `rich.cache` |
| Artifacts | [Preview, save, and share files](features/artifacts.md) | `artifacts.preview`, `artifacts.save`, `artifacts.share`, `artifacts.recovery`, `artifacts.retirement` |
| Settings | [Settings and local data](features/settings.md) | `settings.appearance`, `settings.developer`, `settings.about`, `settings.forget`, `settings.storage-recovery` |
| Haptics | [Choose haptics and feel feedback](features/haptics.md) | `haptics.preferences`, `haptics.chat`, `haptics.sheets`, `haptics.playground` |
| Notifications | [Encrypted push verification](features/notifications.md) | `notifications.setup`, `notifications.delivery`, `notifications.previews`, `notifications.routing`, `notifications.visibility`, `notifications.removal`, `notifications.recovery` |
| Botto Desktop | [Parity with BottoMac](features/desktop.md) | `desktop.engine`, `desktop.first-run`, `desktop.spaces`, `desktop.conversation`, `desktop.requests`, `desktop.files`, `desktop.bot`, `desktop.pairing`, `desktop.notifications`, `desktop.settings`, `desktop.quit` |

Use stable workflow and assertion IDs in the evidence. An assertion ID appends
`.a1`, `.a2`, and so on to its workflow ID. Record
each selected assertion with the expected result,
observed result, and evidence. Use `passed`, `failed`, `blocked`, or
`untested`. A workflow passes after all its required assertions pass.

## Two iPhone and iPad apps

The iPhone and iPad app is moving from SwiftUI to Expo
([ADR 0019](../../adr/0019-expo-iphone-and-ipad.md)). Until the move is
finished, both apps exist and share these recipes:

- **The SwiftUI app** in `App/` (the **Botto** scheme) is the one TestFlight
  ships. It stays the TestFlight build until the Expo app replaces it there,
  and it stays in the repository until a separate decision deletes it. Its
  feature work is frozen. The recipes' steps, launch options and test links
  describe this app.
- **The Expo app** in `Mobile/` will replace it, with the same bundle ID,
  notification extension and App Store record. Each iPhone and iPad recipe ends
  with an **In the Expo app** table that names how each workflow is checked
  there.

Some names in the steps will change in the Expo app. None of these screens
exist there yet:

- The **Spaces drawer** will become the Spaces panel behind the native tab bar
  on iPhone, and the floating rail and sidebar on iPad.
- Pasting images and files into the composer will use a **Paste** action. Text
  will still paste as usual.
- The DEBUG launch options (`--demo`, `--diagram-cache-demo` and the others)
  have no Expo equivalent yet. The Expo app will get development launch
  arguments, limited to what Maestro and Jest need.

### What the Expo app has today

- `Mobile/` is an Expo SDK 58 app on React Native 0.88, using the shared
  `@botto/core` package in `packages/core/`. [Setup](../../setup.md#run-the-expo-app)
  says how to build and run it.
- Its screens run on core's in-memory fake service. The first screen lists
  the sample Spaces and opens one. `/bot` is the Botto page, and `/bot/look`
  its look picker. `/haptics-playground` is the haptics playground, in Debug
  and internal builds only. There is no welcome screen, pairing, demo choice
  or connection yet.
- `Mobile/src/t3/` adapts the shared T3 client to the Expo runtime, but
  nothing connects through it yet.
- The notification extension in `Mobile/targets/notification-service/` and
  the `botto-push` module are built, but no screen turns notifications on yet.
- Its Jest tests and core's Vitest tests run in the
  `mobile-js` CI job ([local checks](../../local-checks.md#expo-app-and-shared-core)).
- There are no Maestro flows yet. [Maestro](https://maestro.dev) is the UI
  test runner the Expo app will use in a simulator, as Playwright is for Botto
  Desktop. Each flow arrives with the screen it checks. Until then, every Expo
  row in the recipes is untested.

### Expo targets and launch modes

Run Maestro flows on an owned iPhone or iPad simulator with a development build
of `Mobile/`. Record the revision, simulator, OS and launch mode, as for the
SwiftUI app.

| Launch mode | What it gives | Status |
| --- | --- | --- |
| Fake | The scaffold's sample Spaces from core's fake service | On `main` |
| Demo | **Explore the demo**: the sample world on core's fake service | Planned |
| Isolated | Saved credentials kept in memory, so a run never reads or writes the Keychain | Planned |
| Disposable engine | A simulator paired to an owned T3 engine with a temporary `HOME` and a free port, never `~/.botto` or ports 3774 and 3775 | Planned, with pairing |
| Signed iPhone | A signed build on a physical iPhone | Planned, with Expo signing |

The **In the Expo app** tables use these checks:

- **Maestro, demo:** a Maestro flow in a simulator on the demo or the fake.
- **Maestro, engine:** a Maestro flow in a simulator paired to a disposable
  engine.
- **Signed iPhone:** a device-only check on a signed build, on an iPad too
  where the recipe asks for one. Physical QR scanning, Keychain after lock,
  pairing over LAN, Tailscale or HTTPS, APNs, haptic feel, real pinch gestures
  and VoiceOver focus and speech need one.
- **Mac only:** the workflow runs on BottoMac or Botto Desktop. The phone has
  no check for it.

## Shared setup and readiness

- Use the checked-in project, **Botto** for iOS/iPadOS 18+ and **BottoMac** for
  macOS 15+. For the Expo app, use a development build of `Mobile/`. Record the
  revision, build, signing, platform, and launch arguments. Run the tests in the
  [local checks](../../local-checks.md) on an owned target.
- Use a fresh simulator or app profile for first-run checks. Preserve existing
  accounts, state, Keychain entries, and unrelated simulator sessions.
- In the SwiftUI app choose **Explore the demo** for sample Spaces, or use the
  DEBUG `--demo` launch option. Demo exercises the client with in-memory sample
  state. A hosted test or demo run does not establish live-host persistence.
- Verify normal BottoMac first run in a dedicated macOS test account. A normal
  launch starts its server in that account's `~/.botto/t3-server`. Use an
  isolated account with a test provider so setup can create its own workspace.
- For iOS-only host checks, run a separate owned T3 instance using an explicit
  disposable data directory and project. Follow [setup](../../setup.md) to
  review the origin and connect. Open an actual Space and record the route
  and redacted environment identity.
- Use a signed device build when proving secure credential storage, physical
  QR scanning, or APNs. Use the Mac's reachable address for a physical phone.
  Test LAN, Tailscale, and an HTTPS tunnel as separate routes.

## Credentials, state, and proof

Keep tokens, tickets, pairing links, and private conversation data out of proof.
Use run-owned Spaces and files with unique names. Use 10 seconds for local
navigation, 15 seconds for local file preview, and a declared deadline for
a live host operation. Preserve the first unexpected result before retrying.

For durable claims, relaunch or refetch through a fresh client. For file export,
read the bytes independently from Files. For interrupted writes, inspect the
original Space before sending again. Use the same selected Space identity for
every readback.

Record target, revision, steps, and results. Retain logs or captures separately
from disposable state, then stop only the owned host or simulator. See the
[verification record](../../verification.md) for known limits.
