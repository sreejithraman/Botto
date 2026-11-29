# Botto Desktop

The Electron app that will replace BottoMac. It is built in TypeScript (strict),
React and Vite, with its own `package-lock.json`. Why, and how it is isolated:
[ADR 0016](../docs/adr/0016-electron-desktop-with-typescript-t3-client.md).

Today the window runs on an in-memory fake and shows a plain placeholder. The
engine, the T3 client and the real screens come next.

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
| `npm run package` | Build an ad-hoc signed `dist/mac-*/Botto.app`. |
| `npm run package:smoke` | Launch the packaged app and check it starts. |
| `npm run check` | Typecheck, Vitest and Playwright, as CI runs them. |

CI runs all of these in the `desktop` job of `.github/workflows/ios.yml`, which
the required `verify` check waits on.

## Layout

| Folder | Holds | May import |
| --- | --- | --- |
| `src/contract` | `BottoService`, its events and values, the preload bridge type, and the transport. | Nothing but itself: no Node, DOM or Electron. |
| `src/fake` | The in-memory `BottoService` and its seeds. | `contract` |
| `src/main` | The main process: window, `botto-app:` scheme, CSP, hardening, IPC, service host. | `contract`, `fake`, `platform`, Electron, Node |
| `src/preload` | Exposes the bridge as `window.botto`. | `contract`, Electron's renderer APIs |
| `src/platform` | The only code that may differ by operating system. | Electron |
| `src/renderer` | The React UI. No Node. | `contract`, browser APIs |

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

## Running on the fake

`BOTTO_DESKTOP_SERVICE` picks the service: `fake` (the default for now) or
`engine` (not built yet). For the fake:

- `BOTTO_DESKTOP_FAKE_SEED`: `default` (Pip, its Main Space and four Spaces) or
  `fresh` (no bot yet).
- `BOTTO_DESKTOP_FAKE_REPLY_MS`: how long the fake bot takes to reply.
- `BOTTO_DESKTOP_USER_DATA`: a settings folder, so runs don't share state.

## Writing Playwright tests

Import `test` and `expect` from `tests/e2e/fixtures.ts`. The `page` fixture is
the Botto window. `test.use({ service, fakeSeed })` sets the fixture flag, and
`BOTTO_E2E_SERVICE` sets it for a whole run. `withFake(app, (fake) => ...)`
reaches the fake's test controls in the main process: `failNext` to make the
next call fail (for example with `uncertain`), `receiveReply`, `setConnection`
and `reset`.
