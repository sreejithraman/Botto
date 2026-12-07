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
and iPhone SE (3rd generation) use iOS 27.0. Simulator builds for the parity
gate are local. Live checks use the pinned T3 engine on a disposable loopback
port with a temporary home, without a model provider. Demo and paired fixtures
use in-memory data.

Paths below are relative to the program record's `reports/W58-proof/W83/`.
The [Mobile Jest job](https://github.com/sreejithraman/Botto/actions/runs/47745335524/job/146385745549)
passed 492 tests in 49 suites at the same revision. Where the development
launcher intervened, a scratch copy of the existing Maestro flow selected its
embedded bundle before running the original assertions.

### Verification recipes

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| [start](agents/verification/features/start.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [auth](agents/verification/features/auth.md) | iPhone 17 Pro, disposable engine | `8a450b8e` | untested | `swiftui-paired-relaunch.txt`, `expo-debug-upgraded-settled.txt`, `swiftui-rollback-main.txt`. Paired relaunch and install-back were observed. Interruption and recovery are pending |
| [inbox](agents/verification/features/inbox.md) | iPhone SE, paired fixture in light and dark | `8a450b8e` | untested | `iphone-se-light/replay.json`, `iphone-se-dark/replay.json`. The tab, pin, overflow and navigation replays passed on SE. The other models and live activity checks are pending |
| [library](agents/verification/features/library.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [chats](agents/verification/features/chats.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [chat](agents/verification/features/chat.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [requests](agents/verification/features/requests.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [bots](agents/verification/features/bots.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [avatars](agents/verification/features/avatars.md) | iPhone SE, paired fixture | `8a450b8e` | untested | `se-avatars-saves/replay.json`, `se-avatars-surprise/replay.json`, `se-avatars-draft/replay.json`, `se-avatars-sample/replay.json`. Save, Surprise and sample replays passed. Saved engine appearance, greeting, Reduce Motion and largest type are pending |
| [uploads](agents/verification/features/uploads.md) | Expo iPad Air 11, iPadOS 27.0 | `8a450b8e` | blocked | `ipad-air-keyboard/staged.txt`, `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`, `ipad-air-phpicker-unavailable.png`. Native Files staging and text Paste passed. Native photo selection and the complete attachment budget and retirement paths are pending |
| [rich](agents/verification/features/rich.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [artifacts](agents/verification/features/artifacts.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [settings](agents/verification/features/settings.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [haptics](agents/verification/features/haptics.md) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| [notifications](agents/verification/features/notifications.md) | Signed iPhone | `8a450b8e` | untested | `prebuild-shape.log`, `extension-embedding.log`, `hosted-mobile-js.log`. Simulator prebuild and coordinator tests passed. Device delivery and taps wait for G1 |

### Parity inventory

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| Platform configuration (start) | Expo and SwiftUI simulator builds | `8a450b8e` | passed | `platform-shape.log`, `prebuild-shape.log`, `extension-embedding.log`. Compared generated metadata and verified the app embeds one extension. Device signing and route delivery remain in G1 |
| Internal build configuration (settings.developer, haptics.playground) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Initial Space selection (inbox.navigation, chats.choose) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Welcome and saved setup recovery (start.first-run, settings.storage-recovery) | Hosted Mobile Jest, saved setup fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Welcome offers pairing and demo. Retry recovers an unreadable setup and an older setup can be forgotten |
| First-run name and look (start.pair, avatars.setup) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Connection status, notices, and disabled actions (auth.interruption, auth.recovery) | Hosted Mobile Jest, interrupted connection fixture | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. An unreachable saved Mac still opens the workspace and offers recovery. Connection-required actions stay gated |
| Pairing sheet, review, consent, and completion (start.pair, start.address) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Camera QR and denied permission (start.qr) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Photo-library QR (start.qr) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Pairing URLs, route limits, exchange, and re-pair (auth.access, auth.recovery) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| External pairing deep link (start.external, D15) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Existing Keychain connection (auth.access, D3, O4) | iPhone 17 Pro, disposable engine | `8a450b8e` | passed | `swiftui-paired-relaunch.txt`, `expo-debug-upgraded-settled.txt`, `swiftui-rollback-main.txt`. The paired Main opened after both installs and kept the same draft |
| Demo sample world and switching (start.demo, requests.approval, rich.read) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Development launch fixtures (start.demo, chat.history) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Spaces ordering, pins, and activity (inbox.pins, inbox.activity, inbox.navigation) | iPhone SE and iPad Air 11, paired fixtures | `8a450b8e` | untested | `iphone-se-light/replay.json`, `iphone-se-dark/replay.json`, `ipad-air-landscape-light/replay.json`, `ipad-air-portrait-light/replay.json`. Pinned and Spaces sections, selection and needs-you held on the exposed surfaces. Live row activity and the other device sizes are pending |
| Create, rename, pin, archive, and mark read (chats.choose, chats.isolation, inbox.pins) | iPhone SE, paired fixture | `8a450b8e` | blocked | `se-iphone-space-management/replay.json`. Create, rename, pin and unpin passed. The replay asked to Mark as read on an already-read row and did not reach archive, unarchive or search |
| Spaces and output file search (inbox.find, library.outputs) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| While you were away (inbox.activity) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Cache-first activity and prior state (inbox.activity, chats.recovery) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Space icon picker, drawing, redraw, and description (inbox.navigation) | iPhone SE, paired fixture | `8a450b8e` | passed | `se-space-icons/replay.json`. The existing glyph, first-letter, drawing, redraw and description flow completed |
| Conversation header and Botto page (chat.reading-position, bots.profile) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Transcript virtualization, position, and missing history (chat.history, chat.reading-position) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Markdown, code, and selection (chat.history, rich.read) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Work details and tool rows (chat.history, requests.stop) | Hosted Mobile Jest, transcript fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The same tool group opens one sheet, expands payload, and retires the sheet when the group disappears |
| Composer, model, and working action Menu (chat.send, requests.stop, W110-F1) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Composer paste from the clipboard (uploads.paste, W110-F1) | Expo iPad Air 11, both themes | `8a450b8e` | untested | `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`, `hosted-mobile-js.log`. Native text Paste passed. Image and file payloads have Jest coverage and still need native clipboard proof |
| Drafts across Spaces and relaunches (chat.drafts, O4) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Send, steer, queue, stop, and operation IDs (chat.send, requests.stop) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Queued list, edits, and announcements (chat.send, requests.recovery) | Hosted Mobile Jest, working conversation fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Queue editing and Keep as draft passed. Native announcement delivery is still open |
| Subscriptions and bounded history (chat.history, inbox.activity) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Approvals, questions, and retained drafts (requests.approval, requests.question, requests.recovery) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Per-Space model selection (chat.send, chats.isolation) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Routine Run and Skip (requests.question, bots.profile) | Hosted Mobile Jest, routine fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Run and Skip each answer the current routine through the shared service |
| Retry opening the Space (chats.recovery) | Hosted Mobile Jest, conversation fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Retry reopens the current Space exactly once and preserves a draft across a failed reopen |
| Attachment pickers, staging, budgets, cancellations, and sent deck (uploads.file, uploads.photo, uploads.paste, uploads.sent, uploads.budget, uploads.retirement) | Expo iPad Air 11, slim iPadOS 27.0 lease | `8a450b8e` | blocked | `ipad-air-keyboard/staged.txt`, `ipad-air-photo-import.log`, `ipad-air-phpicker-unavailable.png`, `hosted-mobile-js.log`. Native Files staging passed. Photo selection was blocked by the simulator library |
| Rich syntax and file references (rich.read, library.outputs) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Isolated rendering and cache (rich.boundaries, rich.scroll-lifetime, rich.cache) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Source, Expand, Zoom, and Fit (rich.source-expand, rich.zoom) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Reader formats, paging, zoom, and Quick Look (artifacts.preview, W108-F1) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Save and share files (artifacts.save, artifacts.share) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Offline file captures (library.captures, artifacts.recovery, artifacts.retirement) | Hosted Mobile Jest, offline capture fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Offline capture and retirement logic passed in Jest. Native file and blob readback is open |
| Output versus reference, size limits, and Made by Botto (library.navigation, library.outputs, W108-F1) | iPhone 17 Pro, disposable engine | `8a450b8e` | untested | `near-limit/summary.txt`, `expo-near-limit-search.txt`, `near-limit/swiftui-first-probe/swiftui-ascii.png`. The near-limit log files appeared as outputs and rendered in Expo. Over-limit exclusion and output versus reference scope remain open |
| Botto page and editing (bots.profile, library.navigation, avatars.edit) | Hosted Mobile Jest, Botto page fixture | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The page and service-write cases passed. Native and conflict-readback coverage is incomplete |
| Look v2, catalog, and small-face rule (avatars.edit, avatars.identity, avatars.containment) | iPhone SE, paired fixture | `8a450b8e` | untested | `se-avatars-saves/replay.json`, `se-avatars-sample/replay.json`, `hosted-mobile-js.log`. Save and reopen flows passed. The small-face runtime checks were not exercised |
| Activity motion, Reduce Motion, and Low Power stills (avatars.motion, W74-F3) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Look, Surprise, keep chips, sample, and greeting (avatars.edit, avatars.greeting, avatars.textures) | iPhone SE, paired fixture | `8a450b8e` | untested | `se-avatars-saves/replay.json`, `se-avatars-surprise/replay.json`, `se-avatars-draft/replay.json`, `se-avatars-sample/replay.json`. The existing avatar replays passed. First run and festival greeting are pending |
| Haptic modes, streaming, and policies (haptics.preferences, haptics.chat) | Hosted Mobile Jest, haptic policy fixtures | `8a450b8e` | passed | `hosted-mobile-js.log`, `hosted-assertions-index.log`. The policy tests cover modes and scoped conversation feedback. Hardware feel stays in G1 |
| Haptic impacts, Knock, and Ta-da (haptics.playground, W75-F4) | Hosted Mobile Jest, haptic policy fixtures | `8a450b8e` | untested | `hosted-mobile-js.log`, `hosted-assertions-index.log`. Policy dispatch is covered. The native interruption, reset and hardware feel remain open |
| Encrypted notifications (notifications.setup, notifications.delivery, notifications.previews, notifications.routing, notifications.visibility, notifications.removal, notifications.recovery) | Expo simulator prebuild and hosted Mobile Jest | `8a450b8e` | untested | `prebuild-shape.log`, `hosted-mobile-js.log`. The extension and coordinator tests passed. APNs and actual registrations remain in G1 |
| Settings and local data (settings.appearance, settings.developer, settings.about, settings.forget, settings.storage-recovery) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Developer menu and playground (haptics.playground, settings.developer) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Accessibility, type size, targets, and modal dismissal (avatars.containment, inbox.navigation, W110-F1) | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| Appearance and touch defaults in place (settings.appearance, haptics.preferences, D3, O4) | iPhone 17 Pro, disposable engine | `8a450b8e` | passed | `swiftui-paired-settings-before-upgrade.txt`, `expo-upgraded-settings.txt`. Dark, Subtle and streaming off carried over in place |

### Batched simulator checks

| Assertion or recipe | Target | Revision | Verdict | Evidence and observation |
| --- | --- | --- | --- | --- |
| W75-F4 | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| W95-F2 | iPad Air 11, iPadOS 27.0 | `8a450b8e` | passed | `ipad-air-morph/air-portrait-light.mp4`, `ipad-air-morph/contact-sheet.png`, `ipad-air-morph/reduce-motion-setting.txt`, `ipad-air-morph/crossfade-contact-sheet.png`. The normal run opened and closed with a morph. The Reduce Motion capture showed the rail fading to the sidebar. Visual acceptance is pending |
| W95-F4 | iPad Air 11, iPadOS 27.0, portrait | `8a450b8e` | passed | `ipad-air-keyboard/before.png`, `ipad-air-keyboard/after.png`, `ipad-air-keyboard/before-keyboard.json`, `ipad-air-keyboard/after-keyboard.json`, `ipad-air-keyboard/after-close.txt`. Two files staged through Files. Opening the floating sidebar dismissed the keyboard and both tiles survived closing the sidebar |
| W110-F1 appearance | SwiftUI iPhone 17 Pro and Expo iPad Air 11, both themes | `8a450b8e` | passed | `swiftui-composer-light.png`, `swiftui-composer-dark.png`, `real-paste/light-before.png`, `real-paste/dark-before.png`. Expo exposes a dedicated, visibly enabled Paste beside Add. The SwiftUI composer uses the text view interaction. The screenshots use different screen sizes |
| W110-F1 paste | Expo iPad Air 11, both themes | `8a450b8e` | passed | `real-paste/light-pasted.txt`, `real-paste/dark-pasted.txt`. The native control inserted the simulator clipboard text into the composer |
| W110-F1 Add tree | Expo iPad Air 11 and iPhone 17 Pro, simulator tree | `8a450b8e` | untested | `real-paste/light-focused.txt`, `real-paste/dark-focused.txt`, `expo-debug-upgraded-settled.txt`. The iPad tree exposes Add attachment. The iPhone XCTest tree also includes an Add image child. Actual VoiceOver focus and speech remain untested |
| W110-F1 working menu tree | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| W110-F1 caret | Expo iPad Air 11, both themes | `8a450b8e` | passed | `real-paste/light-caret.txt`, `real-paste/dark-caret.txt`. The next typed exclamation mark followed the inserted text in both themes |
| W116-D1 | Expo iPad Air 11, slim iPadOS 27.0 lease | `8a450b8e` | blocked | `ipad-air-photo-import.log`, `ipad-air-phpicker-unavailable.png`, `ipad-air-after-phpicker-cancel.txt`. The real picker opened and its close control returned to the composer. The library refused fixture import and the picker could not load photos. Picking, Cancel All, and sending wait for a Photos-capable target |
| W117-F3 landscape | iPad Air 11, iPadOS 27.0, light and dark | `8a450b8e` | passed | `ipad-air-landscape-light/replay.json`, `ipad-air-landscape-dark/replay.json`. Both close-spaces steps returned to the rail in both themes |
| W117-F3 pushed portrait | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| W113-F1 | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| W74-F3 | iPad Air 11, iPadOS 27.0 | `8a450b8e` | blocked | `ipad-air-system-settings.txt`, `low-power-search.txt`, `low-power-battery-search.txt`. Settings showed no Battery or Low Power Mode control on this simulator. Verify stills under G1 |
| W108-F1 | iPhone 17 Pro, disposable engine | `8a450b8e` | blocked | `near-limit/summary.txt`, `near-limit/swiftui-close-retry.json`, `near-limit/swiftui-first-probe/swiftui-ascii.png`. Both Expo files rendered. SwiftUI displayed ASCII, then the timed capture and close retry stalled. SwiftUI Unicode and comparable latency remain open |
| D3 upgrade | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| D3 fresh | Requested iOS simulator | `8a450b8e` | untested | No completed W83 observation for this assertion |
| D15 | iPhone 17 Pro, upgraded SwiftUI profile | `8a450b8e` | blocked | `d15-cold-pair-upgrade/replay.json`, `d15-after-platform-open.txt`. The driver stopped at the system confirmation. After accepting it the Expo Debug launcher required opening the embedded bundle before reaching the app |

### Gate G1 on a physical iPhone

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
| Swipe the edge with a finger | Signed iPhone | `8a450b8e` | untested | Waiting for the user’s iPhone and a signed build under G1 |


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
| `desktop.spaces.a8` needs you | blocked (needs provider); passed (fake) | No real engine request without a model turn |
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
| `desktop.conversation.a5` model per Space | blocked (needs provider); passed (fake) | The engine lists no models. |
| `desktop.conversation.a6` streaming, work, Markdown | blocked (needs provider); passed (fake) | `conversation.spec`, `replies.spec` |
| `desktop.conversation.a7` queued messages | blocked (needs provider); untested (fake) | They render, but no test covers them (W16-F16, routed to W38). |
| `desktop.conversation.a8` unknown outcome, no replay | passed (fake) | `conversation.spec` (ADR 0005) |
| `desktop.conversation.a9` routine runs in their Space | blocked (needs provider); passed (fake) | `conversation.spec`: a routine's question shows in its Space and is answered there once, its last run shows as a line, and the bot's page still lists it (W36). Runs on the engine need a model turn. |
| `desktop.requests.a1` approval | blocked (needs provider); passed (fake) | |
| `desktop.requests.a2` confirm "always" | passed (fake); blocked (needs provider) on the engine | `requests.spec`: Cancel sends nothing, confirming sends once, and Needs you asks too (W33). |
| `desktop.requests.a3` question | blocked (needs provider); passed (fake) | |

### Files, bot's page, phone, Settings, Quit

| Assertion | Verdict | Evidence |
| --- | --- | --- |
| `desktop.files.a1` previews | blocked (needs provider); passed (fake) | Reply files need a model turn. A sent file previews on the engine (W35). |
| `desktop.files.a2` isolated HTML | passed (fake) | `replies.spec`. The packaged preview window isn't driven (W16-F15, routed to W38). |
| `desktop.files.a3` Show in Finder, Share, Open | passed (engine, shell stubbed); passed (fake) | `fileActionsEngine.spec`: Show in Finder and Open with Default App get the output's real path. `fileActions.spec`: Share gets a private copy, and Open is offered only for documents, pictures and media (W35). |
| `desktop.files.a4` failed file, Try Again | passed (fake) | `replies.spec` |
| `desktop.bot.a1` page findable, ⌘I | passed (engine) | The bot's menu on the Main Space and View › Bot Page (⌘I) open it (W26). |
| `desktop.bot.a2` name and look | passed (engine) | They survive a relaunch. |
| `desktop.bot.a3` prose and conflict | passed (engine) | |
| `desktop.bot.a4` skills | passed (engine) | |
| `desktop.bot.a5` routines | passed (engine) | Created, paused and deleted, each read back from the engine |
| `desktop.bot.a6` workflow routines | blocked (needs provider); passed (fake) | Proposals come from a model turn. |
| `desktop.bot.a7` default model | blocked (needs provider); passed (fake) | Automatic saves on the engine. |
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

### Still open

- Rows marked "needs provider" need a disposable macOS account with a test
  provider ([shared setup](agents/verification/index.md#shared-setup-and-readiness)).
  They are approvals, questions, Needs you, streaming, queued messages, model
  choice, workflow routines, and reply files. W39 waits on that account.
- The engine checks run only on a developer's Apple Silicon Mac. CI runs the
  fake (W16-F12, routed to W38).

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
