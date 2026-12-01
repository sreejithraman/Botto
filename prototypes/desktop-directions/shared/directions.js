// PROTOTYPE ONLY. The directions under comparison (decision W6-D1).
// Each direction is one design language for Botto on Mac AND iPhone/iPad.
export const DIRECTIONS = [
  {
    id: 'home', letter: 'A', name: 'Home', file: 'a-home.html',
    tagline: 'Your bot is the home screen',
    look: 'Botto’s brand, evolved: warm paper, action orange, peach, SF Rounded, roomy, a big live face.',
    rationale: 'Botto is a companion you arrive at, not a chat list you manage. Mac and iPhone both open on the bot’s live face, which greets you, says what needs a decision, and lets you answer right on the card or start a new Space by typing. Every Space opens as a focused room with the same header, composer and request cards. The engine stops being a user concept and only shows up, through the face, when it fails. The bot’s page is a full page one click from any face. Pairing moves from the Engine menu to a Phone button. Files get one search and a per-Space drawer. Every error is the face explaining in a speech bubble with one fix. Starting a Space is no longer a separate page.',
    mobile: 'The phone opens on the same Home instead of the Main Space; the Spaces drawer goes away, “‹ Home” replaces “Spaces ☰”, and the bot’s page becomes a full screen.',
    phone: { file: 'a-home-phone.html', screens: [
      { id: 'home', label: 'Home' }, { id: 'space', label: 'A Space' }, { id: 'bot', label: 'Pip’s page' },
    ] },
  },
  {
    id: 'desk', letter: 'B', name: 'Desk', file: 'b-desk.html',
    tagline: 'Every place is in the sidebar',
    look: 'System native: Apple greys, SF Pro, standard controls, one orange tint; the bot face is the one playful thing.',
    rationale: 'A Mac app should work like Mail or Notes, and an iPhone app like Settings or Messages. Every place you can go is a row in one list: Main Space, pinned and other Spaces, then Files, Phone and the bot itself. Nothing hides in menus, inspectors or separate windows. The engine is only a status line that turns red when it fails, with its controls under Advanced on the bot’s page. Pairing is the Phone page, files from every Space are collected in Files and the Details column, a new Space is a new row, and every error is one notice with one fix. The calm native shell leaves the colourful, fluffy bot face as the only playful thing.',
    mobile: 'The phone opens on a native Spaces list (a large-title stack like Mail) instead of a conversation; a Space looks like a Messages thread, and the bot’s page becomes an iOS settings-style list.',
    phone: { file: 'b-desk-phone.html', screens: [
      { id: 'spaces', label: 'Spaces' }, { id: 'space', label: 'A Space' }, { id: 'bot', label: 'Pip’s page' },
    ] },
  },
  {
    id: 'stream', letter: 'C', name: 'Stream', file: 'c-stream.html',
    tagline: 'One conversation, everything a keystroke away',
    look: 'Bold and editorial: dark-first, New York serif titles, the UI accent taken from the bot’s own colour.',
    rationale: 'Talking is the product. Each Space is one wide conversation on a quiet canvas, set like an essay, and the whole interface takes its colour from the bot you chose. The bot’s living face sits right where you type, showing when it’s thinking, working or waiting on you. Navigation shrinks to a strip of Space chips and one search surface: ⌘K on the Mac, a pull-down sheet on the phone. Even setup happens as the bot’s first conversation. The engine disappears as a concept; the bot speaks up with one fix only if it can’t start. Its page is a click on its face, pairing is a toolbar icon or a command, files collect on one Shelf, a new Space is just an empty conversation, and approvals follow you in a dock only while they’re out of sight.',
    mobile: 'The drawer and the separate first-run and new-space pages go away: the phone becomes one conversation with a Space chip strip, a pull-down search sheet, the bot’s live face by the composer, and an accent taken from the bot.',
    phone: { file: 'c-stream-phone.html', screens: [
      { id: 'setup', label: 'First run' }, { id: 'space', label: 'A Space' }, { id: 'switch', label: 'Switch Spaces' },
    ] },
  },
];

// Decision W6-D2: how you switch between Spaces, both on the A · Home look the user picked in W6-D1.
const SWITCH_STEPS = (swipe, grid) => [
  { id: 'sw-home', label: 'Home' }, { id: 'sw-space', label: 'Open a Space' },
  { id: 'sw-swipe', label: swipe }, { id: 'sw-grid', label: grid },
  { id: 'sw-filter', label: 'Type to filter' }, { id: 'sw-create', label: 'Type a new name to start a Space' },
  { id: 'sw-needs', label: 'A Space that needs you' },
];
export const SWITCHERS = [
  {
    id: 'safari', letter: 'A·1', name: 'Safari-style', file: 'a-home-safari.html', size: [1440, 900],
    steps: SWITCH_STEPS('Swipe to the next Space', 'Open the grid'),
    tagline: 'Swipe between Spaces like Safari tabs; Home is the grid',
    look: 'A · Home, unchanged. The composer bar carries the Space’s name; Home is a grid of live Space cards.',
    rationale: 'Spaces behave like Safari tabs. Home is the grid: the greeting and face, the Spaces that need you, then every Space as a live card showing its bot’s state, last line and a needs-you ring. In a Space, the bottom bar holds the composer and the Space’s name. Swipe the bar to move to the neighbouring Space; the order is fixed (Main, pinned, then the order you made them), and needing you adds a ring without moving anything. Pinch in, or the Spaces button, brings back the grid, where the field at the top filters as you type and Return starts a Space with that name. On the Mac the same model uses a two-finger swipe, pinch or ⌘⇧\\ for the grid, ⌘1–9 to jump, ⌃Tab to cycle, and ⌘K for the field.',
    mobile: 'This is the phone’s main navigation: the bottom bar, swipe and the grid replace “‹ Home” and the Spaces drawer.',
    phone: { file: 'a-home-safari-phone.html', size: [390, 844], screens: SWITCH_STEPS('Swipe to the next Space', 'Open the grid') },
  },
  {
    id: 'rail', letter: 'A·2', name: 'Live rail', file: 'a-home-rail.html', size: [1440, 900],
    steps: SWITCH_STEPS('Jump to the next Space', 'See every Space'),
    tagline: 'Every Space’s face stays in view; one tap to jump',
    look: 'A · Home, unchanged, plus a slim rail of live bot faces: one per Space, a ring when it needs you.',
    rationale: 'Spaces are always on screen. A slim rail, down the left on the Mac and across the top on the phone, shows one live bot face per Space: thinking, working or waiting, with a ring when it needs you. You see at a glance which Space wants you and click or tap straight to it, with no gestures to learn. The order is the same fixed one (Main, pinned, then the order you made them). When the rail runs out of room, the last chip opens Home, which is the same grid of live cards with a field that filters as you type and starts a Space on Return. On the Mac, ⌘1–9 and ⌃Tab follow the rail and ⌘K opens the field.',
    mobile: 'The phone gains a face rail under the status bar, which replaces “‹ Home” and the Spaces drawer; Home stays the grid.',
    phone: { file: 'a-home-rail-phone.html', size: [390, 844], screens: SWITCH_STEPS('Jump to the next Space', 'See every Space') },
  },
];

// Decision W6-D3: the W6-D2 answer ("Safari-style, but calmer"): a sidebar on the Mac, Safari-style tabs on iPhone.
export const COHESIVE = {
  id: 'one', letter: 'A·3', name: 'Sidebar + pinned bar', file: 'a-home-sidebar.html', size: [1440, 900],
  steps: [
    { id: 'sw-home', label: 'Home' }, { id: 'sw-space', label: 'Open a Space' },
    { id: 'sw-swipe', label: 'Next Space' }, { id: 'sw-filter', label: 'Type to filter' },
    { id: 'sw-create', label: 'Type a new name to start a Space' }, { id: 'sw-needs', label: 'A Space that needs you' },
    { id: 'sw-pin', label: 'Pin a Space' },
  ],
  tagline: 'Every Space in one sidebar on the Mac; slide between pinned Spaces on iPhone',
  look: 'A · Home’s warm look in Allo (rounder for titles, calmer for text), with the chrome stripped back: the Space’s live face floats centred at the top with its name, and one slim message pill sits at the bottom.',
  rationale: 'Everything is a Space, and each platform has one place to find it. On the Mac, the sidebar lists Home, then Pinned (Main first, then the Spaces you pinned, in your order, draggable), then the other Spaces and “Create a space”, each with a small live face and a ring when it needs you. Settings, the only search, and compose sit at its foot; ⌘K reaches the search, and typing a new name starts a Space. The main pane opens on Home. On iPhone, a floating bar holds the faces of Main and your pinned Spaces. Slide the message pill sideways to move between them as in Safari: the next Space peeks in, follows your finger, springs into place, and stretches at either end. Swipe from the edge, or tap the menu, for the side panel with every Space and the same search. Switching plays the same short slide on both.',
  mobile: 'The phone opens on the Main Space with a floating bar of pinned Spaces; slide the message pill to switch, and swipe from the edge for the side panel of every Space. This replaces “‹ Home”, the drawer and the old two-row bar, and drops the zoom-to-grid.',
  phone: { file: 'a-home-tabs-phone.html', size: [390, 844], screens: [
    { id: 'sw-home', label: 'Home: the Main Space' }, { id: 'sw-space', label: 'A Space' },
    { id: 'sw-swipe', label: 'Sliding to the next Space' }, { id: 'sw-panel', label: 'The side panel' },
    { id: 'sw-filter', label: 'Type to filter' }, { id: 'sw-create', label: 'Type a new name to start a Space' },
    { id: 'sw-needs', label: 'A Space that needs you' },
  ] },
};

// Decision W6-D4: "do what is right for the device" (the W6-D3 answer). Same pinned set everywhere: bottom tabs on
// iPhone, a side rail on iPad, a floating rail plus an openable sidebar on the Mac; per-Space icons. Builder refines text.
export const ROUND4 = [
  {
    id: 'four', letter: 'A·5', name: 'Tabs by device', file: 'a-home-dock.html', size: [1440, 900],
    steps: [
      { id: 'r-space', label: 'Rail alone, centred' }, { id: 'r-morph', label: 'Rail morphing into the sidebar' },
      { id: 'r-sidebar', label: 'Sidebar open' }, { id: 'r-home', label: 'Home' },
      { id: 'r-drag', label: 'Drag a Space into Pinned' }, { id: 'r-menu', label: 'Pin from the menu' },
      { id: 'r-search', label: 'Find or start a Space' }, { id: 'r-needs', label: 'A Space that needs you' },
    ],
    tagline: 'A rail that becomes the sidebar on the Mac; Apple’s own tab shells on iPad and iPhone',
    look: 'A·3’s look and Allo on the Mac. iPad and iPhone mimic the system tab bars and sidebar, on Liquid Glass.',
    rationale: 'The Mac keeps one floating rail of Main and your pins, centred on the window’s left edge. Opening it does not add a second panel: the rail widens in place, each pin glides into its row, and the rest of the sidebar rises in around them. ⌘K opens it with search focused and folds it away again after you pick. Pinning still works by dragging into Pinned, onto the rail, or with Pin in the menu.',
    mobile: 'A native tab bar: the Liquid Glass capsule with Main first as a still image of the face, then up to four pinned Spaces as template glyphs with system badges. Tapping a tab switches straight away, with no sliding between Spaces. A sixth pin brings iOS’s own More list. The message pill floats just above the bar, and the edge panel still lists every Space.',
    phone: { file: 'a-home-tabbar-phone.html', size: [390, 844], screens: [
      { id: 't-main', label: 'Main Space' }, { id: 't-space', label: 'A pinned Space' },
      { id: 't-more', label: 'More (a sixth pin)' }, { id: 't-panel', label: 'Every Space (edge panel)' },
      { id: 't-needs', label: 'A Space that needs you' },
    ] },
  },
  {
    id: 'ipad', letter: 'A·5', name: 'iPad', file: 'a-home-ipad.html', size: [1180, 820],
    steps: [
      { id: 'i-space', label: 'Rail alone' }, { id: 'i-morph', label: 'Rail morphing into the sidebar' },
      { id: 'i-panel', label: 'Sidebar open' }, { id: 'i-drag', label: 'Drag a Space into Pinned' },
      { id: 'i-needs', label: 'A Space that needs you' }, { id: 'i-narrow', label: 'Split View 1/3 (compact)' },
    ],
    tagline: 'The Mac’s floating rail, sized for touch',
    look: 'The same centred rail and morph as the Mac, at 11-inch landscape, under an iPad status bar.',
    rationale: 'The iPad shares the Mac’s surface, so the two look and move the same: a floating rail centred on the left edge that widens into the sidebar, each pin gliding into its row. Every rail item, row and button is at least 44 points, so the rail is a little larger than on the Mac. The rail button, a swipe in from the left edge, or ⌘K and ⌃⌘S with a keyboard open it. You pin a Space by dragging it into Pinned or onto the rail, or with Pin in its menu, which a long-press opens. In landscape the sidebar pushes the content aside.',
    mobile: 'In Split View or Slide Over the window is compact, so it gets the iPhone layout: the bottom tab bar, the message pill and the edge panel.',
  },
  {
    id: 'ipad-portrait', letter: 'A·5', name: 'iPad portrait', file: 'a-home-ipad.html', size: [820, 1180],
    steps: [
      { id: 'i-space', label: 'Rail alone' }, { id: 'i-morph', label: 'Rail morphing into the sidebar' },
      { id: 'i-panel', label: 'Sidebar over the content' },
    ],
    tagline: 'The same rail in portrait, where the sidebar overlays the content',
    look: 'The centred rail and its morph at 11-inch portrait, with a scrim behind the open sidebar.',
    rationale: 'In portrait the window is too narrow to push the content aside, so the sidebar opens over it and a scrim dims what is underneath. Tapping the scrim, picking a Space or pressing Escape closes it again. The rail keeps its own column, so it never covers the conversation. Nothing else changes from landscape.',
    mobile: 'The same as landscape: a compact width gets the bottom tab bar.',
  },
  {
    id: 'icons', letter: 'W6-D5', name: 'Space icons', file: 'a-home-icons.html', size: [1440, 900],
    steps: [
      { id: 'ic-glyph', label: '(a) Glyph tile, picked by the bot' }, { id: 'ic-face', label: '(b) A face variation per Space' },
      { id: 'ic-emoji', label: '(c) Emoji you pick' }, { id: 'ic-compare', label: 'All three at real sizes' },
    ],
    tagline: 'How each Space gets an icon that still reads as the same bot',
    look: 'A comparison board at real sizes: a 36 px rail, a 28 px tab bar, a 24 px sidebar, 18 px small, and the header badge.',
    rationale: 'Main is the agent’s own Space and always shows its face; the question is how every other Space should look. A glyph in a coloured tile, picked by the bot from the name and first message, stays readable down to 18 px and says what the Space is about. A recoloured face separates by hue alone, and that hue means nothing until you learn it. Emoji are distinct but ask you to pick every time, and they are louder than the tiles. In every Space header the face stays the hero, with the Space’s icon as a small badge at its corner.',
    mobile: 'Each option on a real iPhone tab bar, with the note that explains it under the header.',
    phone: { file: 'a-home-icons-phone.html', size: [390, 844], screens: [
      { id: 'ic-glyph', label: '(a) Glyph tile' }, { id: 'ic-face', label: '(b) Face variation' }, { id: 'ic-emoji', label: '(c) Emoji' },
    ] },
  },
  {
    id: 'drawn', letter: 'W6-D5', name: 'Pip-drawn icons', file: 'a-home-drawn.html', size: [1440, 900],
    steps: [
      { id: 'd-rail', label: '(d) Mac rail, drawn icons' }, { id: 'd-sidebar', label: '(d) Mac sidebar' },
      { id: 'd-dark', label: '(d) Mac rail, dark' }, { id: 'd-drawing', label: 'A new Space while Pip draws' },
      { id: 'd-picker', label: 'Redraw, describe it, or pick a glyph' }, { id: 'd-board', label: 'Real-size board, with (a) beside it' },
    ],
    tagline: '(d) Pip draws each Space’s icon when the Space is made',
    look: 'A·5’s rail, sidebar and tab bar with one rounded outline per Space, drawn by Pip in a house style on (a)’s tile colours.',
    rationale: 'When you make a Space, Pip draws its icon from the name and first message: one 24-unit outline in a house style with an even 2-unit stroke, rounded ends and at most two details. It sits on the same eight tile colours as (a), at 0.6× the tile. Until the drawing arrives, and if it fails, the tile shows the Space’s first letter, with a soft sheen while Pip works. The selected rail item and tab fill the drawing’s body. You can redraw it, describe what you want, change the colour, or pick a glyph instead. Main always keeps Pip’s face.',
    mobile: 'On iPhone the drawing is a template image in the native tab bar, tinted by the tab colour and filled when selected; while Pip draws, the tab shows the first letter in a circle.',
    phone: { file: 'a-home-drawn-phone.html', size: [390, 844], screens: [
      { id: 'd-tabs', label: 'Tab bar' }, { id: 'd-tabs-dark', label: 'Tab bar, dark' },
      { id: 'd-selected', label: 'Selected: filled body' }, { id: 'd-drawing', label: 'A new Space while Pip draws' },
    ] },
  },
  {
    id: 'drawn-ipad', letter: 'W6-D5', name: 'Pip-drawn icons · iPad', file: 'a-home-drawn-ipad.html', size: [1180, 820],
    steps: [
      { id: 'd-rail', label: '(d) iPad rail' }, { id: 'd-sidebar', label: '(d) iPad sidebar' }, { id: 'd-drawing', label: 'A new Space while Pip draws' },
    ],
    tagline: '(d) Pip’s drawings on the iPad’s touch-size rail',
    look: 'The iPad rail’s 40 pt tiles and the 48 pt sidebar rows, with Pip-drawn icons.',
    rationale: 'The same drawings as on the Mac, a little larger: 40 pt tiles on the rail, with the selected one filled.',
    mobile: 'In Split View the iPad falls back to the iPhone tab bar with the same template drawings.',
  },
];
