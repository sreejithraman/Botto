# Botto avatars

A bot's face is drawn from its **look**: a shape, a color, a texture and a
resting mood, saved as `look` in the T3 workspace's `bot.json`. Every client
reads the same catalog and draws the same face. The decision is
[ADR 0017](adr/0017-botto-looks.md); how textures are drawn on iPhone and iPad is
[ADR 0018](adr/0018-ios-material-renderer.md).

## The catalog

`Sources/BottoCore/Resources/BottoAvatarCatalog.json` holds the 26 shapes, each
with the colors that suit it, the 14 colors, the five textures and the random
weights. Swift, Desktop and Expo use this file directly. The signature shape
`bot` stands in for unknown shapes.

- Never re-identify a shape. To retire one, keep it in the file hidden from the
  picker and the roll.
- Geometry fixes to a known shape are allowed: readers draw the local catalog's
  geometry for a known id.
- `BottoAvatarFrames.json` holds each shape's bundled resting frame, so a face
  shows before the engine prepares it. Rebuild it with
  `python3 scripts/avatar-engine/build.py` after editing the catalog.

## Choose a look

During setup, Botto proposes a random look; finishing setup saves it, or the
person's own choice. On iPhone and iPad, **Change look** on the bot's page opens
the same picker.

- **Surprise me** rolls a new look and saves it at once. It never repeats the
  shape and can keep the shape, color or texture. This session's earlier rolls
  stay as chips; tapping one saves it again.
- Choosing a shape, color or texture saves the whole look as the person's own.
  The colors that suit the current shape are ringed.
- A roll picks a shape, one of its suited colors, and a texture weighted
  3:3:2:1:1 from flat to neon.

## The saved format

`look` holds `v: 2`, `shape` (a catalog id or `custom`), the drawn
`definition`, `color` as `#rrggbb`, `texture`, `mood` and `origin` (`random`,
`chosen` or `migrated`).

- Readers never throw. An unknown texture, or one a client can't draw, draws
  flat without rewriting the stored value. Unknown fields survive every write.
- A bot with no look draws the migration of a deliberate v1 face, or a fresh
  roll, and the first client that can write saves it once. An untouched bot in
  setup is never written on read.
- Every look write also writes `avatar` as a `botto-path:1:` recipe of the drawn
  definition with its color, so clients older than v2 draw the same shape flat.

The migration table and the shared cases are in
`Tests/BottoCoreTests/Fixtures/look-v2-fixtures.json`; `BotLookTests` run them.

## Textures

| Texture | iPhone and iPad | Desktop |
| --- | --- | --- |
| Flat | The native painter | The engine |
| Sticker | Native, at depth 0, with a white edge and a soft shadow | CSS drop shadows |
| Neon | Native: a darkened body, eyes lit in the color, a glow | CSS drop shadows |
| Fluffy, Glass | The engine's material in an isolated web view: cached stills, or live on large faces | The engine |

The treatments' constants are in the catalog's `textures[].host`. A material
still that hasn't arrived, or failed, draws flat.

### Small light faces

A face nearly as light as the paper vanishes at list sizes, so faces smaller
than 64 points or CSS pixels whose painted body is under 1.6:1 against light
paper get a rim one device pixel wide, in their own colour darkened (W37-D1).
Today that means White and Lemon. The rule ignores the appearance, so on dark
paper the rim shows only faintly. The rim sits inside Sticker's white edge;
Neon's dark body never needs one. The rule is the catalog's `smallEdge`, read
by `BotLook.smallEdge` and `look.ts`'s `smallEdge`. The iPhone strokes it under
the native fill or shadows a material still, and Desktop draws it with CSS drop
shadows.

## Refresh and motion

Activities select the engine's own states: idle, thinking (three dots in place
of the body), working (ribbons now and then), replying, asking (a "?" in place
of the body), done (a celebration, then rest), blocked (a "!") and sleeping.
The host adds only the wrench, the error mark, the z marks and the no-signal
symbol beside the face. Work cues follow the current Space. Reduce Motion keeps
a still presentation with the appropriate cue.

T3 hosts serve no avatar images, so every bot shows its drawn face. iOS demo
supports sample avatar and activity scenarios without a real host.

## Developer playground

Debug and Internal builds expose an avatar playground. Use it to inspect
shapes, colors, activity cues and reduced motion. See
[developer tools](developer-tools.md), [the avatar playground](bot-motion-prototype.md)
and [the avatar engine build](../scripts/avatar-engine/README.md) for the pinned
renderer and regeneration checks.
