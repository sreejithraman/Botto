# Avatar picker replay

Use an owned iPhone in the Agent Device panel. Build with
`EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=paired` for the five AvatarUITests ports.
Each launch enters Milo from Settings. Run each YAML separately and keep the
replay result and captures.

The five ports of `AvatarUITests` require these observations in addition to
a successful replay:

| Flow | Required observation |
| --- | --- |
| `draft.yaml` | Read **A draft for later** in the composer in the final panel snapshot or the `avatar-preserved-draft` screenshot. Keep that readback with the result. The replay's text selector identifies the field by its label. |
| `saves.yaml` | Flame and Glass have the selected trait after reopening. |
| `surprise.yaml` | The first roll changes the shape. Locking Shape holds Flame, and the initial roll reopens after it is restored. |
| `largest-type.yaml` | Before replay, use the panel driver to set Accessibility Extra Extra Extra Large and enable Reduce Motion. Capture both settings and keep them with the `avatar-largest-text-*` captures. Verify Neon is selected and restore the settings afterward. |
| `sample.yaml` | Cat retains Teal on reopening and the replacement Egg still has Teal. |

If the panel replay cannot match the selected trait, read the named control
and its `[selected]` state in the panel snapshot at each matching checkpoint.
An unavailable setting, a missing trait, or an unreadable draft is an incomplete case.

Build `greeting.yaml` and `first-run.yaml` with
`EXPO_PUBLIC_BOTTO_PAIRING_FIXTURE=1` so they start at an isolated Welcome.
Keep the two dressed greetings in light and dark. The replay captures the toggle
because Maestro matches the stable button label. Check **ボット** and the three dressed
faces in each festival capture and **Botto** after toggling back. The Welcome and
Settings Jest tests assert both accessibility values. The first-run fixture's copyable pairing link
is in the flow comment. Verify that Main opens with the chosen face after setup.
