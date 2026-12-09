# Botto

Botto is a Mac, iPhone, and iPad companion backed by T3 Code.

## Language

**Bot**
The companion associated with one T3 project and its workspace.

**Workspace**
The bot's project and its Spaces, instructions, memory, skills, and outputs.

**Space**
A lasting place for an ongoing part of the user's life with Botto. A Space
has a plain name and its own conversation, draft, and work. Use **Space** for
the place people open in the interface.

**Main Space**
The one Space that anchors the bot and coordinates its other Spaces. It
initially takes the bot's name and can be renamed independently.

**Pairing**
Permission for a device to connect directly to a specific T3 environment
through one or more reviewed routes.

**Route**
One reviewed address at which a device reaches its paired Mac, such as its
local network, Tailscale, or HTTPS tunnel address.

**Artifact**
A file or visual associated with a Space, with its originating work attached.

**Output**
An artifact the bot delivered or that a generation result identifies as its work.
An existing file can be delivered as an output.

**Reference**
An artifact provided to a Space or mentioned without a delivery or generation signal.

**Display name**
The visible name of the bot.

**Shared avatar**
The bot's saved look across its paired clients.

**Notification pairing**
Authorization for one device to receive alerts for a saved workspace.

**Notification target**
A provider registration used to deliver alerts for a notification pairing.

**Space icon**:
The small picture that marks a Space: the bot's drawing, a chosen glyph or its
first letter. A choice someone makes wins over the bot's first drawing. Main shows
the bot's face instead.

**Provider home**:
The folder where a model provider such as Claude or Codex keeps a bot's
sign-in, settings and sessions. Botto keeps its own homes, apart from the
person's own Claude and Codex.

**One-off model call**:
A single request that asks the bot's model for one structured answer and adds
no Space. The bot uses it to draw Space icons.

**Drawn face**:
An avatar drawn from a look rather than a saved image.
_Avoid_: Uploaded picture

**Look**:
Everything a bot's drawn face is made of: its shape, color, texture and resting
mood. A look is chosen or rolled, then saved, so every client shows the same
face; nothing about it is derived from the bot's name.
_Avoid_: Appearance, avatar settings

**Shape**:
The silhouette a bot's face is drawn from: one of Botto's catalog of characters,
such as Bot, Cat or Jellyfish, or a bot-specific custom character.
_Avoid_: Shape family, preset

**Texture**:
The finish a bot's body is drawn in: flat, fluffy, glass, sticker or neon. A
client that can't draw a texture draws the same look flat.
_Avoid_: Material, skin

**Surprise me**:
Rolling a new random look and saving it at once. It never repeats the current
shape and can keep the shape, color or texture.
_Avoid_: Randomize, shuffle

**Activity cue**:
What a bot's avatar shows to convey its current activity, need for attention,
or availability. Some replace the body for a moment, such as the thinking dots
or the question mark; others are props beside the face, such as the wrench,
sleeping z marks, no-signal symbol and error mark.
_Avoid_: Accessory, activity badge, decoration

**Work phase**:
A kind of activity within a bot's ongoing work, such as thinking, using a tool,
or replying.
_Avoid_: Work mode

**Completion reaction**:
A brief celebration of a bot successfully finishing a turn.
_Avoid_: Finished state

**Turn reaction**:
A brief avatar response to a verified outcome of one bot turn, such as a
completion celebration or an error mark held until the next activity.
_Avoid_: Permanent outcome state
