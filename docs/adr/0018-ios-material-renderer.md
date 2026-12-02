---
status: accepted
---

# Draw fluffy and glass on iPhone and iPad in an isolated web view

Two of Botto's five textures, fluffy and glass, are the engine's own WebGL2
materials ([ADR 0017](0017-botto-looks.md)). They need an HTML canvas, so they
can't run in the JavaScriptCore workers that feed the native painter. Desktop
mounts the engine directly.

On iPhone and iPad, Botto draws them with the unmodified engine in `WKWebView`,
which always has WebGL2 on iOS 18:

- **Flat, sticker and neon stay native.** The JavaScriptCore workers and the one
  native painter draw them. Sticker is the flat body at depth 0 with a white edge
  and a soft shadow; neon darkens the body, lights the eyes in the bot's colour
  and adds a glow. The constants come from the catalog file, so both platforms
  draw the same finish.
- **Fluffy and glass go through one shared, hidden material renderer.** It loads
  a local page with the engine's DOM bundle, no network (`default-src 'none'`),
  no navigation, and no message handlers. Swift asks it for a still of a look in
  a state and mood at a pixel size, and it answers with PNG bytes, one still at
  a time. The renderer sits invisibly in the key window, without touches or
  accessibility, because WebKit barely loads a page in a web view outside any
  window.
- **Stills are cached.** The key is a hash of the drawn definition, colour,
  texture, state, mood and pixel size, in memory and in `Caches/AvatarStills`.
  Until a still arrives, and whenever the renderer fails (a crashed web content
  process, a lost WebGL context, or two seconds without an answer, twice), the
  face is drawn flat. A live face shows its still or flat face until the engine
  has painted. A still that failed is tried again 30 seconds later at the
  earliest. The stored look never changes because of a drawing failure.
- **Large faces can be live.** A moving face of 64 points or more (setup, the
  bot's page, the look preview and a new Space's welcome) may mount a visible,
  transparent web view that plays the material, at most two at once. List rows,
  Space headers and picker tiles, and every face under Reduce Motion or Low
  Power Mode, are stills.

The alternatives were a Metal port of both materials, about 2,600 lines that
would drift from every engine release; pre-rendered sprites, which can't cover
custom colours; and drawing everything flat, which would make an iPhone and a
Mac disagree about the same bot. The web view keeps one engine on every client
and follows the npm pin, at the cost of a bridge, a cache and a web view's
lifecycle.

The web view runs only Botto's bundled code and local definitions, as
[ADR 0004](0004-isolated-rich-content.md) asks of web content. Drawing cost on a
real iPhone is a verification requirement, recorded in the
[verification record](../verification.md).

The Expo decision for iPhone and iPad is recorded in [ADR 0019](0019-expo-iphone-and-ipad.md).
