# Botto's design language

Botto Desktop and the iPhone and iPad app share one design language: the
same flow, words, components and tokens. They differ only where a platform
works differently, and each difference is named below. Mobile isn't the
baseline; either platform changes when the other shows a better way.

The direction is **A · Home** (program decision W6-D1): your bot is the home
screen. Warm paper, action orange and Allo. Both apps open on the bot's
big live face with a greeting, what needs you, and every Space. Each Space is a
focused room you return Home from. The W6 prototypes are the visual reference.

| Where | What |
| --- | --- |
| [`Desktop/src/ui/tokens/tokens.ts`](../../Desktop/src/ui/tokens/tokens.ts) | The tokens: the one source. |
| [`Desktop/src/ui/tokens/tokens.json`](../../Desktop/src/ui/tokens/tokens.json) | The same tokens as data, for the SwiftUI mirror. Generated. |
| [`Desktop/src/ui/components`](../../Desktop/src/ui/components) | The components every screen uses. |
| [`Desktop/src/ui/shell`](../../Desktop/src/ui/shell) | The window: toolbar, routes, the switcher slot, window-wide states. |
| `ui-gallery.html` in the built app | Every token and component, light and dark. `?theme=dark` pins dark. |

## Principles

1. **The bot is the place.** Home is the bot's face, not a list. Problems,
   guidance and greetings are the bot speaking, beside its face.
2. **One main action.** Each place has at most one orange button. Everything
   else is soft, ghost or a link.
3. **Every problem has one fix.** The bot says what happened in plain words
   and offers the fix. A second action, such as Show details, stays quiet.
4. **Warm and quiet.** Paper, not white; surfaces, not borders. Peach is kept
   for things that need the person, so it always means "you".
5. **Keyboard and VoiceOver first.** Every control has a name, every place
   has a landmark, focus is always visible, and the keyboard reaches
   everything a pointer does.
6. **Show waiting only when it blocks.** Follow
   [UI behavior](../../App/Views/AGENTS.md): cached content stays usable,
   drafts are kept, and nothing is retried or replayed without the person.

## Tokens

`tokens.ts` holds colour, type, spacing, radius, elevation, motion and
layout sizes. Change a value there, then run `npm test -- -u` in `Desktop/` to
rewrite `tokens.css` and `tokens.json`; a plain `npm test` fails while they
differ. The same run checks every text pair below against its contrast
target in light and dark, and checks that every colour naming an iOS asset
still matches that asset.

### Names across platforms

A token's name is the same everywhere; only the spelling changes.

| Token | CSS | SwiftUI |
| --- | --- | --- |
| `color.inkSecondary` | `var(--color-ink-secondary)` | `Color.bottoInkSecondary` |
| `type.title3` | `var(--type-title3)` | `.font(.botto(.title3))` |
| `space[4]` | `var(--space-4)` | `BottoSpace.s4` |
| `radius.card` | `var(--radius-card)` | `BottoRadius.card` |
| `elevation[2]` | `var(--elevation-2)` | `.bottoElevation(2)` |
| `motion.duration.standard` | `var(--motion-standard)` | `BottoMotion.standard` |

Colours that already exist as iOS assets keep the asset's name and values:
`paper` is `BottoPaper`, `surface` is `BottoSurface`, `action` is
`AccentColor`, `actionPressed` is `BottoPressedAction`, `onAction` is
`BottoOnAction`, `selection` is `BottoSelection`, `outgoing` and
`onOutgoing` are `BottoOutgoing` and `BottoOnOutgoing`, and `error` is
`BottoError`. The rest are new on both platforms; W19 adds them as assets.

### Colour roles

| Role | Use |
| --- | --- |
| `paper` | The window and page ground. |
| `surface`, `surfaceStrong` | Quiet fills (tiles, fields, chips) and their hover. |
| `raised` | What floats: speech bubbles, the composer, menus, sheets, the Main Space tile. |
| `ink`, `inkSecondary`, `inkTertiary` | Text, from primary to hints. Tertiary reaches 4.5:1 on paper and raised. |
| `line`, `lineSubtle` | Field borders; hairlines. |
| `action`, `actionPressed`, `onAction` | The one primary action, links, focus, counts. |
| `selection`, `selectionLine`, `onSelection` | Peach: Needs-you cards and the bot speaking about a problem. |
| `outgoing`, `onOutgoing` | The person's own messages. |
| `error` | A fixable error on a field or action. |
| `running` | Connected and working: the phone dot, a done check. |
| `scrim`, `code`, `halo` | Behind dialogs, behind commands, behind the big face. |

Dark is a full appearance, not an inversion: action orange lightens to
`#FF8C70` and text on it turns black, as on iOS. Under Increase Contrast,
`action` deepens in light and brightens in dark, and `error` brightens in
dark, as the iOS assets do.

### Type

The styles are named after iOS text styles so iOS maps each onto Dynamic
Type. Desktop uses fixed sizes in CSS pixels.

| Style | Desktop | Family | Use |
| --- | --- | --- | --- |
| `largeTitle` | 34 / 800 | display | The greeting; a full-window problem. |
| `title1` | 26 / 800 | display | Empty states; the Main Space tile. |
| `title2` | 20 / 750 | display | Sheets and dialogs. |
| `title3` | 17 / 750 | display | Sections; a Needs-you card's question. |
| `headline` | 15 / 700 | display | Space titles; large buttons. |
| `body` | 15 / 400 | text | Conversation prose. |
| `callout` | 14 / 400 | text | The default for UI text. |
| `subheadline` | 13 / 400 | text | Previews and descriptions. |
| `footnote` | 12 / 600 | text | Kickers, tags, labels. |
| `caption` | 11 / 500 | text | Times, keyboard hints. |
| `code` | 12.5 / 400 | mono | Commands and paths. |

### Typeface

Both apps set text in [Allo](https://allo.joshpuckett.me) (SIL OFL 1.1), a
variable face derived from Inter. It has weight, optical size and roundness
(`ROND`, 0–100) axes. Each app bundles the same unmodified `AlloVariable.woff2`
and never loads it from the network. `tokens.typeface` names the file and draws
it as two families from that one file:

| Family | `ROND` | Use |
| --- | --- | --- |
| `Allo Display` | 100 | `display` styles: the greeting, titles, headlines. Warmer and rounder. |
| `Allo Text` | 25 | `text` styles: reading text, controls, captions. Calmer. |

Optical size follows the point size automatically. Numbers that line up, such
as counts, times and keyboard hints, use tabular figures (`tnum`). Code stays in
the system monospace.

- **Desktop:** `tokens.css` declares both families with `@font-face`, each with
  its own `font-variation-settings`. The font loads from the app itself, under
  the renderer's `font-src 'self'`. If it ever failed, text would fall back to
  the system face.
- **iOS (W19):** bundle the same file, list it in `UIAppFonts`, and build each
  `display` or `text` style from Allo with the `ROND` variation from
  `tokens.json`. Keep Dynamic Type scaling by the style names above.

The licence is in `LICENSES/Allo.txt` and ships inside each app.

### Space, radius, elevation and motion

- **Spacing** is a 4-point grid: `space[1]` is 4, `space[4]` is 16,
  `space[10]` is 40.
- **Radius** grows with size: `small` 8 (menu items), `medium` 12 (fields),
  `large` 16 (answers, rows), `card` 22 (cards, tiles, bubbles), `sheet` 26
  (the composer, sheets), `pill` for buttons and tags.
- **Elevation** has three levels: 1 for resting raised controls, 2 for
  floating content, 3 for menus, sheets and dialogs. Dark mode uses edges
  instead of shadows.
- **Motion** uses `quick` 150 ms for hover and press, `standard` 220 ms for
  state changes, and `slow` 320 ms for things arriving. `arrive` overshoots
  slightly; `leave` doesn't. Under Reduce Motion nothing moves, fades stay
  short, and the bot's face holds still (W5).

## Components

| Component | Use |
| --- | --- |
| `Button` | `primary` for the one main action, `soft` for others, `ghost` for quiet ones, `answer` on a Needs-you card. `busy` holds the button and refuses a second press, keeping keyboard focus. |
| `IconButton` | Icon-only actions; always has a `label`. `action` is the round send, `stop` stops a turn. |
| `LinkButton` | A text action in a sentence. |
| `TextField`, `TextArea`, `SearchField` | Labelled fields with a hint and an error that says how to fix it. |
| `Count`, `Tag`, `Dot`, `Kbd`, `Switch`, `Segmented` | Small marks and controls. A `Switch` in a row that names it, such as a routine's, hides its label (`labelHidden`) and keeps it for VoiceOver. |
| `BotFace` | W5's avatar with the halo and Botto's Activity cues (question mark, error mark, no signal). |
| `BotSays` | The bot speaking: `large` fills a screen, `small` floats as one line, `inline` sits in a conversation. |
| `LookPicker` | The bot's look: its face, Surprise me with keep toggles and earlier rolls, and its shape, colour and texture. `step` in first run, `inline` on the bot page. It never saves; the host saves each change, or holds it until setup. Arrow keys move through choices, Space picks. |
| `NeedsYouCard` | An approval or question, answered on the card, on Home and in a Space. It closes once an answer goes through, keeps a typed answer when one fails, and never answers twice. One that can't be answered here, such as a request whose ID shows twice, keeps its question and withdraws its answers; one that can't be answered just now, such as while offline, keeps its answers in view, disabled, with a hint. A choice that allows future actions, such as "Always allow", asks first in a `Dialog` with Cancel focused, and sends only if the request and the access it answers through are unchanged when confirmed. Its kicker names `where` it was asked for a card outside that Space, or who it's `from`, such as a workflow routine, for a card in its own Space. |
| `ListRow`, `Tile` | A Space, file or note as a row, or a Space as a card (`hero` for the Main Space). |
| `Card`, `Section` | A card ground; a section with a heading and count. |
| `Sheet`, `Dialog` | A focused task, or a short question, on the platform's modal dialog. |
| `MenuButton` | Row actions and pickers. Arrow keys, Home, End, Escape. |
| `Toast` | A short confirmation. One with Undo stays until used or closed, so the keyboard reaches it. Never for errors that need a fix. |
| `ComposerFrame` | Where every message is written. The conversation fills its slots. |
| `EngineProblem`, `ConnectionBanner`, `UncertainSendNotice`, `TurnFailureNotice` | The shared problems, each with one fix. `EngineProblem` offers Open Settings when the engine couldn't start, since Settings holds its t3. `TurnFailureNotice` says why a turn failed and what to do next, in the conversation, with the provider's own words behind Show details. |
| `EmptyState`, `LoadingState`, `ErrorState` | A place with nothing yet, waiting that blocks, or a failure that blocks. |

## The shell

The window is a toolbar over one routed place.

- **Toolbar.** Home (with the count of Spaces that need you), the switcher
  slot, the open Space's face, title and status in the middle, and app-wide
  items at the end. On macOS the window buttons sit in the toolbar.
- **Places.** Home (`/`) and a Space (`/space/:spaceId`) are the two routes
  every build has. Screens register more in
  `Desktop/src/renderer/src/routes.tsx`, one line each, from their own folder
  under `screens/`. A screen reads the service, the snapshot and navigation
  from `useShell()`.
- **The open Space** is the service's selection, so its conversation stays
  live. Every visit selects it again, which marks it seen. A Space that's
  gone says so and offers Home; one that fails to open says why and offers
  Try again.
- **Switching Spaces** goes through one slot. The shell hands the switcher
  the live Spaces in order (Main, pinned, then the rest), the current one and
  its neighbours either side. Layer 1 ships a plain Spaces menu; the switcher
  the person picks in W6-D2 replaces it without touching the shell.
- **Keyboard.** Tab reaches Home, the switcher and every control. ⇧⌘H goes
  Home; ⌘[ and ⌘] go back and forward. Moving to a place puts focus at the
  start of its content.

Window-wide states take precedence in this order: the snapshot can't load,
it's loading, the engine failed (or is stopped with nothing to show), first
run, it's starting or connecting with nothing to show, and otherwise the
routed place. First run (`screens/first-run`) shows while the bot is one
nobody has named, drawn or talked to, and, in the window that set it up,
until a provider works or the person picks Not now; no routed screen mounts
behind it, the connection banner floats over it, and when it ends the window
lands on Home, whatever address it opened at. When the engine can't
start because something holds its port, the problem says what: an engine an
earlier Botto run left behind after a crash, which its one fix stops before
starting again, or another app, which Botto never stops and asks the person
to quit. While the bot is set up but nothing on this Mac can answer, Home and
each Space carry one line from the bot with Show me how, which opens W8's
provider guide; a Space nobody has talked in holds the guide in place of its
empty state. It goes the moment a check finds a provider that works. While the connection is down the place stays
readable under a floating banner, whose fix reconnects, or starts the engine
when it has stopped. A window-wide problem covers the place without
unmounting it, so what a screen holds, such as a draft, survives; a sheet or
dialog open in that screen closes, so the problem's own buttons work. App
shortcuts stay quiet while a sheet or dialog is open.

## Where desktop and iPhone differ, and why

| Part | Desktop | iPhone | iPad | Why |
| --- | --- | --- | --- | --- |
| Home | Face and greeting beside each other; Needs you and While you were away side by side; Spaces as a tile grid. | One column: face, greeting, Needs you, then Spaces as a list. | The desktop layout. | Width. |
| Leaving a Space | Home in the toolbar, ⇧⌘H, the switcher. | `‹ Home` in the navigation bar, and the edge swipe. | As iPhone, plus the keyboard. | Window chrome versus a navigation stack. |
| Space actions | A menu button shown on hover and focus. | Touch and hold. | Both. | Pointer versus touch. |
| Problems | The bot speaks in a bubble: full window, floating banner, or inline. | The same bubbles, with sheets for details. | As desktop. | Same pattern; sheets suit touch. |
| Sheets and dialogs | Centred modal sheets. | Bottom sheets with detents. | Form sheets. | Platform convention. |
| Type | Allo at fixed sizes from the type table. | Allo with Dynamic Type by the same style names. | Dynamic Type. | iOS text sizing. |
| Motion | Hover and press feedback, 150 ms. | Touch feedback and haptics. | Both. | Input. |
| Shortcuts | ⇧⌘H, ⌘[, ⌘], plus the switcher's. | None. | With a keyboard, the desktop set. | Keyboard. |
| Drag and drop | Files onto the composer. | The share sheet and the attach button. | Both. | Platform convention. |
| The bot's page | The face and name in a column beside every section, on one page: personality, memory, skills, routines, default model. | The same sections in the same order, one column. | The desktop layout. | Width. |
| Unsaved prose on the way out | Quit, closing the window and Settings' Restart wait for personality and memory to save; if they can't, Botto asks (keep open or don't restart, copy, try again, or go on without saving). Leaving the bot's page saves without waiting; a save that fails keeps its text and shows why when the page opens again. | Saves when the editor closes; iOS can’t refuse to close an app. | As iPhone. | Platform convention. |
| Settings | A page from the app menu's Settings… (⌘,) that opens even when the engine can't start: the engine and its t3, updates, phone notifications, the phone's tunnel, and About Botto. | A sheet: the connection, appearance, touch, notifications, and About Botto. | As iPhone. | The computer runs the bot and the phone reaches it, so each keeps its own side's settings. About Botto and Open-source licenses read the same. |

Everything else is the same: the words (GLOSSARY.md), the flow, the colours,
the components, the bot's face and its Activity cues.

## Named divergences from BottoMac

Botto Desktop does everything BottoMac does, as the
[parity checklist](../agents/verification/features/desktop.md) checks, except
where it differs on purpose. Each difference is named here with its reason
(program decision W16-D1).

| BottoMac | Botto Desktop | Checklist |
| --- | --- | --- |
| Put Botto to Sleep and Wake Botto, in the Engine menu. | Neither. The engine runs while Botto runs and stops on Quit. If it stops on its own, the window says so and offers Try again. Restart and the server log are in Settings. | `desktop.engine.a6` |
| A menu bar item with the engine items: Sleep or Wake, Restart Engine, Pair Phone…, View Server Log, Open Botto and Quit. | A menu bar item without the engine items: the bot's status, with Start or Try Again when the engine is down, then Open Botto, Pair a Phone… (Pair Another Phone… once one is paired) and Quit Botto. | `desktop.engine.a7` |

**Why.** Sleep and the engine items ask the person to look after the engine,
and the redesign sets out to end that. Its spec names the problem: "The user
has to think about an 'engine' that sleeps and wakes." Its first user story
asks for the opposite: "As a Mac user, I want Botto to be ready when I open it,
without managing an engine, so that I can just start talking." The menu bar
item stays because it's how the person gets back to Botto without the Dock:
closing the window leaves Botto running.

### The menu bar item

- **The face** is the bot's own, in one colour as a template image, so macOS
  tints it for a light or dark menu bar. Like every face under 44 px it draws
  flat. It's awake, eyes open, while the engine runs. Starting, stopped or
  failed, it rests: eyes closed and dimmed.
- **The status** names the bot. For a bot called Pip: "Pip is running", "Pip
  is starting…", "Pip isn’t running" or "Pip couldn’t start". The fix is the window's own: Start
  when stopped, Try Again when it failed. When something holds the engine's
  port, there's no fix in the menu, because Open Botto shows the window's
  explanation.
- **Pair a Phone…** opens pairing in the window, through the same allowlisted
  command the app menu uses for Settings…. **Quit Botto** quits as ⌘Q does, so waiting personality and memory
  text saves first.
