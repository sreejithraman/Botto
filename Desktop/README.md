# Botto Desktop

The Electron app that will replace BottoMac. It is built in TypeScript (strict),
React and Vite, with its own `package-lock.json`. Why, and how it is isolated:
[ADR 0016](../docs/adr/0016-electron-desktop-with-typescript-t3-client.md).

Today the window shows a plain placeholder, on an in-memory fake or on the
bundled T3 engine. The T3 client and the real screens come next.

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
| `npm run test:e2e` | Build, then drive the app with Playwright's Electron runner. |
| `npm run package` | Build an ad-hoc signed `dist/mac-*/Botto.app`, with the pinned engine in `Contents/Resources/T3Engine`. |
| `npm run package:smoke` | Launch the packaged app and check it starts. |
| `npm run package:engine-check` | Check that Quit and SIGTERM stop the packaged app's engine, and only its engine. |
| `npm run engine:stage` | Stage the pinned engine in `resources/`, for running the engine from the repo. |
| `npm run check` | Typecheck, Vitest and Playwright, as CI runs them. |
| `npm run sync:t3-contracts` | Copy T3's contracts from the engine pin into `vendor/`; `-- --check` compares instead. |

CI runs all of these in the `desktop` job of `.github/workflows/ios.yml`, which
the required `verify` check waits on.

## Layout

| Folder | Holds | May import |
| --- | --- | --- |
| `src/contract` | `BottoService`, its events and values, the preload bridge type, and the transport. | Nothing but itself: no Node, DOM or Electron. |
| `src/fake` | The in-memory `BottoService` and its seeds. | `contract` |
| `src/main` | The main process: window, `botto-app:` scheme, CSP, hardening, IPC, service host, and the engine supervisor in `src/main/engine`. | `contract`, `fake`, `platform`, Electron, Node |
| `src/preload` | Exposes the bridge as `window.botto`. | `contract`, Electron's renderer APIs |
| `src/platform` | The only code that may differ by operating system. | Electron |
| `src/renderer` | The React UI. No Node. | `contract`, browser APIs |
| `vendor/t3-contracts` | `@t3tools/contracts` from the engine pin, unmodified. Never edit it. | `effect` (types only) |

The T3 client goes in `src/core` (no Electron or DOM imports), and the design
system in `src/ui`.

## The service contract

`src/contract/service.ts` is everything the UI asks of a bot host, mirroring
`Mac/MacBottoStore.swift`. Each value in `src/contract/model.ts` names the
BottoCore type it mirrors. Live changes arrive through `subscribe` as whole new
values. Failures reject with a `BottoServiceError`; code `uncertain` means the
change may have happened and must not be replayed (ADR 0005).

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
`routePairingURL` to move a link onto a route. Until the T3 client exists, the
engine service answers every bot operation with `disconnected`.

Checks and side-by-side runs never touch your own engine:

- `BOTTO_DESKTOP_ENGINE_PORT`: the engine's port instead of 3774.
- `BOTTO_DESKTOP_ENGINE_DATA`: an absolute data folder instead of `~/.botto/t3-server`.
- The executable override is saved as `engine.json` in the settings folder.

## Running on the fake

`BOTTO_DESKTOP_SERVICE` picks the service: `fake` (the default for now) or
`engine`. The fake simulates the engine too. For the fake:

- `BOTTO_DESKTOP_FAKE_SEED`: `default` (Pip, its Main Space and four Spaces) or
  `fresh` (no bot yet).
- `BOTTO_DESKTOP_FAKE_REPLY_MS`: how long the fake bot takes to reply.
- `BOTTO_DESKTOP_USER_DATA`: a settings folder, so runs don't share state.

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
| `texture.ts` | `texturePolicy`: fluffy and glass only on faces of 44 px or more, and at most 12 animating textured faces at once; the rest draw flat. |

`avatar-gallery.html` in the built app is a contact sheet of every look,
material and activity, plus the layouts `tests/e2e/avatar.spec.ts` compares
against the engine's own still output.

## Writing Playwright tests

Import `test` and `expect` from `tests/e2e/fixtures.ts`. The `page` fixture is
the Botto window. `test.use({ service, fakeSeed })` sets the fixture flag, and
`BOTTO_E2E_SERVICE` sets it for a whole run. `withFake(app, (fake) => ...)`
reaches the fake's test controls in the main process: `failNext` to make the
next call fail (for example with `uncertain`), `receiveReply`, `setConnection`,
`setEngine` (for example `failed` with a reason), `appendEngineLog` and `reset`.
