# New requirement: align desktop with the iPhone/iPad app where it makes sense (PROTOTYPE ONLY)

User requirement (2026-11-29): "We should align desktop and mobile UI where it makes sense."

Every direction must **share the mobile app's flow, vocabulary, components, avatar, and colour/type
tokens wherever that works on desktop**, and **diverge only for desktop conventions**: multi-column
layout (a wide window can keep a panel open that a phone hides), menus, keyboard shortcuts, hover,
drag and drop, window chrome, the menu bar. Anything else that differs from mobile must either be
brought back in line, or be listed as an *optional mobile follow-up* ("mobile would need to change
too for these to match") — we are not redesigning mobile here, so don't prototype mobile.

Revise in place; keep your direction's own navigation model and point of view.

## What the iPhone/iPad app does today (source: `App/Views/T3/*`, `App/Views/*`, `App/Design/*`)

**Flow**
- `T3Workspace`: "one conversation surface, a spaces drawer over it, and Botto's page. There is no tab
  bar and no list to land on; launch opens the main space, or one that needs attention" (else one
  that's busy).
- **Chat header** (`ChatView.t3Header`): centred button = bot face (32pt) + Space title in SF Rounded
  bold + an activity cue line in the action colour ("Thinking…", "Needs you"); tapping it opens the
  bot's page. Leading: "Spaces" (☰ opens the drawer). Trailing: "New space" (square.and.pencil).
- **Spaces drawer** (`T3ChatsDrawer`): search field "Search spaces and files" → "New space" action in
  action colour → list: Main Space row (bot face, bold rounded title), pinned, others by activity,
  quiet "Archived" disclosure. Row anatomy: title (semibold when unread), one-line preview in
  secondary; "needs you" preview becomes "Waiting on you: …" in the action colour with a
  questionmark.bubble.fill symbol; trailing unread dot (action colour) or compact time ("now", "5m",
  "Yesterday"). Swipe/context: Pin, Rename, Mark as read, Archive. **Footer**: bot face (38) + bot
  name (rounded bold) + "Personality, memory, routines" → opens the bot's page; a Settings gear.
- **New space** (`T3FreshPage`): greeting, at most two quiet "While you were away" notes, an optional
  "Name this space" field ("a name is an option, not a step"), the composer. Without a name the Space
  is titled from its first message.
- **First run** (`T3FirstBotPage`): "Meet your new bot" / "Give it a name and a face. You can change
  both whenever you like." / name field / "Its main space gets this name too." / shapes / colours /
  primary "Say hello to <name>". Provider guide: "<name> needs a brain" with Claude/Codex cards.
- **Bot page** (`BottoPage`, a sheet): hero (big face, name editable in place, "Change look"), then
  rows in this order: **Personality**, **What <name> remembers** (a list of remembered things, each
  can be forgotten; or edit as text), **Routines**, **Skills**, then **Made by <name>** (file shelf of
  page miniatures, "See all"), then one quiet **Advanced** row ("Model, files on the host,
  connection"). Edits save on their own ("Saving…" / "Saved"; failure: "Try again" / "Reload from
  host").
- **Pairing on the phone** (`T3PairingView`) says: "Find Botto on your Mac — Open Botto there and
  choose Pair Phone from the Engine menu. Then scan the code it shows." "Your phone talks straight to
  your Mac over Wi-Fi, Tailscale, or your own tunnel. No account needed."

**Components**
- **Composer** (`ChatComposer`): "one calm box: the message on top, then attach (+), this Space's
  model ("Model ⌄" quiet chip, `T3ModelMenu`), and Send or Stop" — Send is a round filled action-colour
  button with an up arrow. Placeholder "Message <name>".
- **Request card** (`RequestCard`): a card on the selection/peach surface with an action-colour
  border; a "Needs you" label with the questionmark.bubble symbol; bold title; body; choices as
  full-width stacked buttons (first = go-ahead). Free-text answers have a field + submit.
- **Replies**: bot replies are plain prose with no bubble and no repeated face; the user's messages are
  bubbles in the `outgoing` colour (near-black ink in light, light ink in dark) with `onOutgoing`
  text. Working state: a quiet "Working…" line.
- **Files** (`ArtifactCard`, `T3Outputs`): files are drawn as **tiny pages** — real first lines or
  the picture itself, never just an extension badge; several attachments on a message form a fanned
  deck. Preview opens full-screen with "Done" and Share.
- **Empty/offline states** (`T3Components`): a friendly face and short copy. `InlineNotice`: an
  exclamationmark.circle in the attention colour, one sentence, optional dismiss, on `surface` with
  16pt corners.

**Tokens** (identical on Mac today, `MacTheme` = `BottoTheme` asset colours)
- paper `#FBF9F4` / dark `#131211`; surface `#F1EEE9` / dark `#22211F`; surfaceDeep `#E9E6DE` / dark
  `#2D2B28`; action `#A84000` / dark `#FF8C70`; pressed `#8F3300` / dark `#FFA68A`; onAction `#FFF` /
  dark `#000`; selection (peach) `#F6E3D9` / dark `#45291F`; error `#A61F1F` / dark `#FF6961`;
  outgoing `#1F1F1C` / dark `#E0DBD1`, onOutgoing `#FFF` / dark `#000`; running `#33854D` / dark
  `#73CC85`; hairline = ink at 8%.
- Type: **SF Rounded bold/heavy** (`ui-rounded`) for titles, names and greetings; SF (system-ui) for
  body; monospace only for commands. Shapes: capsule buttons, 14–18pt card corners.

## What every direction must now do

1. Use the shared tokens above as your base palette and type roles (you may add desktop-only tokens,
   e.g. a sidebar surface or hover tint, derived from them). Accent = action colour, not something
   new. Keep your direction's density, spacing and composition — that's still yours.
2. Use the shared component anatomy: Space row, chat header (face + Space title + cue → bot page),
   composer (+ · message · Model ⌄ · round Send/Stop), request card ("Needs you" label, title, body,
   choices), file cards as page miniatures, plain-prose replies + ink user bubbles, InlineNotice-style
   notices, bot page sections in mobile's order and names (Personality · What <name> remembers ·
   Routines · Skills · Made by <name> · Advanced). Desktop may lay them out wider (e.g. two columns),
   use hover, context menus and shortcuts.
3. Use mobile's copy where it exists (listed above): "Meet your new bot", "Say hello to <name>",
   "<name> needs a brain", "New space", "Search spaces and files", "Waiting on you: …",
   "While you were away", "Personality, memory, routines", "Change look", "Made by <name>".
4. Add to your direction's rationale (`shared/directions.js` will be filled by the coordinator of this
   work; put yours in your report) two lists: **Shared with mobile** and **Desktop-only, because …**
   (each item names the desktop convention). Then a separate **Optional mobile follow-ups** list for
   anything in your direction that mobile would need to adopt for the two to match (for example a
   Home landing screen, in-conversation onboarding, or moving pairing out of the "Engine menu" copy).
5. A one-line **alignment trade-off** for the decision (e.g. "Closest to mobile: the drawer becomes
   a permanent sidebar; nothing on mobile has to change.").
