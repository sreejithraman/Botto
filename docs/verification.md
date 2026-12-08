# Verification

## T3 workspace checks

Use the [verification map](agents/verification/index.md) for current setup and
acceptance. The T3-only code has separate proof for the Swift package, hosted
iOS workspace and Demo, and BottoMac. Run these command checks on the revision
being reviewed.

- `swift test --filter T3` and `swift test --no-parallel`
- iOS `build-for-testing` and hosted T3 workspace, Demo, and launch tests on an
  owned simulator
- BottoMac tests on macOS

Signed physical iPhone pairing over LAN, Tailscale, or a public HTTPS tunnel
and background APNs delivery require their own evidence.

These iOS workspace checks cover SwiftUI in `App/`. The Expo results are
recorded in the parity gate below.

## Expo iPhone and iPad parity gate

W83 compares Expo with the frozen SwiftUI app at `8a450b8e`. The iPhone 17 Pro
and iPhone SE (3rd generation) use iOS 27.0. The iPad Air 11-inch (M4) and
iPad Pro 13-inch (M5) use iPadOS 27.0. Simulator builds for the parity
gate are local. Live checks use the pinned T3 engine on a disposable loopback
port with a temporary home, without a model provider. Demo and paired fixtures
use in-memory data.

Paths below are relative to the program record's `reports/W58-proof/W83/`.
The [Mobile Jest job](https://github.com/sreejithraman/Botto/actions/runs/47745335524/job/146385745549)
passed 492 tests in 49 suites at the same revision. Where the development
launcher intervened, a scratch copy of the existing Maestro flow selected its
embedded bundle before running the original assertions.

The [hosted mobile iOS job at the product revision](https://github.com/sreejithraman/Botto/actions/runs/47745335524/job/146385745567)
passed the iPhone fixture Photos flow. Its iPad install timed out before the
smoke ran (W114-F1, assigned to W119). The local iPad replays below are
separate evidence.

The iPad mini (5th generation) uses iPadOS 26.5 for the clean launch,
SwiftUI upgrade, and pairing-link checks. That lease uses an embedded
Expo Release bundle and starts empty.

### Verification recipes

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| [start](agents/verification/features/start.md) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and disposable engine baseline | `8a450b8e` | passed with gaps | `fixture-pairing-link/replay.json`, `fixture-first-run/replay.json`, `swiftui-pair-http-consent.png`, `se-settings-demo/replay.json`, `hosted-assertions-index.log`, `ios-26-5/expo-fresh-welcome.png`, `ios-26-5/expo-fresh-welcome.txt`, `ios-26-5/settings-demo-entered.txt`, `ios-26-5/settings-demo-left.txt`. Welcome, link review, first run and the Settings demo round trip passed in the simulator. SwiftUI handled HTTP consent on the disposable engine. Native Expo fresh exchange and real camera need a separate target |
| [auth](agents/verification/features/auth.md) | iPad mini 5, iPadOS 26.5, Expo Release and disposable engine | `8a450b8e` | passed with gaps | `ios-26-5/auth-before.txt`, `ios-26-5/auth-offline.txt`, `ios-26-5/auth-engine-restarted.txt`, `ios-26-5/auth-reconnected.txt`, `ios-26-5/d15-return-from-second.txt`. Pairing and relaunch kept Main and the draft. An offline cold launch briefly showed the fresh Space page, and restarting the same engine restored Main and the exact draft. Canceling pairing review kept the working identity. Redirect and interrupted exchange remain untested |
| [inbox](agents/verification/features/inbox.md) | iPhone SE, iPhone 17 Pro, iPad Air 11 and iPad Pro 13 | `8a450b8e` | passed with gaps | `iphone-17-pro-light/replay.json`, `iphone-se-dark/replay.json`, `ipad-air-landscape-light/replay.json`, `ipad-pro-portrait-light/replay.json`, `ipad-edge/pro-portrait-edge-replay.json`, `more-fixture-evidence.md`. Fixture order, overflow, sidebars, and synthetic edge gestures passed. Panel selection has W83-F2 and controls differ per W83-F4. Full live activity is open |
| [library](agents/verification/features/library.md) | Expo iPhone 17 Pro, disposable engine | `8a450b8e` | passed with gaps | `expo-near-limit-search.txt`, `near-limit/summary.txt`, `hosted-assertions-index.log`. Search found both workspace outputs and the reader displayed them. Exact offline capture scope and native readback are untested |
| [chats](agents/verification/features/chats.md) | Expo iPhone SE and iPhone 17 Pro | `8a450b8e` | passed with gaps | `se-iphone-space-management/replay.json`, `iphone-17-pro-light/replay.json`, `fixture-space-draft-survives-relaunch/replay.json`, `hosted-assertions-index.log`. Pin, reorder, creation and rename were observed. Already-read selection stopped the management flow before archive/restore. Demo draft relaunch and live recovery remain open |
| [chat](agents/verification/features/chat.md) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-working-menu/accessibility-tree.txt`, `expo-debug-upgraded-main.png`, `fixture-space-draft-survives-relaunch/replay.json`, `hosted-assertions-index.log`, `fixture-limits.log`. Demo messages and working-state Menu, and a paired draft upgrade, ran. Demo relaunch replay stopped at draft visibility. Provider-dependent streaming, native selection and complete queued actions remain open |
| [requests](agents/verification/features/requests.md) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-space-demo-approval/replay.json`, `fixture-working-menu/accessibility-tree.txt`, `hosted-assertions-index.log`, `fixture-limits.log`. Demo approval and the Stop menu entry were observed. Jest covers exact questions, approvals and draft retention. Live provider outcomes and Stop recovery remain untested |
| [bots](agents/verification/features/bots.md) | iPhone and iPad map | `8a450b8e` | untested | `fixture-first-run/replay.json`, `hosted-assertions-index.log`. The bots recipe marks its checks Mac-only. Phone first run passed in start.pair and the Botto page has Jest coverage |
| [avatars](agents/verification/features/avatars.md) | iPhone SE and iPhone 17 Pro, fixture | `8a450b8e` | passed with gaps | `se-avatars-saves/replay.json`, `se-avatars-surprise/replay.json`, `se-avatars-draft/replay.json`, `se-avatars-sample/replay.json`, `fixture-first-run/replay.json`, `hosted-assertions-index.log`, `fixture-avatars-greeting/replay.json`, `ios-26-5/largest-text-size.json`, `largest-type-ios-26-5/replay.json`, `largest-type-ios-26-5/00-screenshot.png`, `largest-type-ios-26-5/01-screenshot.png`. Save, Surprise, sample and first run passed. The iPad replay reached all look controls at the largest Dynamic Type size. Greeting stopped on its post-tap matcher. Engine look readback and Low Power stills remain open |
| [uploads](agents/verification/features/uploads.md) | Expo iPad Air 11, iPadOS 27.0 | `8a450b8e` | blocked | `ipad-air-keyboard/staged.txt`, `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`, `ipad-air-phpicker-unavailable.png`. Native Files staging and text Paste passed. Native photo selection and the complete attachment budget and retirement paths are pending |
| [rich](agents/verification/features/rich.md) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | failed | `fixture-rich-interactive-replies/replay.json`, `fixture-rich-diagram-scroll/replay.json`, `hosted-assertions-index.log`. Inline interactive HTML updated and the diagram rendered. The HTML source action and the scroll-return target stopped their replays before source, expand and zoom could be verified |
| [artifacts](agents/verification/features/artifacts.md) | Expo iPhone 17 Pro, iOS 27.0 and hosted Jest | `8a450b8e` | passed with gaps | `fixture-artifacts-preview-share/replay.json`, `fixture-artifacts-save/replay.json`, `fixture-artifacts-save/02-screenshot.png`, `near-limit/summary.txt`, `hosted-assertions-index.log`. Native text, PDF, image, system share sheet, Save to Files and original text readback passed. Full Quick Look format coverage and offline capture retirement remain open |
| [settings](agents/verification/features/settings.md) | iPhone 17 Pro upgrade and hosted Mobile Jest | `8a450b8e` | passed with gaps | `hosted-mobile-js.log`, `hosted-assertions-index.log`, `expo-upgraded-settings.txt`, `se-settings-demo/replay.json`, `ios-26-5/expo-settings-after-upgrade.txt`, `ios-26-5/settings-internal.txt`, `ios-26-5/settings-licenses.txt`, `ios-26-5/settings-demo-entered.txt`, `ios-26-5/settings-demo-left.txt`. Dark and Subtle migrated. Internal Settings exposed Developer, the public build hid it, the installed licenses opened, and demo entry and exit preserved the paired draft. Forget and unreadable storage still rely on Jest |
| [haptics](agents/verification/features/haptics.md) | iPad mini 5, iPadOS 26.5, Expo internal Release and hosted Jest | `8a450b8e` | passed with gaps | `ios-26-5/haptics-playful.txt`, `ios-26-5/haptics-interrupted-taps.json`, `ios-26-5/haptics-after-interrupt.txt`, `ios-26-5/haptics-background.json`, `ios-26-5/haptics-return.txt`, `ios-26-5/haptics-reset.txt`, `ios-26-5/haptics-fresh-event.txt`, `hosted-assertions-index.log`. Playground preferences, direct-input interruption, background return and a fresh event after resetting the app were observed. Policy tests passed. The device needs to confirm native engine reset and feel |
| [notifications](agents/verification/features/notifications.md) | Signed iPhone | `8a450b8e` | untested | `prebuild-shape.log`, `extension-embedding.log`, `hosted-mobile-js.log`, `expo-swift-push.log`. Local native Expo package passed seven push preview and vault tests. Jest coordinator and prebuild checks passed. Actual registration, preserved pairing, delivery, and taps require the signed G1 target |

### Parity inventory

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| Platform configuration (start) | Expo and SwiftUI simulator builds | `8a450b8e` | passed | `platform-shape.log`, `prebuild-shape.log`, `extension-embedding.log`. Compared generated metadata and verified the app embeds one extension. Device signing and route delivery remain in G1 |
| Internal build configuration (settings.developer, haptics.playground) | iPad mini 5, iPadOS 26.5, Expo internal Release and public Expo Release | `8a450b8e` | passed | `ios-26-5/internal-manifest.txt`, `ios-26-5/haptics-playground.txt`, `ios-26-5/expo-settings-after-upgrade.txt`. Internal Expo Release opened the guarded playground. Public Release Settings omitted Developer and the guard passed in Jest |
| Initial Space selection (inbox.navigation, chats.choose) | iPhone 17 Pro paired profile and shell fixture | `8a450b8e` | untested | `expo-debug-upgraded-settled.txt`, `iphone-17-pro-light/00-screenshot.png`, `hosted-assertions-index.log`. The upgraded paired profile reopened Main. Initial selection with all combinations of Needs you, busy and newest remains untested in the simulator |
| Welcome and saved setup recovery (start.first-run, settings.storage-recovery) | Hosted Mobile Jest, saved setup fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Welcome offers pairing and demo. Retry recovers an unreadable setup and an older setup can be forgotten |
| First-run name and look (start.pair, avatars.setup) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture | `8a450b8e` | passed | `fixture-first-run/replay.json`. First run accepted the fixture name and appearance and reached the workspace |
| Connection status, notices, and disabled actions (auth.interruption, auth.recovery) | Hosted Mobile Jest, interrupted connection fixture | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. An unreachable saved Mac still opens the workspace and offers recovery. Connection-required actions stay gated |
| Pairing sheet, review, consent, and completion (start.pair, start.address) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and disposable SwiftUI engine baseline | `8a450b8e` | passed with gaps | `fixture-pairing-link/replay.json`, `swiftui-pair-http-consent.png`, `hosted-assertions-index.log`. The Expo pairing replay shows link paste, exact destination review and Cancel. The first-run fixture and SwiftUI HTTP consent ran separately. Real Expo address changes, new exchange and connected feedback need the live or signed target |
| Camera QR and denied permission (start.qr) | Hosted Mobile Jest scanner fixture and signed iPhone | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Denied-permission handling is covered in Jest. Physical camera scanning waits for G1 |
| Photo-library QR (start.qr) | Hosted Mobile Jest scanner fixture | `8a450b8e` | blocked | `hosted-mobile-js.log`, `hosted-assertions-index.log`, `ipad-air-phpicker-unavailable.png`. The scanner tests passed. iPadOS could not load the Photos library for a real QR import |
| Pairing URLs, route limits, exchange, and re-pair (auth.access, auth.recovery) | Hosted core and Mobile fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Link parsing, routing and exchange policy ran in tests. Full live fail-over and re-pair identity remain open |
| External pairing deep link (start.external, D15) | iPad mini 5, iPadOS 26.5, Expo Release and iPhone 17 Pro fixture | `8a450b8e` | passed with gaps | `ios-26-5/d15-first-warm.txt`, `ios-26-5/d15-second-reviewed.txt`, `d15-cold-pair-ios-26-5/replay.json`, `fixture-pairing-link/replay.json`. External links reached exact review destinations. Both upgraded cold links landed on Main, and warm retry succeeded. The exact replay stopped at the system confirmation |
| Existing Keychain connection (auth.access, D3, O4) | iPhone 17 Pro, disposable engine | `8a450b8e` | passed | `swiftui-paired-relaunch.txt`, `expo-debug-upgraded-settled.txt`, `swiftui-rollback-main.txt`, `ios-26-5/d15-first-cold.png`, `ios-26-5/expo-settings-after-upgrade.txt`. The paired Main opened after both installs and kept the same draft |
| Demo sample world and switching (start.demo, requests.approval, rich.read) | iPhone SE, iPhone 17 Pro and iPad mini 5 | `8a450b8e` | passed | `ios-26-5/settings-demo-entered.txt`, `ios-26-5/settings-demo-left.txt`, `fixture-space-demo-approval/replay.json`, `se-settings-demo/replay.json`. iPadOS 26.5 entered Milo, showed the expected opening transcript, and returned to the exact paired draft. Earlier iPhone replay stopped on its text matcher |
| Development launch fixtures (start.demo, chat.history) | Expo Debug with embedded JavaScript | `8a450b8e` | passed | `expo-build-identities.log`, `iphone-se-light/replay.json`, `ipad-air-landscape-light/replay.json`. The paired launch preset and extra pin fixture launched and exercised the existing flows |
| Spaces ordering, pins, and activity (inbox.pins, inbox.activity, inbox.navigation) | iPhone SE, iPhone 17 Pro, iPad Air 11 and iPad Pro 13 | `8a450b8e` | passed with gaps | `iphone-17-pro-light/replay.json`, `iphone-se-dark/replay.json`, `ipad-air-landscape-light/replay.json`, `ipad-pro-portrait-light/replay.json`, `more-fixture-evidence.md`, `hosted-assertions-index.log`. Pin order and overflow positions passed in both themes. The panel highlight can follow a row after pin changes (W83-F2). Full live activity is untested |
| Create, rename, pin, archive, and mark read (chats.choose, chats.isolation, inbox.pins) | iPhone SE, paired fixture | `8a450b8e` | blocked | `se-iphone-space-management/replay.json`. Create, rename, pin and unpin passed. The replay asked to Mark as read on an already-read row and did not reach archive, unarchive or search |
| Spaces and output file search (inbox.find, library.outputs) | Expo iPhone 17 Pro, disposable engine | `8a450b8e` | passed with gaps | `expo-near-limit-search-entry.txt`, `expo-near-limit-search.txt`, `near-limit/summary.txt`, `hosted-assertions-index.log`. Search found both named workspace outputs. Complete live Space search and mixed result ordering remain untested |
| While you were away (inbox.activity) | Expo simulator fixture and hosted tests | `8a450b8e` | untested | `hosted-assertions-index.log`, `fixture-limits.log`. No completed simulator readback for While you were away after real activity |
| Cache-first activity and prior state (inbox.activity, chats.recovery) | Hosted Mobile Jest, space cache | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`, `ios-26-5/auth-before.txt`, `ios-26-5/auth-offline.txt`, `ios-26-5/auth-engine-restarted.txt`, `ios-26-5/auth-reconnected.txt`. Hosted Jest passed cache rules. The offline simulator capture showed the fresh Space page. Restarting the same engine restored Main and its exact draft. Prior working and waiting cues need more proof |
| Space icon picker, drawing, redraw, and description (inbox.navigation) | iPhone SE, paired fixture | `8a450b8e` | passed | `se-space-icons/replay.json`. The existing glyph, first-letter, drawing, redraw and description flow completed |
| Conversation header and Botto page (chat.reading-position, bots.profile) | iPhone 17 Pro, paired fixture and hosted Jest | `8a450b8e` | passed with gaps | `iphone-17-pro-light/00-screenshot.png`, `iphone-se-light/01-main.png`, `hosted-assertions-index.log`. Header renders the title, face and activity and can open the Botto page in tests. Main showed Garden plan in the fixture (W83-F5). Live cue timing remains untested |
| Transcript virtualization, position, and missing history (chat.history, chat.reading-position) | iPad Air 11 and hosted Mobile Jest | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`, `ipad-air-morph/closed.txt`. The missing-history notice was visible. Full scroll position and streaming measurements remain open |
| Markdown, code, and selection (chat.history, rich.read) | Hosted Mobile Jest transcript fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Reply blocks rendered in component tests. Native multi-paragraph selection is open |
| Work details and tool rows (chat.history, requests.stop) | Hosted Mobile Jest, transcript fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The same tool group opens one sheet, expands payload, and retires the sheet when the group disappears |
| Composer, model, and working action Menu (chat.send, requests.stop, W110-F1) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and iPad Air 11 | `8a450b8e` | passed with gaps | `fixture-working-menu/accessibility-tree.txt`, `real-paste/light-after.png`, `ipad-air-portrait-light/00-screenshot.png`, `hosted-assertions-index.log`. The real native composer Menu tree exposes Steer, Queue and Stop response. The model chip has a colour gap on iPad (W83-F3). Actual VoiceOver speech and live provider turns remain open |
| Composer paste from the clipboard (uploads.paste, W110-F1) | Expo iPad Air 11, both themes | `8a450b8e` | untested | `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`, `hosted-mobile-js.log`. Native text Paste passed. Image and file payloads have Jest coverage and still need native clipboard proof |
| Drafts across Spaces and relaunches (chat.drafts, O4) | iPhone 17 Pro, paired upgrade and demo fixture | `8a450b8e` | passed with gaps | `swiftui-draft-before-upgrade.png`, `expo-debug-upgraded-main.png`, `swiftui-rollback-main.txt`, `fixture-space-draft-survives-relaunch/replay.json`, `hosted-assertions-index.log`. Paired draft survived both app replacements. The isolated demo draft replay stopped at the first post-relaunch visibility assertion |
| Send, steer, queue, stop, and operation IDs (chat.send, requests.stop) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-working-menu/accessibility-tree.txt`, `fixture-working-menu/replay.json`, `hosted-assertions-index.log`, `fixture-limits.log`. Fixture sends produced transcript text and a working turn with the action Menu. Jest covers receipt and operation IDs. Real provider outcomes and a full Queue/Stop run remain open |
| Queued list, edits, and announcements (chat.send, requests.recovery) | Hosted Mobile Jest, working conversation fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Queue editing and Keep as draft passed. Native announcement delivery is still open |
| Subscriptions and bounded history (chat.history, inbox.activity) | Hosted core and Mobile Jest conversation fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Subscription and bounded history tests ran. Full live stream and reading-position proof need a provider |
| Approvals, questions, and retained drafts (requests.approval, requests.question, requests.recovery) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-space-demo-approval/replay.json`, `hosted-assertions-index.log`, `fixture-limits.log`. The demo approval was answered in the simulator. Jest covered questions, draft preservation and unsupported fallback. Live grants and tool outcomes remain open |
| Per-Space model selection (chat.send, chats.isolation) | iPad Air 11, iPad Pro 13, iPhone 17 Pro and hosted Jest | `8a450b8e` | passed with gaps | `ipad-air-portrait-light/00-screenshot.png`, `iphone-17-pro-light/00-screenshot.png`, `hosted-assertions-index.log`. The chooser and model state have Jest coverage. Native chips differ in colour (W83-F3). Live selection and Space isolation with a provider remain untested |
| Routine Run and Skip (requests.question, bots.profile) | Hosted Mobile Jest, routine fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Run and Skip each answer the current routine through the shared service |
| Retry opening the Space (chats.recovery) | Hosted Mobile Jest, conversation fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Retry reopens the current Space exactly once and preserves a draft across a failed reopen |
| Attachment pickers, staging, budgets, cancellations, and sent deck (uploads.file, uploads.photo, uploads.paste, uploads.sent, uploads.budget, uploads.retirement) | Expo iPad Air 11, slim iPadOS 27.0 lease | `8a450b8e` | blocked | `ipad-air-keyboard/staged.txt`, `ipad-air-photo-import.log`, `ipad-air-phpicker-unavailable.png`, `hosted-mobile-js.log`. Native Files staging passed. Photo selection was blocked by the simulator library |
| Rich syntax and file references (rich.read, library.outputs) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-rich-interactive-replies/replay.json`, `hosted-assertions-index.log`. The simulator opened the interactive HTML and its update control worked. Formula, file reference and parsing cases have Jest coverage |
| Isolated rendering and cache (rich.boundaries, rich.scroll-lifetime, rich.cache) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | passed with gaps | `fixture-rich-interactive-replies/replay.json`, `fixture-rich-diagram-scroll/replay.json`, `hosted-assertions-index.log`. The file preview accepted interaction and the diagram initially rendered. The scroll-return flow stopped looking for the inline HTML after scrolling away. Cache and boundary rules have Jest coverage |
| Source, Expand, Zoom, and Fit (rich.source-expand, rich.zoom) | iPhone 17 Pro, iOS 27.0, isolated Expo fixture and hosted Jest | `8a450b8e` | failed | `fixture-rich-interactive-replies/replay.json`, `fixture-rich-diagram-scroll/replay.json`, `hosted-assertions-index.log`. The replays stopped before completing source, expand and zoom. HTML source was unavailable at the replay step following the successful update |
| Reader formats, paging, zoom, and Quick Look (artifacts.preview, W108-F1) | Expo iPhone 17 Pro, iOS 27.0 and SwiftUI comparator | `8a450b8e` | passed with gaps | `fixture-artifacts-preview-share/replay.json`, `fixture-artifacts-preview-share/01-screenshot.png`, `fixture-artifacts-preview-share/03-screenshot.png`, `near-limit/summary.txt`. The reader showed text, PDF and image on native replay. Expo also read both near-limit files. Quick Look formats, image gestures and SwiftUI timing remain open |
| Save and share files (artifacts.save, artifacts.share) | Expo iPhone 17 Pro, iOS 27.0 | `8a450b8e` | passed | `fixture-artifacts-preview-share/replay.json`, `fixture-artifacts-preview-share/02-screenshot.png`, `fixture-artifacts-save/replay.json`, `fixture-artifacts-save/02-screenshot.png`. The system share sheet opened. Save to Files wrote the text fixture and iOS Files reopened the exact sample text |
| Offline file captures (library.captures, artifacts.recovery, artifacts.retirement) | Hosted Mobile Jest, offline capture fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Offline capture and retirement logic passed in Jest. Native file and blob readback is open |
| Output versus reference, size limits, and Made by Botto (library.navigation, library.outputs, W108-F1) | iPhone 17 Pro, disposable engine | `8a450b8e` | untested | `near-limit/summary.txt`, `expo-near-limit-search.txt`, `near-limit/swiftui-first-probe/swiftui-ascii.png`. The near-limit log files appeared as outputs and rendered in Expo. Over-limit exclusion and output versus reference scope remain open |
| Botto page and editing (bots.profile, library.navigation, avatars.edit) | Hosted Mobile Jest, Botto page fixture | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The page and service-write cases passed. Native and conflict-readback coverage is incomplete |
| Look v2, catalog, and small-face rule (avatars.edit, avatars.identity, avatars.containment) | iPhone SE, paired fixture | `8a450b8e` | untested | `se-avatars-saves/replay.json`, `se-avatars-sample/replay.json`, `hosted-mobile-js.log`. Save and reopen flows passed. The small-face runtime checks were not exercised |
| Activity motion, Reduce Motion, and Low Power stills (avatars.motion, W74-F3) | iPad Air 11 and hosted Mobile Jest | `8a450b8e` | blocked | `low-power-search.txt`, `low-power-battery-search.txt`, `hosted-mobile-js.log`. Motion policy tests ran. Low Power stills remain for a target exposing the control |
| Look, Surprise, keep chips, sample, and greeting (avatars.edit, avatars.greeting, avatars.textures) | iPhone SE and iPhone 17 Pro | `8a450b8e` | passed with gaps | `se-avatars-saves/replay.json`, `se-avatars-surprise/replay.json`, `se-avatars-sample/replay.json`, `fixture-first-run/replay.json`, `hosted-assertions-index.log`, `fixture-avatars-greeting/replay.json`. Save, Surprise, sample, and first-run appearance passed. Greeting is covered in Jest but the post-tap accessibility assertion failed on the simulator |
| Haptic modes, streaming, and policies (haptics.preferences, haptics.chat) | Hosted Mobile Jest, haptic policy fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The policy tests cover modes and scoped conversation feedback. Hardware feel stays in G1 |
| Haptic impacts, Knock, and Ta-da (haptics.playground, W75-F4) | iPad mini 5, iPadOS 26.5, Expo internal Release and hosted Jest | `8a450b8e` | passed with gaps | `ios-26-5/haptics-playful.txt`, `ios-26-5/haptics-interrupted-taps.json`, `ios-26-5/haptics-after-interrupt.txt`, `ios-26-5/haptics-background.json`, `ios-26-5/haptics-return.txt`, `ios-26-5/haptics-reset.txt`, `ios-26-5/haptics-fresh-event.txt`, `hosted-assertions-index.log`. The simulator accepted Playful Celebration and Needs you events across the reset and foreground transitions. Native engine reset and tactile impacts remain in G1 |
| Encrypted notifications (notifications.setup, notifications.delivery, notifications.previews, notifications.routing, notifications.visibility, notifications.removal, notifications.recovery) | Expo simulator prebuild and hosted Mobile Jest | `8a450b8e` | untested | `prebuild-shape.log`, `hosted-mobile-js.log`, `expo-swift-push.log`. Local native Expo package passed seven push preview and vault tests. Jest coordinator and prebuild checks passed. Actual registration, preserved pairing, delivery, and taps require the signed G1 target |
| Settings and local data (settings.appearance, settings.developer, settings.about, settings.forget, settings.storage-recovery) | iPhone 17 Pro upgrade and hosted Mobile Jest | `8a450b8e` | passed with gaps | `hosted-mobile-js.log`, `hosted-assertions-index.log`, `expo-upgraded-settings.txt`, `se-settings-demo/replay.json`, `ios-26-5/expo-settings-after-upgrade.txt`, `ios-26-5/settings-internal.txt`, `ios-26-5/settings-licenses.txt`, `ios-26-5/settings-demo-entered.txt`, `ios-26-5/settings-demo-left.txt`. Appearance and Touch migrated, About opened its licenses, and demo enter and leave kept the draft. Forget, revocation and unreadable setup have partial component coverage |
| Developer menu and playground (haptics.playground, settings.developer) | iPad mini 5, iPadOS 26.5, Expo internal Release and hosted Jest | `8a450b8e` | passed | `ios-26-5/haptics-playground.txt`, `ios-26-5/internal-manifest.txt`, `hosted-assertions-index.log`. The internal app opened the native Haptics playground. Jest covers the internal Developer link and public exclusion |
| Accessibility, type size, targets, and modal dismissal (avatars.containment, inbox.navigation, W110-F1) | iPhone 17 Pro, iPad Air 11 and iPad Pro 13 | `8a450b8e` | passed with gaps | `fixture-working-menu/accessibility-tree.txt`, `ipad-air-morph/reduce-motion/contact-sheet.png`, `ipad-air-landscape-light/replay.json`, `ipad-pro-portrait-dark/replay.json`, `hosted-assertions-index.log`, `ios-26-5/largest-text-size.json`, `largest-type-ios-26-5/replay.json`. Modal dismissal, native menu identifiers, the Reduce Motion crossfade and the largest Dynamic Type look controls passed. Motion and largest type were checked separately. VoiceOver focus and speech remain open |
| Appearance and touch defaults in place (settings.appearance, haptics.preferences, D3, O4) | iPhone 17 Pro, disposable engine | `8a450b8e` | passed | `swiftui-paired-settings-before-upgrade.txt`, `expo-upgraded-settings.txt`, `ios-26-5/expo-settings-after-upgrade.txt`. Dark, Subtle and streaming off carried over in place |

### Batched simulator checks

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| W75-F4 | iPad mini 5, iPadOS 26.5, Expo internal Release | `8a450b8e` | passed with gaps | `ios-26-5/haptics-playful.txt`, `ios-26-5/haptics-interrupted-taps.json`, `ios-26-5/haptics-after-interrupt.txt`, `ios-26-5/haptics-background.json`, `ios-26-5/haptics-return.txt`, `ios-26-5/haptics-reset.txt`, `ios-26-5/haptics-fresh-event.txt`. Tapped Celebration in Playful, then submitted Selection after a 30 ms interval. The avatar returned from the background in Selection with no visible replay. Relaunch reset it to Ready and a fresh Needs you event was accepted. A hardware Core Haptics reset and tactile output remain untested |
| W95-F2 | iPad Air 11, iPadOS 27.0 | `8a450b8e` | passed with gaps | `ipad-air-morph/opening/contact-sheet.png`, `ipad-air-morph/closing/contact-sheet.png`, `ipad-air-morph/reduce-motion/contact-sheet.png`, `ipad-air-morph/air-sidebar-top-left-2x.png`. Eight timestamped frames show each direction. Eight Reduce Motion frames show intermediate opacities. The sidebar corner is a 2× crop. The settled corner profile and two mid-morph details are tracked in W83-F1 and W83-F5 |
| W95-F4 | iPad Air 11, iPadOS 27.0, portrait | `8a450b8e` | passed with gaps | `ipad-air-keyboard/before.png`, `ipad-air-keyboard/after.png`, `ipad-air-keyboard/after-close.png`, `ipad-air-keyboard/after-close.txt`. Opening the floating sidebar dismissed the keyboard. Both staged Files tiles survived closing it. The last image is a later frame from the same lease. Tile names are middle-truncated (W83-F5) |
| W110-F1 appearance | iPhone 17 Pro, iPad Air 11 and iPad mini 5 on both apps | `8a450b8e` | passed with gaps | `swiftui-composer-light.png`, `swiftui-composer-dark.png`, `real-paste/light-before.png`, `real-paste/dark-before.png`, `ios-26-5/swiftui-draft-before.png`, `ios-26-5/d15-first-cold.png`. Expo exposes dedicated Paste beside Add. SwiftUI uses the native text view interaction. Matching dark captures on the same iPad supplement the light and dark captures across two device sizes. Glyph differences appear in W83-F5 |
| W110-F1 paste | Expo iPad Air 11, both themes | `8a450b8e` | passed | `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`. The native control inserted the simulator clipboard text into the composer |
| W110-F1 Add tree | Expo iPad Air 11 and iPhone 17 Pro, simulator tree | `8a450b8e` | passed with gaps | `real-paste/light-focused.txt`, `real-paste/dark-focused.txt`, `expo-debug-upgraded-settled.txt`. The iPad tree exposes Add attachment. The iPhone XCTest tree also includes an Add image child. Actual VoiceOver focus and speech remain untested |
| W110-F1 working menu tree | iPhone 17 Pro, iOS 27.0, isolated Expo fixture | `8a450b8e` | passed with gaps | `fixture-working-menu/accessibility-tree.txt`, `fixture-working-menu/replay.json`. The XCTest tree exposes Steer message as the menu trigger and shows Steer, Queue and Stop response. Actual VoiceOver focus order and speech remain open |
| W110-F1 caret | Expo iPad Air 11, both themes | `8a450b8e` | passed | `real-paste/light-caret.txt`, `real-paste/dark-caret.txt`. The next typed exclamation mark followed the inserted text in both themes |
| W116-D1 | iPad Air 11 on 27.0 and iPad mini 5 on 26.5, slim leases | `8a450b8e` | blocked | `ipad-air-photo-import.log`, `ipad-air-phpicker-unavailable.png`, `ipad-air-after-phpicker-cancel.txt`, `hosted-mobile-ios-failure.log`, `ios-26-5/photo-import.log`. The native picker opened and canceled. iPadOS 27.0 and 26.5 slim leases both rejected photo import with PHPhotosErrorDomain 3301. The hosted fixture passed selection, cancel, Cancel All and send |
| W117-F3 landscape | iPad Air 11 and iPad Pro 13, iPadOS 27.0, light and dark | `8a450b8e` | passed | `ipad-air-landscape-light/replay.json`, `ipad-air-landscape-dark/replay.json`, `ipad-pro-landscape-light/replay.json`, `ipad-pro-landscape-dark/replay.json`. Both close-spaces steps returned to the rail in all four runs |
| W117-F3 pushed portrait | iPad Pro 13, iPadOS 27.0, light and dark | `8a450b8e` | passed | `ipad-pro-portrait-light/replay.json`, `ipad-pro-portrait-dark/replay.json`. Both replays used close-spaces and returned to the rail beside the same conversation |
| W113-F1 | iPad Pro 13, iPadOS 27.0, 1032 pt portrait | `8a450b8e` | passed | `ipad-edge/pro-portrait-edge-replay.json`, `ipad-edge/pro-outside-closed.png`, `ipad-edge/pro-inside-open.png`. A synthesized swipe starting at 1 percent (about 10 pt) opened the sidebar. Starting at 2 percent (about 21 pt) left it closed. The implementation uses a 20 pt hit band and 24 pt travel |
| W74-F3 | iPad Air 11, iPadOS 27.0 | `8a450b8e` | blocked | `ipad-air-system-settings.txt`, `low-power-search.txt`, `low-power-battery-search.txt`. Settings showed no Battery or Low Power Mode control on this simulator. Verify stills under G1 |
| W108-F1 | iPhone 17 Pro, disposable engine | `8a450b8e` | blocked | `near-limit/summary.txt`, `near-limit/swiftui-close-retry.json`, `near-limit/swiftui-first-probe/swiftui-ascii.png`. Matching 26,213,376-byte files. Expo first-viewport waits returned at 26.553 s for ASCII and 45.708 s for Unicode, with observed app peak RSS of 1,185,184 and 1,678,720 KiB. SwiftUI displayed ASCII (observed peak 1,245,264 KiB), then its runner timed out on the text barrier and close retry. Comparable latency and SwiftUI Unicode remain open |
| D3 upgrade | iPad mini 5, iPadOS 26.5, Expo Release over paired SwiftUI | `8a450b8e` | passed | `ios-26-5/swiftui-draft-before.png`, `ios-26-5/swiftui-settings-selected.txt`, `ios-26-5/d15-first-cold.png`, `ios-26-5/expo-settings-after-upgrade.txt`. SwiftUI paired to the disposable engine. Expo opened Main and recovered its exact draft, Dark, Subtle and streaming off |
| D3 fresh | iPad mini 5, iPadOS 26.5, Expo Release | `8a450b8e` | passed | `ios-26-5/expo-fresh-welcome.png`, `ios-26-5/expo-fresh-welcome.txt`, `expo-release-build-identity.log`. A blank lease installed the Release app and opened to unpaired Welcome with Pair with your Mac and Explore the demo |
| D15 | iPad mini 5, iPadOS 26.5, Expo Release over paired SwiftUI | `8a450b8e` | passed with gaps | `d15-cold-pair-ios-26-5/replay.json`, `ios-26-5/d15-first-cold.png`, `ios-26-5/d15-first-warm.txt`, `ios-26-5/d15-second-cold.png`, `ios-26-5/d15-second-reviewed.txt`, `ios-26-5/d15-return-from-second.txt`. The unchanged Maestro replay stopped at the first iOS Open confirmation with the app still closed. The bound driver accepted it. Both cold links reached Main and their warm retries opened review of the exact origins. Each Cancel restored the paired draft without redeeming a code |
| O4 connected upgrade and install-back | iPhone 17 Pro, disposable engine | `8a450b8e` | passed with gaps | `swiftui-draft-before-upgrade.png`, `expo-debug-upgraded-main.png`, `expo-upgraded-settings.txt`, `swiftui-rollback-main.txt`. The paired Main, exact draft, Dark and Subtle persisted in Expo. Installing SwiftUI back recovered the original pairing and draft. Review found a smaller face and headline and a missing chip on upgraded Main (W83-F5) |
| O4 push pairing migration | Signed iPhone and test bridge | `8a450b8e` | untested | `prebuild-shape.log`, `hosted-mobile-js.log`, `expo-swift-push.log`. Local native Expo package passed seven push preview and vault tests. Jest coordinator and prebuild checks passed. Actual registration, preserved pairing, delivery, and taps require the signed G1 target |
| O5 More and pin order | iPhone 17 Pro, iOS 27.0, light and dark | `8a450b8e` | passed | `iphone-17-pro-light/replay.json`, `iphone-17-pro-dark/replay.json`, `more-fixture-evidence.md`. Same-state captures show More contains the fourth and fifth pins in order. Selecting Lisbon preserves that order. Unpinning Garden plan restores Lisbon to slot four |
| O6 corner | iPad Air 11, iPadOS 27.0, portrait | `8a450b8e` | passed with gaps | `ipad-air-morph/air-sidebar-top-left-2x.png`, `ipad-air-portrait-light/01-screenshot.png`. About 31 pt visually and a constant radius across the morph. The outline appears circular (W83-F1). The 44 pt top edge puts it 12 pt below the inferred 32 pt top safe-area boundary |
| O5 panel selection | iPhone 17 Pro, iOS 27.0, both themes | `8a450b8e` | passed with gaps | `iphone-17-pro-light/02-screenshot.png`, `iphone-17-pro-light/03-screenshot.png`, `iphone-17-pro-dark/02-screenshot.png`, `iphone-17-pro-dark/03-screenshot.png`. More and its pins retain order. The panel highlight changes from Lisbon trip to Studio plans when pins change (W83-F2) |
| O6 composer model chip | iPad Air 11, iPad Pro 13 and iPhone 17 Pro | `8a450b8e` | passed with gaps | `ipad-air-portrait-light/00-screenshot.png`, `ipad-pro-portrait-light/01-rail.png`, `iphone-17-pro-light/00-screenshot.png`. iPad uses a system blue model chip. The iPhone chip is orange, and W6 A·5 contains no blue (W83-F3) |
| O5–O6 panel and sidebar controls | iPhone SE, iPhone 17 Pro, iPad Air 11 and iPad Pro 13 | `8a450b8e` | passed with gaps | `iphone-17-pro-light/01-screenshot.png`, `iphone-se-light/02-panel.png`, `ipad-air-landscape-light/02-screenshot.png`, `ipad-pro-portrait-light/02-sidebar.png`. Navigation and dismissal work. The foot controls, iPad title and Home row, and row typography differ from W6 A·5 and W19 #154/#155 (W83-F4) |
| O4–O6 visual polish | iPhone SE, iPhone 17 Pro and iPad Air 11 | `8a450b8e` | passed with gaps | `iphone-17-pro-light/03-screenshot.png`, `iphone-se-light/final-tab-2x.png`, `iphone-17-pro-light/00-screenshot.png`, `iphone-se-light/01-main.png`, `iphone-17-pro-light/05-screenshot.png`, `ipad-air-morph/opening/04-1.858s.png`, `ipad-air-morph/opening/05-1.910s.png`, `swiftui-composer-light.png`, `real-paste/light-after.png`, `swiftui-draft-before-upgrade.png`, `expo-debug-upgraded-main.png`, `ipad-air-landscape-dark/00-screenshot.png`, `ipad-air-keyboard/after-close.png`. Re-review confirmed tab, Main header, overflow compose icon, mid-morph, glyph, upgraded Main, toggle contrast, and attachment label differences (W83-F5) |
| Avatar controls at largest Dynamic Type | iPad mini 5, iPadOS 26.5 | `8a450b8e` | passed with gaps | `ios-26-5/largest-text-size.json`, `largest-type-ios-26-5/replay.json`, `largest-type-ios-26-5/00-screenshot.png`, `largest-type-ios-26-5/01-screenshot.png`, `ios-26-5/system-reduce-motion-search.txt`. The existing look replay selected Flame and Neon and verified their summary at the largest type size. The 26.5 lease did not expose the Reduce Motion search result. Reduce Motion was verified separately on iPad Air |

### Gate G1 on physical devices

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| Pair on LAN | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Pair on Tailscale | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Pair on HTTPS | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Read the Keychain after lock | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Scan a physical pairing QR | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Upgrade the current TestFlight build and install SwiftUI back | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Receive and tap an APNs notification | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Feel haptic patterns and feedback | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |
| Swipe the edge with a finger | Signed iPad | `8a450b8e` | untested | Waiting for the user’s iPad and a signed build under G1 |
| Check avatar stills in Low Power Mode | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |


## Botto Desktop

The [parity checklist](agents/verification/features/desktop.md) says how to run
these checks again. Each row compares Botto Desktop with BottoMac.

- **Revision:** checked on 30 November 2026 at `15fd1fcb` (with W33 and W34),
  with the W16 checks added.
- **Engine checks:** the pinned engine runs on a free loopback port with
  temporary data and no provider. That's an unsigned development build on an
  Apple Silicon Mac. No model turn runs.
- **Fake checks:** `npm run check`. With W42, Vitest passes 875 tests, and
  Playwright passes 177 cases and skips 44: those that need the engine and one
  opt-in DNS check. Under heavy load, one of the timing checks in
  `src/main/engine/leftover.test.ts` and `supervisor.test.ts` can time out.
  Each passed when run again.
- **Engine suite:** `npm run test:e2e:parity` passes 26 cases. Three of those
  pass by failing as expected: they are the gaps marked below, and each will
  fail its run once its gap is closed. Five are skipped. W36 reran it at
  `0a811b8c`, when `desktop.spaces.a6` and `desktop.settings.a1` closed. Since
  W16-D1, `desktop.engine.a6` is skipped too, naming that decision, and
  `desktop.engine.a7` runs: on `01ec4da6` the suite passes 28 cases and skips
  6, and the `desktop.engine` cases pass again on W42's final head. W26 reran it
  with #124's sidebar and app menu on 1 December 2026, rebased on W42's
  `1d83280b`: it passes 33 cases and skips 3 (`desktop.engine.a6`,
  `desktop.conversation.a5` and `desktop.bot.a7`), with `desktop.spaces.a2`,
  `a3` and `a9`, `desktop.bot.a1`, `desktop.pairing.a2` and
  `desktop.settings.a2` closed. W51 added a drag-to-pin case under
  `desktop.spaces.a5` on 2 December 2026: 34 pass and the same 3 skip.
  Earlier, on
  `389c2e99`, `npm run check:live` passed 10 cases and `npm run test:e2e:engine`
  passed 5.

Verdicts: **passed** (where: engine, fake or packaged), **failed** (with its
follow-up), **blocked (needs provider)**, **pending (W#)** until that work
lands, **not carried over (decision)** when Botto Desktop leaves it out on
purpose, and **untested**. A fake pass covers the screen, not the engine path.

### Engine and window

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.engine.a1` launch connects | passed (engine) | `parity.spec` a1, [Home](#desktop-screens) |
| `desktop.engine.a2` waking and opening states | passed (fake) | `shell.spec` and `firstRun.spec` |
| `desktop.engine.a3` start failure says why | passed (engine, fake) | On the engine, a missing t3 gives "Botto couldn’t start", with Try again and Open Settings (W34). Starting again passes on the fake (`shell.spec`, `settings.spec`). |
| `desktop.engine.a4` reconnect, pair again | passed (engine, fake) | Desktop pairs again on its own when the engine refuses (`check:live`). A failed reconnect says why (`shell.spec`). |
| `desktop.engine.a5` restart reconnects | passed (engine) | Stop, then Start, brings back the same Spaces. |
| `desktop.engine.a6` sleep and wake | not carried over (W16-D1) | The engine runs while Botto runs and stops on Quit ([named divergences](design/README.md#named-divergences-from-bottomac)). `parity.spec` skips it with that reason. |
| `desktop.engine.a7` menu bar item | passed (engine, fake) | Without Sleep, Restart or the log (W16-D1, option C). On the engine, the menu reads "Botto is running", Open Botto, Pair a Phone… and Quit Botto; stopped, it offers Start, which brings the engine back. On the fake (`menuBar.spec`): Try Again, Open Botto after the window closed, Pair Another Phone… once paired, and Quit saving waiting prose first. In [Desktop screens](#desktop-screens), the real menu is opened over the window, and the face's template images are tinted as macOS tints them: this Mac's menu bar hid the new item, so the item itself isn't pictured in the bar. |
| `desktop.engine.a8` server log | passed (engine) | Settings, Show Log, Copy Log |
| `desktop.engine.a9` custom t3 | passed (engine) | Settings shows the custom t3 in use. Choose and Reset pass on the fake (`settings.spec`). |
| `desktop.engine.a10` Quit and SIGTERM | passed (packaged) | `package:engine-check` covers SIGTERM, Quit, a child that resists, and the leader exiting. The build is ad-hoc signed, not notarized. |
| `desktop.engine.a11` window close | passed (engine) | |

### First run

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.first-run.a1` name and face | passed (engine) | `bot.json` gets look v2 and the Main Space gets the name. |
| `desktop.first-run.a2` provider guide | passed (engine, fake) | The guide shows on the engine. Open Terminal and checking again pass on the fake. |
| `desktop.first-run.a3` provider help later | passed (engine) | Home says "Botto needs Claude or Codex on this Mac to think.", with Show me how. An empty Space shows the whole guide (W34). |

### Spaces

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.spaces.a1` order and archived | passed (engine) | |
| `desktop.spaces.a2` start by typing | passed (engine, fake) | Typing a new name in the sidebar's find-or-start field (⌘K) and pressing Return starts the Space on the engine. Home's Start a Space card works on the fake. |
| `desktop.spaces.a3` New Space ⌘N | passed (engine) | File › New Space (⌘N) starts a Space on the engine (W26). |
| `desktop.spaces.a4` rename, Main too | passed (engine) | |
| `desktop.spaces.a5` pin, not Main | passed (engine) | |
| `desktop.spaces.a6` archive, archived state | passed (engine) | Archive and Restore pass on the engine. An open archived Space says "This Space is archived." with Unarchive, which restores it in place with the composer focused (W36). |
| `desktop.spaces.a7` unread | passed (engine, fake) | Opening a Space clears unread on the engine. Settled news in a visible, focused Space reads as seen through the conversation shown. The fake covers visible background and hidden windows, where new replies stay unread. |
| `desktop.spaces.a8` Needs you | passed (engine, fake) | A question sent from another client appeared on Home. Answer here opened the choices, and Blue reached Codex (W39). |
| `desktop.spaces.a9` search | passed (engine, fake) | The sidebar's find field finds a Space and a file the bot made on the engine. `findOrStart.spec` covers what was said, on the fake. |
| `desktop.spaces.a10` while you were away | passed (fake) | `home.spec` |
| `desktop.spaces.a11` didn't open, retry | passed (fake) | `shell.spec` |

### Conversation and requests

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.conversation.a1` history and live | passed (engine) | |
| `desktop.conversation.a2` send, stop, failed run | failed (W16-F18) | Send passes on the engine, and a failed run says why in the conversation, with Show me how and Show details (W34). Stopping a live run passes on the fake only, because no run starts without a provider, and Stop has no ⌘. shortcut. |
| `desktop.conversation.a3` drafts per Space | passed (engine) | Like BottoMac, drafts don't survive a relaunch. |
| `desktop.conversation.a4` attachments | passed (engine) | Picker, drop, remove and send, and the sent file previews from the message (W35, `fileActionsEngine.spec`). |
| `desktop.conversation.a5` model per Space | passed (engine, fake) | Desktop switched between two Codex models. A second client read back both selections, and GPT-6 Luna replied after it was selected again (W39). |
| `desktop.conversation.a6` streaming, work, Markdown | passed (engine, fake) | Desktop showed work before the reply, rendered a partial Markdown list while it streamed, then showed all 32 items (W39). |
| `desktop.conversation.a7` queued messages | passed (engine, fake) | A second client's message showed as waiting while Codex held the first turn for a question. It stayed once in the history and received its own reply after the first turn finished (W39, `conversation.spec`). |
| `desktop.conversation.a8` unknown outcome, no replay | passed (fake) | `conversation.spec` (ADR 0005) |
| `desktop.conversation.a9` routine runs in their Space | passed (engine, fake) | A workflow asked for permission in its chosen Space, replied there after Run, and showed the settled run in that Space (W39, W36). |
| `desktop.requests.a1` approval | passed (engine, fake) | A real command request reached the Space. Decline cleared the card, Codex acknowledged it, and the requested file was absent (W39). |
| `desktop.requests.a2` confirm “always” | passed (fake) | `requests.spec` covers Cancel, confirm, and Needs you. The released Codex command approval offers Allow and Decline (W39-F1). |
| `desktop.requests.a3` question | passed (engine, fake) | Typing an offered answer in the Space and selecting a choice on Home both reached Codex. An unoffered typed answer to the choice-only question was rejected (W39-F3). |

### Files, bot's page, phone, Settings, Quit

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.files.a1` previews | passed (engine: SVG reply, sent file; fake: other previews); failed (engine: Markdown reply) | A model-generated SVG opened from the reply and Save wrote the same bytes. The released engine refused the Markdown workspace-file request (W39-F2). Sent file preview passed in W35. |
| `desktop.files.a2` isolated HTML | passed (fake) | `replies.spec`. The packaged preview window isn't driven (W16-F15, routed to W38). |
| `desktop.files.a3` Show in Finder, Share, Open | passed (engine, shell stubbed); passed (fake) | `fileActionsEngine.spec`: Show in Finder and Open with Default App get the output's real path. `fileActions.spec`: Share gets a private copy, and Open is offered only for documents, pictures and media (W35). |
| `desktop.files.a4` failed file, Try Again | passed (fake) | `replies.spec` |
| `desktop.bot.a1` page findable, ⌘I | passed (engine) | The bot's menu on the Main Space and View › Bot Page (⌘I) open it (W26). |
| `desktop.bot.a2` name and look | passed (engine) | They survive a relaunch. |
| `desktop.bot.a3` prose and conflict | passed (engine) | |
| `desktop.bot.a4` skills | passed (engine) | |
| `desktop.bot.a5` routines | passed (engine) | Created, paused and deleted, each read back from the engine |
| `desktop.bot.a6` workflow routines | passed (engine, fake) | Turn on, answer Run in the Space, pause, and delete all matched the engine's readback (W39). |
| `desktop.bot.a7` default model | passed (engine, fake) | Automatic clears the override. Desktop saved a Codex default, and a fresh client opened a new Space with that model (W39). |
| `desktop.bot.a8` Made by Botto, folder | passed (engine) | The list, See all and the folder's Show in Finder (W35; `fileActions.spec` on the fake, `fileActionsEngine.spec`) |
| `desktop.bot.a9` pairing and log links | passed (moved) | Pair a Phone… is in the bot's menu and the app menu, and the log is in Settings. |
| `desktop.pairing.a1` codes per route | passed (engine) | A second client pairs with the code on screen. |
| `desktop.pairing.a2` Pair a Phone command | passed (engine) | In the app menu with ⇧⌘P, and in the bot's menu (W26). |
| `desktop.notifications.a1` bridge | passed (Vitest) | The bridge tests, plus BottoCore's five observer tests ported to `activity.test.ts` |
| `desktop.notifications.a2` Settings code | passed (engine) | A relay on a free port, and Copy Code per route |
| `desktop.settings.a1` t3, port, data folder | passed (engine, fake) | The t3 in use, the engine's port and its data folder show on the engine. Selecting the folder passes on the fake (`settings.spec`). Show in Finder for it gets exactly the engine's folder, with Finder stubbed, on the fake (`settings.spec`, W36-F1). |
| `desktop.settings.a2` updates | passed (engine, fake) | Stable, Beta and Check for Updates show in Settings on the engine, and the app menu has Check for Updates… (W26), which runs Settings' check. Switching channels and checking pass on the fake (`settings.spec`, `shell.spec`). |
| `desktop.settings.a3` ⌘, | passed (engine) | |
| `desktop.quit.a1` quit saves prose | passed (engine) | |
| `desktop.quit.a2` refused when unsaved | passed (engine) | Keep Botto open, Quit without saving, Copy, and Try again |
| `desktop.quit.a3` stopping the engine saves first | passed (engine: Restart saves first; fake: Restart refused while it can't save, and leaving the bot's page keeps a failed save) | W41. Settings' Restart saves waiting text, or asks with W12's question (Don't restart, Copy, Try again, Restart anyway). Botto Desktop has no Sleep (W16-D1), so Restart is the only way to stop the engine short of Quit. |

### Desktop screens

Each screen in light and dark, from the engine run at `15fd1fcb`; Archived Space
and Settings are from W36's run, and Sent file from W35's. The pairing code,
this Mac's addresses and its paths are masked.

| Screen | Light | Dark |
| --- | --- | --- |
| First run | <img src="screenshots/desktop/first-run-light.png" width="300"> | <img src="screenshots/desktop/first-run-dark.png" width="300"> |
| Provider guide | <img src="screenshots/desktop/provider-guide-light.png" width="300"> | <img src="screenshots/desktop/provider-guide-dark.png" width="300"> |
| Home | <img src="screenshots/desktop/home-light.png" width="300"> | <img src="screenshots/desktop/home-dark.png" width="300"> |
| Provider help on Home | <img src="screenshots/desktop/home-provider-help-light.png" width="300"> | <img src="screenshots/desktop/home-provider-help-dark.png" width="300"> |
| Spaces, archived open | <img src="screenshots/desktop/spaces-light.png" width="300"> | <img src="screenshots/desktop/spaces-dark.png" width="300"> |
| A Space | <img src="screenshots/desktop/space-light.png" width="300"> | <img src="screenshots/desktop/space-dark.png" width="300"> |
| Failed run | <img src="screenshots/desktop/send-no-provider-light.png" width="300"> | <img src="screenshots/desktop/send-no-provider-dark.png" width="300"> |
| Sent file | <img src="screenshots/desktop/attachments-light.png" width="300"> | <img src="screenshots/desktop/attachments-dark.png" width="300"> |
| Archived Space | <img src="screenshots/desktop/space-archived-light.png" width="300"> | <img src="screenshots/desktop/space-archived-dark.png" width="300"> |
| Bot's page | <img src="screenshots/desktop/bot-page-light.png" width="300"> | <img src="screenshots/desktop/bot-page-dark.png" width="300"> |
| Prose conflict | <img src="screenshots/desktop/bot-conflict-light.png" width="300"> | <img src="screenshots/desktop/bot-conflict-dark.png" width="300"> |
| Routines | <img src="screenshots/desktop/routines-light.png" width="300"> | <img src="screenshots/desktop/routines-dark.png" width="300"> |
| Pair a phone | <img src="screenshots/desktop/pairing-light.png" width="300"> | <img src="screenshots/desktop/pairing-dark.png" width="300"> |
| Settings | <img src="screenshots/desktop/settings-light.png" width="300"> | <img src="screenshots/desktop/settings-dark.png" width="300"> |
| Phone notifications | <img src="screenshots/desktop/settings-notifications-light.png" width="300"> | <img src="screenshots/desktop/settings-notifications-dark.png" width="300"> |
| Engine can't start | <img src="screenshots/desktop/engine-failed-light.png" width="300"> | <img src="screenshots/desktop/engine-failed-dark.png" width="300"> |
| Quit refused | <img src="screenshots/desktop/quit-refused-light.png" width="300"> | <img src="screenshots/desktop/quit-refused-dark.png" width="300"> |
| Menu bar item's menu | <img src="screenshots/desktop/menu-bar-light.png" width="260"> | <img src="screenshots/desktop/menu-bar-dark.png" width="260"> |
| Menu bar item, engine stopped | <img src="screenshots/desktop/menu-bar-stopped-light.png" width="260"> | <img src="screenshots/desktop/menu-bar-stopped-dark.png" width="260"> |
| Menu bar face, awake and resting | <img src="screenshots/desktop/menu-bar-face-light.png" width="120"> | <img src="screenshots/desktop/menu-bar-face-dark.png" width="120"> |

### Small faces on light (W37)

White faces almost vanished at list-row size on the light paper, whatever
their texture (W16-F11). Faces under 64 px or points whose colour is under
1.6:1 against the paper (White and Lemon) now get a one-pixel rim
([avatars](avatars.md#small-light-faces)). Gray is about 4:1 and reads without
one. `avatar.spec.ts` checks the rim on White Ghost, Egg and Mug at 22, 28 and
30 px in every texture. On the iPhone simulator the look picker (flat and
glass) and the Spaces list were checked before and after, light and dark
([#149](https://github.com/sreejithraman/Botto/pull/149)).

### Real model turns (W39)

The eight model-turn cases in `parity.spec.ts` passed together on
7 December 2026. The run used the `28da2b3e` Desktop build on omarsree
(Linux x64, Xvfb, Electron 45.3.2), released T3 v0.1.12 (`ca81b7b97a1c`),
and Codex CLI 0.174.0 with GPT-6 Luna. The engine used disposable data and
loopback, and the harness masked the approved Codex home's settings and
instructions in a private mount namespace. The program's W39 proof index
has the run details and captures for both appearances.
The [Desktop verification recipe](agents/verification/features/desktop.md#run-it)
describes the opt-in run.

### Still open

- The released Codex command approval offers Allow and Decline. Lasting
  approval confirmation is covered on the fake (W39-F1).
- The engine refused previewing a Markdown reply file (W39-F2). The real
  reply-file run covered SVG preview and export.
- The typed answer field accepts offered choices on a choice-only Codex
  question. The rejected unoffered answer is tracked as W39-F3.
- CI runs the fake (W16-F12, routed to W38).

## Expo parity follow-ups (W121)

The W121 proof index names the local captures and logs behind these rows.
The comparison uses an iPhone 17 Pro simulator on iOS 27.0. The baseline
product revision is `8a450b8e`. The final offline launch, draft and D15
reruns use the product and flows at `761f7c13`.

| W83 item | Classification | Verdict | Observation and evidence |
| --- | --- | --- | --- |
| F6 · Rich preview controls and scroll return | Flow | Passed | The corrected replays reached the Source and Expand toolbars and returned to the diagram after scrolling away three times. HTML interaction, original source, and expanded Mermaid zoom and fit passed on the unchanged app. |
| F7 · Archive and restore | Flow | Passed | The newly selected Space offered Archive and omitted Mark as read. The replay archived and restored Japan plans, checked the archive count, and reopened a Space and its output through Search. The explicit Mark as read action on an unread Space is outside this replay. |
| F8 · Demo drafts on cold relaunch | Flow | Passed | The unchanged app restored both exact drafts. The final replay checked each composer ID and that Send was enabled, then captured each editable value after relaunch. |
| F9 · Festival greeting | Flow | Passed | Jest asserts both accessibility values at Welcome and Settings. The corrected light and dark replays captured the Japanese wordmark and dressed faces on both screens, then captured each screen after restoring the English wordmark. |
| F10 · Real PHPicker | Simulator library | Blocked | Two PNG imports on a fresh slim iPhone lease returned `PHPhotosErrorDomain` 3301, matching the earlier iPads. The picker showed “Unable to Load Photos” and canceled back to the preserved draft. The standalone Photos app did not provide a usable library. Real selection, Cancel All, and send remain untested. |
| F12 · Upgraded cold pairing links | Runner | Passed | The first app-scoped tap reproduced the failure. The wrapper accepted the system confirmation and resumed the same Maestro plan. Both exact destinations were reviewed and canceled. |
| F13 · Offline cold launch | Product | Passed | The baseline showed a fresh page. After one connected W121 launch, the app reopened the cached conversation with the saved bot name, look, and exact draft offline. W121 required reconnection to send and restored the live conversation when the engine returned. The route regression verifies no send was dispatched offline. |

## Open questions

- `ConnectionVault` reads, updates and deletes without an access-group filter.
  Apple documents that [search, update, and delete then cover every entitled group](https://developer.apple.com/documentation/security/ksecattraccessgroup).
  The entitlements put the private group first, which scopes new items but not
  those other operations. No collision or credential exposure has been seen.
  Settling it needs a signed, disposable item with the same service and account
  in both the private and the shared group; unsigned builds and injected storage
  cannot show it.

Results for the earlier Hermes-based app are in Git history (this file before
the T3-only cleanup).
