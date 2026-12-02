# Set up and inspect the companion (`bots`)

Start the normal BottoMac entry point from the isolated test account in
[shared setup](../index.md#shared-setup-and-readiness). Record the model and
app revision. These checks
are draft.

- `bots.create` — Start BottoMac with a configured provider. Name the
  companion and choose its face. Verify the Main Space initially uses the
  chosen name and read the saved avatar again from a fresh connection.
- `bots.interruption` — Stop or disconnect a disposable host during
  onboarding. Restore the connection and verify that completing first run
  reopens the same workspace with a Main Space.
- `bots.profile` — Open the Botto inspector. Read the name, appearance,
  model, and project folder. Change the bot's name after setup and verify
  the Main Space keeps its existing title.

## In the Expo app

See [what the Expo app has today](../index.md#what-the-expo-app-has-today)
and its [check kinds](../index.md#expo-targets-and-launch-modes). No row has
run yet.

This recipe starts BottoMac, and Botto Desktop's `desktop.first-run` and
`desktop.bot` cover the same ground. The phone's first run is `start.pair.a2`.

| Workflow | Check |
| --- | --- |
| `bots.create` | Mac only. |
| `bots.interruption` | Mac only. |
| `bots.profile` | Mac only. |
