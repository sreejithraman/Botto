# Find Spaces and track activity (`inbox`)

Open **Spaces** on iOS or use the Mac sidebar. Run on a workspace with a Main
Space, other Spaces, and one archived Space. Treat these checks as draft.

- `inbox.find` — Search for a named Space and a known file. Open each matching
  result and verify its owning workspace and conversation. Repeat with a query
  that matches nothing.
- `inbox.activity` — Start work in one Space and request a decision in another.
  Switch among them and observe each Space's own activity.
- `inbox.pins` — Pin a Space and reopen the drawer. Verify it appears in the
  pinned section. Unpin it and verify it returns to the ordinary list.
- `inbox.navigation` — Open a Space, return to the drawer and choose another.
  Check the displayed title, history, and draft. Open the archived section
  separately.

## In the Expo app

See [what the Expo app has today](../index.md#what-the-expo-app-has-today)
and its [check kinds](../index.md#expo-targets-and-launch-modes). No row has
run yet.

Run each workflow on iPhone (Spaces panel) and iPad (rail and sidebar).

| Workflow | Check |
| --- | --- |
| `inbox.find` | Maestro, demo. |
| `inbox.activity` | Maestro, engine. |
| `inbox.pins` | Maestro, demo, including drag to pin on iPad. |
| `inbox.navigation` | Maestro, demo. |
