# Open Bot Avatar engine

`upstream/` holds the unchanged JavaScript from the published npm package
`open-bot-avatar` 0.5.2. `UPSTREAM.json` records the tarball, each file's hash
and the pinned esbuild version. Keep the bundled MIT license with it.

`build.py` makes two bundles in `Sources/BottoCore/Resources/`:

- `OpenBotAvatarEngine.js` comes from the DOM-free entry, through `bridge.ts`. JavaScriptCore runs it to validate definitions and produce frames, which Botto paints natively.
- `OpenBotAvatarMaterial.js` comes from the DOM entry with the fluffy and glass materials, through `material.ts`.

`states.ts` adds Botto's own states (asking, sleeping and replying) on top of the
engine's, each with a stable fallback.

`bridge.ts` passes definitions as data to the engine's validator and renderer.

Bridge errors tell an explicit validator rejection (`invalidDefinition`) apart
from a renderer exception (`renderer`). Swift keeps the rejection's diagnostics
and maps a renderer failure to `invalidFrame`, so the same character can
recover. A rendering exception must never reject its definition for good.

Resting preview frames come from `BottoAvatarCatalog.json` in
`Sources/BottoCore/Resources/`. Rebuild them after editing that catalog.

Rebuild the bundles and resting frames, or check that they are current:

```sh
python3 scripts/avatar-engine/build.py
python3 scripts/avatar-engine/build.py --check
```

Building needs Node and npm.

Regenerate the Node reference fixtures for the Swift bridge checks:

```sh
node --experimental-strip-types scripts/avatar-engine/reference.ts
swift test --filter OpenBotAvatarEngineTests
```

The references call the unchanged engine directly, without the bridge, so they
check the bridge independently.
