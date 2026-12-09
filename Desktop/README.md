# Botto Desktop

Botto's Electron app for Mac. It is built in TypeScript (strict),
React and Vite, in the root npm workspace. Why, and how it is isolated:
[ADR 0016](../docs/adr/0016-electron-desktop-with-typescript-t3-client.md).

The window is the design system's shell. It opens on Home: the bot's face and
greeting, what needs you, every Space as a card, and a field that finds or
starts a Space. A Space opens on its conversation. It runs on Botto's local
engine, which the app starts, through the TypeScript T3 client in `src/core`,
or on an in-memory fake. The full screens
come next.

## Commands

Run these in `Desktop/` with Node 22.12 or later.

| Command | What it does |
| --- | --- |
| `npm ci` | Install exactly what the lockfile pins. |
| `npm run dev` | Run the app with hot reload. |
| `npm run build` | Build main, preload and renderer into `out/`. |
| `npm start` | Run the built app. |
| `npm run typecheck` | Check the contract, main, renderer and tests separately. |
| `npm test` | Vitest unit tests. |
| `npm run test:e2e` | Build, then drive the app with Playwright's Electron runner, in background mode ([Tests and proof launches](#tests-and-proof-launches)). |
| `npm run test:e2e:macos` | Build, then run only the `@macos` cases, the ones CI's Linux suite skips. |
| `npm run package` | Build an ad-hoc signed `dist/mac-*/Botto.app`, with the pinned engine in `Contents/Resources/T3Engine`. |
| `npm run package:smoke` | Launch the packaged app and check it starts. |
| `npm run package:engine-check` | Check that Quit and SIGTERM stop the packaged app's engine, and only its engine. |
| `npm run engine:stage` | Stage the pinned engine in `resources/`, for running the engine from the repo. |
| `npm run check` | Typecheck, Vitest and Playwright, as CI runs them. |
| `npm run check:live` | The T3 client against a disposable pinned engine (pair, Spaces, send, upload, download, reconnect). |
| `npm run test:e2e:engine` | Build, then run the window's smoke on a disposable pinned engine. |
| `npm run test:e2e:parity` | Build, then run the [Desktop parity checklist](../docs/agents/verification/features/desktop.md) on a disposable pinned engine. |
| `npm run sync:t3-contracts` | Copy T3's contracts from the engine pin into `../packages/core/vendor/`; `-- --check` compares instead. |

CI runs the first group (through `package:smoke`) in the `desktop` job of
`.github/workflows/ios.yml`, which the required `verify` check waits on. The
engine checks download the pinned engine with `scripts/bundle-t3-engine.sh`,
need an Apple Silicon Mac, and run locally, like `scripts/check-t3-live.py`.
They start `t3` on a free loopback port with a temporary data folder, never
`~/.botto` or ports 3774 and 3775, and no model turn runs.

## Layout

| Folder | Holds | May import |
| --- | --- | --- |
| `src/contract` | The Desktop preload bridge, preview and IPC client. | `@botto/core/contract` |
| `src/core` | The TypeScript T3 client: the engine-backed `BottoService` and the rules it shares with BottoCore. | `contract`, Node built-ins, `@botto/core/t3` |
| `@botto/core/fake` | The in-memory `BottoService` and its seeds. | `contract` |
| `src/main` | The main process: window, `botto-app:` scheme, CSP, hardening, IPC, service host, and the engine supervisor in `src/main/engine`. | `contract`, `core`, `fake`, `platform`, Electron, Node |
| `src/preload` | Exposes the bridge as `window.botto`. | `contract`, Electron's renderer APIs |
| `src/platform` | The only code that may differ by operating system. | Electron |
| `src/renderer` | The window's entry, its route registry and its screens (`src/renderer/src/screens`). No Node. | `contract`, `ui`, `@botto/core/domain`, browser APIs |
| `src/ui` | The design system’s components, app shell and avatar. No Node. | `contract`, `@botto/core/domain`, `@botto/core/tokens`, browser APIs |
| `../packages/core/vendor/t3-contracts` | `@t3tools/contracts` from the engine pin, unmodified. Never edit it. | `effect` (types only) |

## The design system

`src/ui` holds Botto's design language as code; [docs/design](../docs/design/README.md)
says how to use it and where desktop and iPhone differ.

| Folder | Holds |
| --- | --- |
| `@botto/core/tokens` | `tokens.ts`, the one source for colour, type, spacing, radius, elevation and motion. `tokens.css` and `tokens.json` are generated from it: `npm test -w @botto/core -- -u` rewrites them. |
| `components` | Buttons, fields, cards, the Needs-you card, rows and tiles, sheets and dialogs, menus, the toast, the composer frame, the find-or-start field, the bot's face and speech, and the shared problem and state screens. |
| `shell` | The window: the sidebar of Home and Spaces, a Space's floating header, routes, the current Space and its neighbours, and the window-wide states. |
| `gallery` | `ui-gallery.html` in the built app: every token and component, light and dark (`?theme=dark`). |
| `avatar` | W5's bot avatar. |

A screen lives in its own folder under `src/renderer/src/screens/`, exports a
`ScreenRoute`, and adds one line to `src/renderer/src/routes.tsx`. It reads the
service, the snapshot and navigation from `useShell()`.

## The T3 client

`src/core/engineService.ts` is `BottoService` on a real engine. It runs on the
engine supervisor (below): the engine operations and events pass through, and
it connects whenever the supervisor reports the engine `running`, a restart
included, and stops trying while the engine is down. It pairs with the link
`t3 serve` printed at startup, else a fresh `t3 pair`, keeps that pairing
encrypted with Electron `safeStorage` (in memory only for a
[background launch](#tests-and-proof-launches)), and pairs again on its own when the
engine refuses it. `BOTTO_DESKTOP_WORKSPACE_ROOT` sets the bot workspace a
fresh pairing opens.
It opens the bot's project, adopts or creates the Main Space (ADR 0014), and
keeps the Space list and the open Space's conversation live. A lost connection
reconnects with backoff and reopens the selected Space. A conversation action
needs the current selection (ADR 0003), and a mutation whose reply was lost
rejects with `uncertain` and is never replayed (ADR 0005). The bot workspace,
`src/core/workspace.ts`, reads and saves the bot's personality and memory
(an expected-text save rejects with `conflict` when the file changed
elsewhere), its skills, outputs, routines and workflow routines, providers and
models, setup, name and look.

T3's wire lives in one module, `../packages/core/src/t3/wire.ts`: the RPC socket, the HTTP
calls and the wire shapes, typed against the vendored contracts. To adopt a new
T3 release, bump `scripts/t3-engine-pin.json`, run `npm run sync:t3-contracts`,
and let typecheck show what changed. A Vitest check fails while the vendored
commit and the pin differ. The contracts' sources are checked with two of their
own compiler options in `../packages/core/tsconfig.vendor.json`. Core keeps
`effect` as a development dependency for their types.

`projection.ts` and `shelf.ts` port BottoCore's `T3ProjectionMapper`,
`T3ThreadProjection` and `T3ChatShelf`. Rules both clients must agree on (the
derived project and Main Space IDs, `bot.json`'s exact bytes, the saved pairing's
shape) read the same fixtures as the Swift tests in
`Tests/BottoCoreTests/Fixtures`.

## The service contract

`../packages/core/src/contract/service.ts` is everything the UI asks of a bot host.
Each value in `../packages/core/src/contract/model.ts` names the BottoCore type it mirrors. Live changes arrive through `subscribe` as whole new
values. Failures reject with a `BottoServiceError`; code `uncertain` means the
change may have happened and must not be replayed (ADR 0005).
A conversation carries its `selection`, which names this opening of the Space.
Send, stop and answers hand it back, and the host refuses one taken on an
earlier opening (after switching away and back, or reconnecting) with
`invalid`. An answer to a request whose ID shows more than once is refused
too (ADR 0015).

The renderer gets a `BottoService` from `service.ts`, which wraps the bridge,
and keeps its state current with `applyEvent`. Replies render through the
`ReplyContent` slot, so rich content plugs in without the conversation knowing.

A contract change goes through the program coordinator. `bottoServiceMethods`
must list every operation; typecheck fails if one is missing.

## The engine

On `BOTTO_DESKTOP_SERVICE=engine`, the main process runs the local T3 engine
(`src/main/engine`), as BottoMac's `LocalT3ServerManager` does: `t3 serve
--port 3774 --lan --base-dir ~/.botto/t3-server`, so an existing bot opens
unchanged. It runs the t3 executable chosen in Settings, else the bundled
engine (Apple Silicon only), else `t3` on PATH. Each command leads its own
process group. Stopping, Quit and SIGTERM stop the whole group, escalating to
SIGKILL after a second, and leave an engine started outside Botto running.
The executable is spawned directly, never through `ELECTRON_RUN_AS_NODE`,
which the package's fuses turn off.

The UI sees the engine's state, its LAN and Tailscale routes and its server
log through `BottoService` (`startEngine`, `engineLog`, the `engine` and
`engineLog` events, and so on). Main-process code reaches pairing through the
supervisor: `takeStartupPairingLink` and `mintPairingLink` (`t3 pair`), with
`routePairingURL` to move a link onto a route. `src/main/engine/service.ts`
hands the supervisor to the T3 client.

Checks and side-by-side runs never touch your own engine:

- `BOTTO_DESKTOP_ENGINE_PORT`: the engine's port instead of 3774.
- `BOTTO_DESKTOP_ENGINE_DATA`: an absolute data folder instead of `~/.botto/t3-server`.
- The executable override is saved as `engine.json` in the settings folder.

### Botto's provider homes

The engine runs Claude and Codex with Botto's own homes (ADR 0020), so bot
threads stay out of Claude Code, the Claude app and the Codex app, and bots
don't use the person's own skills, MCP servers or instructions. The homes are
`providers/claude` and `providers/codex` in the engine data folder. The
supervisor (`src/main/engine/providerHomes.ts`) creates them, private to this
user, and passes them to `t3 serve` as `CLAUDE_CONFIG_DIR` and `CODEX_HOME`,
whatever the launching shell set, and drops an inherited `CODEX_SQLITE_HOME`.
A `homePath` set for a provider in T3's settings wins over them.

- **Signing in.** Each home has its own sign-in. Botto never copies the
  person's sign-in into its homes. The provider guide's command names
  Botto's home, for example
  `CLAUDE_CONFIG_DIR=/Users/you/.botto/t3-server/providers/claude claude auth login`.
  Claude keys its Keychain sign-in to that exact path. When T3's settings
  choose a home Botto can't name, or before the engine has reported the
  provider, the guide offers no Terminal command.
- **Earlier threads.** Botto doesn't copy or move anything from the person's
  own homes. A bot thread from before this change can't resume its old
  native session in Botto's home. For Claude, the first reply fails with
  T3's "Send the message again to continue in a new Claude session with this
  thread's history", and sending again does that. Its old sessions stay in `~/.claude` and
  `~/.codex`, untouched, and still show in Claude and Codex. Only new turns
  and new threads stay out of them.
- **If a home can't be made**, the server log says so and the engine starts
  anyway; that provider fails rather than fall back to the person's home.

## Running on the fake

`BOTTO_DESKTOP_SERVICE` picks the service: `engine` (the default) or `fake`.
The fake simulates the engine too. For the fake:

- `BOTTO_DESKTOP_FAKE_SEED`: `default` (Pip, its Main Space and four Spaces),
  `fresh` (no bot yet) or `rich` (the default plus Kitchen redo, whose replies
  use Markdown, code, file cards and every preview kind, with real file bytes).
- `BOTTO_DESKTOP_FAKE_REPLY_MS`: how long the fake bot takes to reply.
- `BOTTO_DESKTOP_USER_DATA`: a settings folder, so runs don't share state.

## Tests and proof launches

Set `BOTTO_DESKTOP_BACKGROUND=1` for any launch that isn't the person's own: a
test, or an agent's proof run. On macOS, Botto then becomes an accessory app
that never activates: no Dock icon, no menu bar or menu bar item, no `app.focus` and no window
`focus()`. Each window, previews included, shows with `showInactive()`, fully
transparent and click-through. It still draws, counts as visible, and takes
Playwright's input, and screenshots read its pixels. Nothing comes in front of
the person's work or takes their keystrokes. If Botto ever becomes the active
app anyway, it warns on stderr. On other systems windows show as usual, and a
launch without the flag behaves exactly as before (`src/main/presentation.ts`).
On every system, a background launch needs its own settings folder: an
absolute `BOTTO_DESKTOP_USER_DATA` that isn't the person's. Without one it
refuses to start, because sharing their folder would share their
single-instance lock and bring their Botto forward. Give it its own engine
port and data too, as below, or it starts an engine on the person's. On every system it keeps its pairing in memory, never asking the system's
secret store, such as the Keychain. On macOS, its startup errors go to stderr
instead of an alert. What a person chooses on
purpose still reaches the screen: file pickers, Show in Finder, Open with
Default App, Open Terminal, links that open the browser, and the share menu.
A background proof stubs these in the main process or leaves them alone, as
the e2e cases do (`stubShell` in `tests/e2e/fixtures.ts`).

```sh
BOTTO_DESKTOP_BACKGROUND=1 BOTTO_DESKTOP_USER_DATA="$(mktemp -d)" \
  BOTTO_DESKTOP_ENGINE_PORT=3874 BOTTO_DESKTOP_ENGINE_DATA="$(mktemp -d)" npm start
```

The Playwright fixtures set the flag on local runs (the `background` fixture).
Playwright gives each page Chromium's focus emulation, so
`document.hasFocus()`, `toBeFocused` and Tab order hold in an inactive window.
CI launches Botto as a person would, so its Mac runner still exercises real
activation and focus. `tests/e2e/background.spec.ts` checks both launches.

Where the e2e suite runs:

- **A Mac someone is using** runs the full suite in background mode with
  `npm run test:e2e`, or only the `@macos` cases with
  `npm run test:e2e:macos`. Nothing comes forward or takes focus.
- **CI** runs both suites on pull requests: Linux under `xvfb-run` without
  the `@macos` cases, and the Mac runner with them. On `main`, the Mac runner
  runs the full suite.
- **`BOTTO_E2E_FOREGROUND=1`** turns background mode off for every launch in a
  run except `background.spec.ts`'s background case. It exists for the
  normal-launch case in that spec, which otherwise runs only in CI, and for
  the parity menu bar shots (`BOTTO_PARITY_SHOTS`), which read the screen and
  run nowhere else. Agents never set it on a Mac someone is using.

omarsree has no Xvfb, so it doesn't run the e2e suite.

## Rich replies and previews

`src/renderer/src/replies` fills the conversation's reply-content slot. It ports
BottoCore's `ReplyContent` and `ArtifactReferences`, and reads the same fixtures
as their Swift tests. An assistant reply's Markdown reads as prose, and its code
shows highlighted, with Copy. HTML and SVG fences open as previews, with their
source a click away. Mermaid stays code. Every file the reply delivers
(`MEDIA:`, `@file:`, `::preview{file=…}`, its attachments) or names (links to
host paths, `file://`) becomes a card or an inline chip. Each card previews or
saves its file, and its download names the Space it shows in. Other roles stay
plain text, and raw HTML in prose shows as its source.

A preview opens in its own window (`src/main/preview.ts`, ADR 0004). Each window
gets an in-memory session that serves only `botto-preview://preview`: the
viewer page (`src/renderer/src/previews/viewer`), the file's description and the
file. The window has no preload, so no bridge, and it runs sandboxed with no
permissions, downloads or dialogs. Every request off that scheme is cancelled,
and anything else would go to a proxy that isn't there. HTML and SVG run in a
sandboxed frame with an opaque origin, under a CSP that fetches nothing.
Pictures and PDFs (Chromium's own viewer) draw as themselves. Text, code,
Markdown and tables read as text. Anything else is refused: save it instead.
Escape closes a preview. `tests/e2e/replies.spec.ts` proves that an HTML
preview's network requests and host calls are refused.

### File actions

A file in a message, a reply or the bot's page shows as a card
(`FileCards.tsx`). Its menu previews, saves and, on macOS, shares any file. The
bot's outputs also show in Finder and open in their default app, and the bot's
page shows the bot's folder in Finder. The preview window keeps no host actions
(ADR 0004), so these live on the card.

Share works on a private copy of the bytes Botto downloaded: a folder only
this user can read, unexecutable, marked as downloaded, and gone when Botto
exits (`src/main/share.ts`).

Show in Finder and Open with Default App never take a path from the renderer.
They name an output by its `relativePath`, or (Show in Finder only) the bot's
folder or the engine's data folder (Settings), and the preload passes on
nothing else (`localFileIn`). The main process asks the service for the bot's
folder, its outputs or the engine's data folder again, and uses
only a listed regular file that is still inside the folder once links are
followed (`src/main/localFiles.ts`). Open then opens the file itself, so the
person's changes stay, and only when it is a document, picture or media file
(`opensWithDefaultApp`, an allowed list checked again on the real path). A
script, web page, program or shortcut gets no Open item and is refused if asked
anyway. Nothing opens in another app unless the person picks Open with Default
App.
`tests/e2e/fileActions.spec.ts` stubs `shell` and the share menu and checks
what each was given.

## Bot avatars

`src/ui/avatar` draws bots with [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar)
0.5.2 from npm. `<BotAvatar look={{ definition: "cat", material: "fluffy" }} activity="thinking" />`
mounts the engine's live renderer; every avatar shares its one frame loop, and
`reducedMotion` defaults to the system setting.

| File | Holds |
| --- | --- |
| `activity.ts` | `BotActivity` (Work phases, needs you, Turn reactions, offline), `activityOf` from service state, and `avatarLook`, the one mapping onto the engine's states and moods. |
| `catalog.json` | The looks a bot can wear. Placeholder: the engine's examples and its gallery. |
| `catalog.ts` | Reads and validates the catalog; `resolveLook` falls back to the first look for an unknown or invalid one. |
| `materials.ts` | Maps the stored names `flat`, `fluffy` and `glass` to the engine's materials. |
| `texture.ts` | `texturePolicy`: fluffy and glass only on faces of 44 px or more, and at most 12 animating textured faces at once; the rest draw flat. A face scrolled out of view gives up its place, so faces on screen win. |

`avatar-gallery.html` in the built app is a contact sheet of every look,
material and activity, plus the layouts `tests/e2e/avatar.spec.ts` compares
against the engine's own still output.

## Writing Playwright tests

Import `test` and `expect` from `tests/e2e/fixtures.ts`. The `page` fixture is
the Botto window. `test.use({ service, fakeSeed })` sets the fixture flag, and
`BOTTO_E2E_SERVICE` sets it for a whole run. With `service: "engine"`, the
`engine` fixture gives the app's own supervisor the pinned engine on a free
port with temporary data. It runs through a wrapper with a temporary HOME and
no provider CLIs on PATH, so no model turn can run, and it gets a default model
it can't start unless `engineModel: false`, so Spaces exist and sends are
accepted. `tests/e2e/engineClient.spec.ts` shows how, including a second client
standing in for a phone. `withFake(app, (fake) => ...)`
reaches the fake's test controls in the main process: `failNext` to make the
next call fail without running (for example with `uncertain`), `loseNextAck` to
run it and then lose the acknowledgment (optionally with the connection),
`mutationLog` for every call that may change something, `receiveReply`,
`setConnection`, `setEngine` (for example `failed` with a reason),
`appendEngineLog`, `ask` (the bot waits on an approval or question in a Space),
`reserveMainSpace` (the Main Space is gone and its replacement ID is reserved,
ADR 0014), `phoneScans` (a phone uses the newest pairing link), `pairedPhone`
(a phone paired before the window opened) and `reset`. `test.use({ fakeReplyMs })` slows the fake bot's replies,
for a turn that stays running.
