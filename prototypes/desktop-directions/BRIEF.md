# Botto Desktop design directions — builder brief (PROTOTYPE ONLY, never merged)

Botto is a companion app: one **Bot** (a drawn face + name) backed by a local engine (T3) on the
user's Mac. The user talks with it in **Spaces**. We are redesigning the desktop app's whole flow and
look (it is moving to Electron). The user said of today's Mac app: "the overall flow and look of the UI
is the issue". Three directions will be compared side by side; the user picks one (decision W6-D1).

## What is wrong with today's Mac app (BottoMac, SwiftUI) — study notes

- **Engine is a user concept.** Sidebar face shows "Asleep / Wake Botto"; menus have "Wake Botto", "Put
  Botto to Sleep", "Restart Engine"; a menu-bar extra; an "Engine" menu. New design: the engine starts
  with the app and is invisible unless it fails. Advanced controls (log, restart, port, data folder,
  executable override) stay reachable for recovery, but buried.
- **The bot's page hides in an inspector** behind clicking the face or ⌘I ("Show Botto"). It has
  Personality, What Botto remembers, Routines, Skills, Made by Botto (files), Advanced (default model,
  Botto's folder, connection, Pair Phone, Server Log).
- **Pairing a phone lives in menus** (Engine ▸ Pair Phone… opens a separate window with QR, routes
  LAN / Tailscale / HTTPS tunnel, "Fresh Link", "Copy Link"; link expires in 5 min, works once).
  Phone notifications code is buried in Settings.
- **Starting a Space** is a separate "fresh page": big face, greeting, "What are we getting into?",
  a "While you were away" list, an optional "Name this space" field above the composer.
- **Files** are scattered: search in the sidebar covers files, the inspector has "Made by Botto",
  previews open in a sheet.
- **Errors each work their own way:** banners at top of detail ("Acknowledge" for an uncertain send),
  mood states replacing the pane ("Can't reach Botto" with Reconnect / Pair Again), a provider banner
  with a popover guide, a full-pane provider guide ("Botto needs a brain").
- Today's look: warm paper (#FBF9F4 light / #131211 dark), surface #F1EEE9, action orange
  (#A84000 light / #FF8C70 dark), selection peach, SF Rounded for titles, pill buttons, hairline rows.
  Bot replies are plain text without bubbles; only the user's messages are bubbles. Approvals are
  peach cards with a primary go-ahead and quieter alternatives.

## Vocabulary you must keep (GLOSSARY.md)

Bot, Space, Main Space, Pairing, Route, Artifact, Output, Reference, Activity cue, Work phase, Turn
reaction. Say "Space" (capitalized as a UI noun is fine), "Main Space". Never "channel", "thread",
"chat", "engine" in primary UI copy (only inside recovery/advanced). The Main Space initially has the
bot's name, can't be archived. Spaces are lasting, never grouped by age; list order = Main Space,
pinned, others by recent activity, then a quiet Archived link (ADR 0014). An unnamed new Space shows
"New space" until it gets a title from its first message.

Behavior rules (App/Views/AGENTS.md, ADR 0005): keep cached content visible while offline; allow
typing offline; when a blocked action is attempted offline show "Reconnecting…"/guidance *beside that
action*; never queue or replay sends/approvals after reconnect — the user must deliberately retry; keep
drafts after failure. An uncertain send must never be silently resent. Untrusted HTML previews run
isolated with no network and no host actions (ADR 0004) — say so quietly in the preview.

## Shared code (read it; do NOT edit anything in shared/)

- `shared/core.js` — exports `html` (htm + Preact), hooks, `mount(App, css)`, `useStore()` →
  `[state, act]`, `act.*` actions, `scene(step)` seeds, `STEPS`, `shelf(state)` (main / pinned / others
  / archived / needsYou / away), `selectedSpace`, `allFiles`, `activityOf(state)`, `STATUS_WORDS`,
  `FILES`, `MODELS`, `Markdown`, `FileBody` (preview body incl. sandboxed HTML), `FakeQR`,
  `useCountdown`, and re-exports `Face`, `FaceShapes`, `FaceColors`, `SHAPES`, `COLORS`, `STILL`.
- `shared/face.js` — `Face` draws the **real** bot face with the shared Open Bot Avatar engine
  (`<script src="shared/OpenBotAvatarEngine.js">` must be loaded as a classic script in your HTML head
  before your module). Props: shape, color, size, activity (idle | thinking | tools | working |
  replying | waiting | sleeping | offline | error), reaction ('happy' | 'surprised'), reactionKey,
  still. Cues read CSS vars `--accent`, `--on-accent`, `--paper`, `--muted`, `--danger`.
- Read the whole of `shared/core.js` before you start: the state shape, each `scene()` step and every
  `act` function are your fake BottoService. Local UI state (open menus, palette, tabs) belongs in
  your own components via `useState`.
- `act.go(step)` jumps to a seeded step; the prototype shell (index.html) calls it via postMessage.
  When your own flow moves to a new journey step, call `act.setStep(id)` so the shell follows
  (core already does this for setup → provider → first, approvals → files).
- `index.html` is the switcher shell (iframe 1180×760). Your file must also work standalone.

## Your deliverable

One self-contained page `<letter>-<name>.html` in `prototypes/desktop-directions/` (you may add a
folder of the same name for extra modules/CSS). Structure:

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Botto · A Home</title><script src="shared/OpenBotAvatarEngine.js"></script></head>
<body><div id="app"></div><script type="module">
import { html, mount, useStore, ... } from './shared/core.js';
... components ...
mount(App, CSS);
</script></body></html>
```

Requirements:

1. **Every step in `STEPS` renders correctly at `?step=<id>`** (launch, setup, provider, first,
   return, new, approval, files, preview, bot, pair, err-engine, err-conn, err-send) AND is reachable by
   clicking through the journey (e.g. launch → setup → provider → "Check again" → Main Space; type and
   send works; open Spaces; start a new Space by typing; answer the approval and the question → reply
   with files; click a file → preview; open the bot page; open pairing; errors have their one fix
   button which works: Try again / Reconnect / Check / Send again).
2. **Light and dark** via tokens on `:root`, `:root[data-theme="dark"]`, and
   `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {...} }`. Explicit body
   background. Every step must look right in both.
3. Designed for a **1180×760** Mac window; must not break down to ~900×620. Draw a believable Mac
   window chrome: a top strip with traffic-light dots (decorative, `aria-hidden`), as part of the app
   (title-bar area integrated with the app's toolbar, like a modern Mac app). No horizontal scroll.
4. Keyboard and accessibility: real `<button>`s, labels on icon buttons, visible focus rings, ⌘/Ctrl+N
   for New Space where it makes sense, Enter to send (Shift+Enter newline), Esc closes overlays.
   Shortcuts must not fire while typing in inputs unless they are modifier shortcuts.
5. Use the real `Face` everywhere the bot appears (large live face where the direction wants presence;
   `still` for small repeated faces). The Main Space row/tab/tile shows the bot face.
6. Use seeded content from core (bot "Pip", Spaces Kitchen renovation / Japan trip / Running plan /
   Taxes 2026 / Book club, files, routines, skills…). Copy is plain, warm and short. No lorem ipsum.
7. Quality bar: this is a taste decision for the user, so the craft must be high. Distinct, coherent
   visual identity per direction (typeface roles, color, shape, density, hierarchy), not a generic
   template. Read `/Users/sree/.claude/skills/ui-design/references/art-direction.md` and
   `/Users/sree/.claude/skills/ui-design/references/web.md` first. Avoid the generic tells listed there.
   Only system fonts (no network fonts): e.g. `ui-rounded`, `-apple-system`/`system-ui`,
   `ui-serif` ("New York"), `ui-monospace`.
8. Don't add features beyond today's app (no new product features); you may *move and re-present*
   them. Prototype-only things (fake QR) are fine.

## Check your work

A static server already runs: `http://127.0.0.1:8761/` serves this folder (if not, start
`python3 -m http.server 8761 --bind 127.0.0.1` from this folder in the background). Screenshot every
step with:

```sh
cd /private/tmp/claude-501/-Users-sree--t3-worktrees-Botto-proto-desktop-direction-82c90c3530585e02/bb2c1248-86ef-4f23-b838-38a8b9c59e00/scratchpad/pw
node /Users/sree/.t3/worktrees/Botto/proto-desktop-direction-82c90c3530585e02/prototypes/desktop-directions/tools/shots.js <your file> /Users/sree/.t3/worktrees/Botto/proto-desktop-direction-82c90c3530585e02/prototypes/desktop-directions/shots/<dir id> "" light,dark
```

Look at every screenshot (Read the PNG) and fix what's off: overlap, clipping, weak hierarchy,
dark-mode contrast, empty-looking states, anything that doesn't read as a finished Mac app. Also click
through the main journey at least once with Playwright (playwright-core is installed in that `pw`
folder; reuse the Chromium executablePath from `tools/shots.js`) and make sure there are no console
errors. Iterate until every step looks finished.

## Report back (short)

- File(s) you created; how to open.
- One paragraph rationale: the direction's point of view and what it fixes about today's flow
  (engine sleep/wake, hidden bot page, pairing in menus, scattered files, inconsistent errors, the
  separate new-space page).
- Navigation model, look (type, color, shape, density), and where each step lives.
- Anything you couldn't make work or any change you needed in shared/ (describe; don't edit shared/).
