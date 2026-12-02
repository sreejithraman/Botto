# Choose a look and observe motion (`avatars`)

Run in a disposable workspace or explicitly choose Demo for in-memory
observations. See [avatars](../../../avatars.md). These checks are draft.

- `avatars.edit` — On the bot's page, change the shape, color and texture and
  verify each pick saves at once (`origin: "chosen"`). Use Surprise me with a
  keep toggle on, verify the kept part holds and the shape changes, then tap
  an earlier roll and verify it saves again (`origin: "random"`). With live T3,
  check the result on a fresh connection. In Demo, limit the claim to the
  current session.
- `avatars.setup` — In first run, verify a proposed look shows, Surprise me and
  picks change it, and nothing is written to `bot.json` until setup finishes.
- `avatars.identity` — Pair iOS to the disposable Mac workspace and verify
  both show the saved shape, color and texture. Open a bot whose `bot.json`
  holds only a v1 avatar and verify one migrated look is saved, and that a
  second client then shows the same face.
- `avatars.textures` — Show one bot in each texture at list-row and header
  sizes, light and dark. Fluffy and glass draw flat until their still arrives
  and never rewrite the stored look on failure. In the picker's shape grid,
  every fluffy or glass still arrives within a few seconds.
- `avatars.greeting` — Tap the Botto greeting in first run and in Settings.
  The festival coat opens below each bot's eyes and the headband sits above
  them, in light and dark.
- `avatars.motion` — Observe a resting Space, thinking (three dots in place of
  the body), a working Space, a request awaiting input (a "?" in place of the
  body), and a completed turn. Verify the face and cue remain
  appropriate when changing Spaces. Repeat with Reduce Motion.
- `avatars.containment` — Check the face inside the profile editor and
  conversation header at compact width and large Dynamic Type. Change Spaces
  during work and verify its cue follows the active Space.

## In the Expo app

See [what the Expo app has today](../index.md#what-the-expo-app-has-today)
and its [check kinds](../index.md#expo-targets-and-launch-modes). No row has
run yet.

| Workflow | Check |
| --- | --- |
| `avatars.edit` | Maestro, demo, for picks in the session. Maestro, engine, for the saved look. |
| `avatars.setup` | Maestro, engine, in first run. |
| `avatars.identity` | Maestro, engine, beside the paired Mac. |
| `avatars.textures` | Maestro, demo: captures of each texture, light and dark. |
| `avatars.greeting` | Maestro, demo. |
| `avatars.motion` | Maestro, engine, including Reduce Motion. |
| `avatars.containment` | Maestro, demo, at the largest text size. |
