# Refinement: one design language for Mac AND iPhone/iPad (replaces part of MOBILE.md) — PROTOTYPE ONLY

User (2026-11-29, via the coordinator): "I don't necessarily fully agree with the mobile direction either,
so make changes where you see fit."

- **Mobile is not the baseline.** Each direction is one shared design language and flow for Botto on
  desktop AND iPhone/iPad. Start from whatever works best (mobile's current patterns included) and
  change what doesn't work on either platform. MOBILE.md stays as the description of today's mobile
  app, not as a rule to copy it.
- **Alignment still holds *within* a direction:** the same flow, vocabulary, components, avatar and
  tokens on Mac and phone, diverging only where a platform's conventions call for it (multi-column vs
  one column, pointer/hover/keyboard vs touch/swipe, window chrome vs navigation bar, menus vs sheets),
  with each divergence named.
- **The three directions should now differ in look again, not only layout** (the user's original
  complaint was "the overall flow and look"). Each look must work on both platforms.
- **Mobile follow-up is in scope** after the pick: list the concrete iPhone/iPad changes your direction
  implies — screens, components, flow.
- **Prototype mobile lightly:** the 2–3 phone screens that change most, at iPhone size, interactive
  enough to tap around that screen.

## Phone page contract

- File: `<letter>-<name>-phone.html` (+ optional modules in your existing folder). Same imports as the
  desktop page (`shared/OpenBotAvatarEngine.js` classic script, then `./shared/core.js`).
- It renders ONE phone screen chosen by `#screen=<id>` (also `?screen=`), filling a 393×852 viewport
  (the shell puts it inside a phone frame; don't draw the device bezel yourself, but do draw the iOS
  status bar 9:41 / signal / battery at top and leave a home-indicator area at the bottom; use safe
  spacing like a real app). On load, call `act.go(<step>)` to seed the right state for that screen.
- Theme: same `#theme=light|dark` + postMessage handling as desktop (core's `mount` does it).
- Screen ids are fixed in `shared/directions.js` (`phone.screens`). Make each screen tappable within
  itself (open a menu, answer a card, switch a tab), and share components/tokens with your desktop
  page (import them from your folder rather than copying where practical).
- Screenshot with:
  `node /Users/sree/.t3/worktrees/Botto/proto-desktop-direction-82c90c3530585e02/prototypes/desktop-directions/tools/phone-shots.js <phone file> <abs out dir: shots/<dir id>> <screen ids comma list> light,dark`
  (run from `/private/tmp/claude-501/-Users-sree--t3-worktrees-Botto-proto-desktop-direction-82c90c3530585e02/bb2c1248-86ef-4f23-b838-38a8b9c59e00/scratchpad/pw`).
