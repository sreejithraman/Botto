# Botto Desktop verification (`desktop`)

This checklist records the behavior Botto Desktop carries forward from the
retired SwiftUI Mac app. The [design doc](../../../design/README.md#named-divergences-from-bottomac)
records deliberate differences. Results and screenshots are in the
[verification record](../../../verification.md#botto-desktop).

## Run it

Run commands in `Desktop/` after `npm ci`, with Node 22.12 or later. The Mac
checks use Apple Silicon and stage the pinned engine (`scripts/t3-engine-pin.json`)
on their first run. On Linux, set `BOTTO_TEST_T3` to the executable from the
matching release for the host architecture. Verify the archive against the
release's `SHA256SUMS` before extracting it. The real-provider run checks the
executable's version against the repository pin.

Never take over the Mac you run on. Launch the app for a proof with
`BOTTO_DESKTOP_BACKGROUND=1`, an absolute `BOTTO_DESKTOP_USER_DATA` of its
own, and its own `BOTTO_DESKTOP_ENGINE_PORT` and `BOTTO_DESKTOP_ENGINE_DATA`
(never 3774 or `~/.botto`). The Playwright fixtures do the same on local runs,
so `npm run test:e2e` (full suite) and `npm run test:e2e:macos` (`@macos` cases)
run unseen on a Mac someone is using. Never set `BOTTO_E2E_FOREGROUND=1`
there: it exists only for the normal-launch case, which CI runs, and the menu
bar shots below, which read the screen. See
[Tests and proof launches](../../../../Desktop/README.md#tests-and-proof-launches).

| Target | Command | What it proves |
| --- | --- | --- |
| Fake | `npm run check` | Typecheck, Vitest and every screen on the in-memory fake, as CI runs them. |
| Disposable engine | `npm run test:e2e:parity` | This checklist's engine assertions, in Playwright cases titled with their IDs (`tests/e2e/parity.spec.ts`). |
| Disposable engine | `npm run test:e2e:engine` and `npm run check:live` | The window and the T3 client against the engine (W2–W4, W8, W13). |
| Packaged app | `npm run package`, `npm run package:smoke`, `npm run package:engine-check` | The built `Botto.app` starts. Quit and SIGTERM stop its engine and nothing else. |

Set `BOTTO_PARITY_SHOTS=<folder>` to write each screenshot, light and dark, as
`<name>-light.png` and `<name>-dark.png`, with pairing codes and this Mac's
addresses masked. Use a folder outside `Desktop/test-results`, because
Playwright empties that folder at the start of each run. The menu bar's shots read the screen, so they need a foreground launch
(`BOTTO_E2E_FOREGROUND=1`), and fail in a background run. Never take them on a
Mac someone is using.

In `parity.spec.ts`, a recorded gap is `test.fail` and names its follow-up. The
suite passes while the gap is open. Once the gap is closed, that test fails,
which is the cue to update the record. A row that waits on unlanded work is
skipped and names it. So is a row Botto Desktop leaves out on purpose, which
names its decision.

The engine uses a free port and a temporary data folder. The wrapper hides
provider CLIs by default. It never touches `~/.botto`, port 3774, or port 3775.

On 2026-12-07 the maintainer approved using omarsree's existing Codex sign-in
in place for W39. This run uses Linux with Bubblewrap at `/usr/bin/bwrap`.
Set `BOTTO_PARITY_CODEX` to the absolute path of the Codex executable and
`BOTTO_PARITY_CODEX_HOME` to that signed-in Codex home. The harness hides the
home's settings, instructions, skills, rules, and plugins in the Codex
process's mount namespace and disables hooks. Codex uses its credentials
in place, and the test conversations may appear in its history.
The approval is specific to omarsree's existing login and keeps its credentials
in that home. Use a disposable provider account for other runs.

```sh
npm run test:e2e:parity -- --grep @real-model
```

These cases run the engine on loopback with a temporary `HOME` and engine data
folder. They use `gpt-6-luna` for replies and skip when `BOTTO_PARITY_CODEX_HOME`
is unset. Keep account details and credentials out of run artifacts.

Record each assertion as `passed`, `failed`, `blocked` or `untested`, with the
target (fake, engine or packaged), revision and evidence. `pending (W#)` means
the work that adds it hasn't landed yet. `not carried over (decision)` means
Botto Desktop leaves it out on purpose. A fake-only pass covers the screen but
doesn't prove the engine path.

## Checklist

### Engine and window (`desktop.engine`)

- `a1` Launching starts the bundled engine on its data folder and connects to the bot.
- `a2` While the engine starts or a Space opens, the window says so.
- `a3` An engine that can't start says why, with one fix, and starting again works.
- `a4` A running engine the window can't reach offers Reconnect and Pair Again.
- `a5` A restarted engine reconnects, and the same Spaces come back.
- `a6` The person can put Botto to sleep and wake it (BottoMac's Engine menu).
  Not carried over (W16-D1): the engine runs while Botto runs
  ([named divergences](../../../design/README.md#named-divergences-from-bottomac)).
- `a7` A menu bar item shows whether Botto is running and carries Open Botto, Pair a Phone… and Quit
  Botto. Without Sleep, Restart or the server log (W16-D1, option C); its face rests while the engine is down,
  and the menu offers the window's own fix.
- `a8` The server log can be read and copied.
- `a9` A custom `t3` executable is honoured.
- `a10` Quit and SIGTERM stop the engine's whole process group, and leave a separately started engine running (`npm run package:engine-check`).
- `a11` Closing the window leaves Botto running, and it opens a window again.

### First run (`desktop.first-run`)

- `a1` A new bot gets a name and a face. `bot.json` saves both, and the Main Space takes the name.
- `a2` With no working provider, a guide names Claude and Codex, opens Terminal, and checks again when the person comes back.
- `a3` A set-up bot whose provider stops working still gets that help outside first run (BottoMac's provider banner).

### Spaces (`desktop.spaces`)

- `a1` The Main Space comes first, then pinned Spaces, then the rest. Archived Spaces are out of the list but can be reached.
- `a2` Typing a new name starts a Space. The engine holds it.
- `a3` A New Space command has ⌘N.
- `a4` Any Space can be renamed, the Main Space included.
- `a5` Spaces other than Main can be pinned and unpinned.
- `a6` Spaces other than Main can be archived and restored. An archived Space says so, and offers a way back.
- `a7` A Space with news shows as unread, and reading it clears that on the engine.
- `a8` A Space waiting on the person shows "needs you", from a real engine request.
- `a9` Search finds Spaces and the bot's files.
- `a10` "While you were away" sums up what happened.
- `a11` A Space that didn't open says so, with Retry.

### Conversation (`desktop.conversation`)

- `a1` A Space shows its history and follows changes as they happen.
- `a2` Sending (⌘↩) puts the message in this Space, and Stop (⌘.) stops the run. A run that fails says so in plain words.
- `a3` Each Space keeps its own draft while the person moves around.
- `a4` Files attach by picker or drop, can be removed before sending, travel with the message, and open from it.
- `a5` Each Space's model can be chosen, and the engine keeps it.
- `a6` Replies stream in, with the work shown and Markdown read as prose.
- `a7` Messages waiting behind a running turn show as queued.
- `a8` A send whose outcome is unknown asks the person to check, and is never sent again on its own (ADR 0005). A failed send keeps the draft.
- `a9` A routine's run shows in its Space.

### Requests (`desktop.requests`)

- `a1` An approval is answered in place.
- `a2` A choice that lets the bot repeat actions without asking ("always") is confirmed before it's sent.
- `a3` A question is answered in place, by choice or typed answer.

### Files and previews (`desktop.files`)

- `a1` Images, PDFs, text and code preview. Save writes the same bytes.
- `a2` HTML previews in isolation, with no network and no host access (ADR 0004).
- `a3` A preview offers Show in Finder, Share, Open with Default App, and Save and Open.
- `a4` A file that can't open says why, with Try Again.

### The bot's page (`desktop.bot`)

- `a1` The bot's page can be found from the window and opened with ⌘I.
- `a2` The name and look change, and stay changed after a relaunch.
- `a3` Personality and memory save themselves. A change made elsewhere keeps both versions until the person chooses.
- `a4` Skills are listed, and each opens.
- `a5` Routines can be created, paused and deleted, and the engine keeps each change.
- `a6` Workflow routines can be turned on, paused and deleted, and their questions answered.
- `a7` A default model is chosen for new Spaces.
- `a8` The page lists what the bot made ("Made by Botto", See all), and shows the bot's folder in Finder.
- `a9` The page links to phone pairing and the server log.

### Phone pairing (`desktop.pairing`)

- `a1` Pairing shows a code for each route, names any route that failed, and offers Fresh Link and Copy Link. A phone pairs with the code.
- `a2` A Pair Phone command has ⇧⌘P.

### Phone notifications (`desktop.notifications`)

- `a1` With a relay set up, Space activity reaches the push bridge (on a free port in tests, never 3775).
- `a2` Settings shows the bridge's state, with Copy Code for each route.

### Settings (`desktop.settings`)

- `a1` Settings shows and sets the custom `t3`, and shows the server port and data folder.
- `a2` Updates: a beta switch, and Check for Updates in Settings and the app menu.
- `a3` Settings opens with ⌘,.

### Quit (`desktop.quit`)

- `a1` Quitting saves waiting personality and memory text first.
- `a2` If the text can't save, quitting is refused with Keep Botto Open or Quit Without Saving.
- `a3` Restarting the engine saves waiting text first. (BottoMac's Sleep does too; Sleep isn't carried over, W16-D1.)
