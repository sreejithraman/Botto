---
status: accepted
---

# Botto's own looks: a catalog, saved random rolls and look v2

Supersedes [ADR 0001](0001-local-avatar-palette.md). Amends
[ADR 0011](0011-custom-avatar-recipes.md).

Botto's faces used to follow Hermes: ten Hermes shape families, Hermes's
palette, and automatic rules adapted from Hermex that picked a purple squircle
for the default profile, hashed the profile name into a shape and hue, and drew
Blobatar recipes. Botto no longer runs on Hermes, and those rules made most bots
look alike. Botto now has its own faces and its own way of choosing them.

## A catalog of Botto's own

Botto ships one catalog file, `BottoAvatarCatalog.json`, that every client
reads byte for byte: 26 shapes (12 Botto originals and 14 upstream picks, all
valid Open Bot Avatar definitions), 14 colours, and five textures (flat, fluffy,
glass, sticker and neon). Each shape lists the colours that suit it. `bot` is the
signature shape, drawn for anything unknown.

A shape is never re-identified. One that retires stays in the file, hidden from
the picker and from rolls, so saved looks keep resolving. Its geometry may be
fixed, and readers draw the local catalog's geometry for a known id, so a fix
reaches every bot.

## A look is chosen or rolled, then saved

Nothing about a face is derived from the bot's name or recomputed from its id.
A new bot gets a random roll from the catalog: a shape, one of its suited
colours, and a texture weighted 3:3:2:1:1 from flat to neon. Setup proposes the
roll and saves it when the person finishes setup. Surprise me rolls again and
saves at once; it never repeats the shape and can keep the shape, colour or
texture. Choosing a shape, colour or texture saves the whole look as the
person's choice.

The alternatives were dealing three looks at setup, which adds a step and leaves
older bots gray until someone acts, and seeding the look from the bot's id,
which freezes the catalog's order and is closest to the hashing this replaces.

## Look v2 in `bot.json`

The look is stored as `look` in `bot.json`: `v: 2`, the `shape` id (or
`custom`), the drawn `definition`, `color` as `#rrggbb`, `texture`, `mood` and
`origin` (`random`, `chosen` or `migrated`). Readers never throw: an unknown
texture draws flat without rewriting what's stored, and unknown fields survive
every write. Writers always include the definition, so a client that doesn't
know a shape still draws it.

A bot with no look draws the migration of a deliberate v1 face, or a fresh roll,
and the first client that can write saves it once, after reading `bot.json`
again so the first saved look wins. An untouched bot still in setup is never
written on read. v1 shapes map to their nearest new shape, v1 colours to the
nearest swatch, and v1 custom recipes to `shape: "custom"` with their
definition. Automatic, Blobatar and unreadable v1 values are treated as no
deliberate look and rolled.

## What stays from ADR 0011

`botto-path:1:` recipes stop being the stored face. While older clients are
supported, every look write also writes `avatar.shape` as the recipe of the
drawn definition, with the colour, so those clients draw the right shape flat.
Dropping that mirror later costs nothing. The pinned engine, its JavaScriptCore
workers and the one native painter stay as ADR 0011 describes, now on
`open-bot-avatar` 0.5.2. The painter draws 0.5.2's ribbons, the marks a state
draws in place of the body, and filled eyes. Activities map onto the engine's
own states, so the engine, not the host, draws the thinking dots, the question
mark and the error mark.

How each client draws the textures is [ADR 0018](0018-ios-material-renderer.md).
The format, migration table and catalog rules are in [avatars](../avatars.md).
