---
status: accepted
---

# Build the desktop app on Electron with a TypeScript T3 client

BottoMac is a SwiftUI app on the shared Swift core, BottoCore. Its flow and look
are being redesigned, and the desktop app should later reach Windows and Linux.
SwiftUI can't follow there, and redesigning the desktop journey moves faster in
a web UI. Botto's desktop app is therefore rebuilt as **Botto Desktop**, an
Electron app written in TypeScript under `Desktop/`. It replaces BottoMac on
macOS once it reaches parity. iPhone and iPad stay native on BottoCore.

## Two clients, one set of rules

On desktop, a TypeScript T3 client in `Desktop/src/core` takes BottoCore's place.
It uses T3's published contracts from the pinned engine commit unmodified, and
keeps Botto's own wire glue in one module. Shared rules are ported from
BottoCore rather than reinvented: the Spaces shelf and search, first-run
provider checks, projection, prose autosave, file kinds, attachment limits,
reply content and artifact references.

That has a cost. Each shared rule now exists twice, and a change to one must be
made in both. Two things keep them in step: ported rules read the same JSON
fixtures as `Tests/BottoCoreTests/Fixtures`, so Swift and TypeScript are tested
against the same cases, and a rule changes in both clients in the same pull
request. A rule that only one client needs stays in that client.

## Process split

The main process owns everything with authority: the engine's lifecycle, the
local pairing credential (in Electron `safeStorage`), the file system, the push
bridge, updates, menus and the tray. It also hosts the one `BottoService`
implementation that the UI talks to.

The renderer runs with context isolation, the sandbox, no Node, and a strict
Content Security Policy: only the app's own scripts and styles, and no network.
It loads from a privileged `botto-app:` scheme, never `file:`, and can't open
windows, navigate away, attach webviews or use device permissions. The preload
script exposes one typed bridge: calls to `BottoService`, its live events, and a
few host actions (open a preview, open a link, save or share a file, show one
of the bot's outputs in Finder or open it in its default app, open the
terminal). Every call is refused unless it comes from the app's own top-level
page. A host action never takes a path from the renderer: Show in Finder and
Open name an output (Show in Finder also the bot's folder or the engine's data
folder), and the main process finds its path from the service: an output only
inside the bot's folder, the data folder only as the engine names it. Open opens only a document, picture or media file from
an allowed list, never a program, script or shortcut. Share hands other apps a
private, unexecutable copy. Code that only one operating system needs lives in `Desktop/src/platform`.

## Isolated previews

[ADR 0004](0004-isolated-rich-content.md) still holds. Its Electron form: untrusted
HTML and SVG render in a separate preview window with its own session
partition, the sandbox, no preload, every network request refused, and no host
actions. Loading a file through an authenticated chat grants it nothing more.

## Consequences

- Screens depend on the `BottoService` contract in `Desktop/src/contract`, not
  on T3. An in-memory fake implements it, so screens are built and tested
  without an engine. Changes to the contract go through review like a change
  to BottoCore's public API.
- Playwright's Electron runner is the one end-to-end seam. A fixture flag runs
  the same tests on the fake or on a disposable real engine.
- The rest of Botto's decisions carry over unchanged, including
  [uncertain mutations](0005-uncertain-mutations.md),
  [the Main Space and lasting Spaces](0014-one-companion-auto-titled-chats.md) and
  [T3 thread IDs as chat identity](0015-t3-thread-ids-are-chat-identity.md).
- Existing Mac users move to Botto Desktop through BottoMac's update path,
  keeping the same data folder, engine port and bundle identifier.
- Once Botto Desktop ships, the README and glossary stop describing a native
  Mac app, and BottoMac is removed only after users have moved over.

The Expo decision for iPhone and iPad is recorded in [ADR 0019](0019-expo-iphone-and-ipad.md).
