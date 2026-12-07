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

These iOS checks cover the SwiftUI app in `App/`. The Expo app in `Mobile/`
has no recorded recipe results yet. Each iPhone and iPad recipe says how it
will be checked there ([two iPhone and iPad apps](agents/verification/index.md#two-iphone-and-ipad-apps)).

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
