# Third-party notices

Botto adapts request parsing, transcript reconciliation, and attachment preparation from
[Hermex](https://github.com/uzairansaruzi/hermex), revision
`47809f2cd1f07bcbe592ee8960cf9c63e88b734c` (2026-10-22).

Copyright (c) 2026 Uzair Ansar. Licensed under the MIT License. The complete
notice and disclaimer are in [LICENSES/Hermex.txt](LICENSES/Hermex.txt).

Artifact downloads, native Quick Look presentation, temporary-file lifetime, and
ordered transcript file references also adapt Hermex's `HermesREST.swift`,
`QuickLookFilePreview.swift`, `TranscriptMedia.swift`, `FileReference.swift`,
`BotArtifact.swift`, and `BotArtifactPreview.swift`. These were inspected at the
revision above and `1a12ab2b90d7459c96c45598936b671af412c04f`. The same MIT notice applies.

Adapted source areas:

- `HermesMobile/Networking/Bots/BotProtocol.swift`: JSON payload representation.
- `Features/Bots/BotPendingRequest.swift`: exact request identities and
  host-offered approval choices.
- `Features/Hermes/HermesConversation.swift`,
  `Features/Chat/HermesChatTurnCoordinator.swift`, `HermesTranscriptHistory.swift`:
  scoped events, replay recovery and durable transcript reconciliation.
- `Networking/Bots/BotAttachmentUpload.swift`: image preparation, host path
  validation and one-prompt attachment reference rules.
- `Models/MessageAttachment.swift` and `HermesMobileTests/HermesChatAttachmentTests.swift`:
  read-only transcript reference extraction, display names and presentation fixtures.
- `Features/Bots/BotProfileAppearance.swift`: adaptive color contrast.

Botto's corresponding files are under `Sources/BottoCore`, `App/Design`, `App/State`,
`App/Views` and `App/Resources`. No Hermex branding, plugins or third-party Swift packages were copied.

The sixteen stored expression names retain compatibility with earlier Botto
versions. The former eye geometries derived through Hermex from
[Bloub](https://github.com/jeremy-prt/bloub), by Jérémy Perret, are no longer used
by the renderer. Its historical MIT notice remains bundled in
[LICENSES/Bloub.txt](LICENSES/Bloub.txt), copyright (c) 2026 Jérémy Perret,
upstream revision `b4bb3c1b5f93c7b87a2e8d620f667c4093d97749`.

All premade and custom drawn faces use [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar)
version 0.5.2 from the `open-bot-avatar` npm package, copyright (c) 2026 Dominik Scholz. Botto vendors the package unchanged: its DOM-free engine for frame generation, and its DOM entry with the fluffy and glass materials for textured faces.
JavaScriptCore executes the local bundle; a native Canvas
paints the canonical frames with Botto's palette and status adaptations.
The complete MIT notice is bundled in [LICENSES/OpenBotAvatar.txt](LICENSES/OpenBotAvatar.txt)
and retained in [scripts/avatar-engine/upstream/LICENSE](scripts/avatar-engine/upstream/LICENSE).
[UPSTREAM.json](scripts/avatar-engine/UPSTREAM.json) records source hashes and the
pinned build tool. [build.py](scripts/avatar-engine/build.py) reproducibly builds
the engine bundle and canonical resting previews. No engine code downloads at runtime.

Botto Desktop draws avatars with the published `open-bot-avatar` npm package,
version **0.5.2**, pinned in `package-lock.json` and bundled into the
app. Its shared catalog, `Sources/BottoCore/Resources/BottoAvatarCatalog.json`, copies the
package's examples and the repository's `gallery/` definitions and colors at
commit `e10afe49d46da8ffcc6545f5d6e8ba1de4ea8c5d`. Both are copyright (c) 2026
Dominik Scholz under the same MIT License in
[LICENSES/OpenBotAvatar.txt](LICENSES/OpenBotAvatar.txt).

Botto Desktop's file-reference parser (`packages/core/src/presentation/references.ts`)
ports BottoCore's `ArtifactReferences`, and so carries the same Hermex syntax and
delimiter handling under [LICENSES/Hermex.txt](LICENSES/Hermex.txt). Botto Desktop
reads Markdown with `mdast-util-from-markdown` 2.1.0, `micromark-extension-gfm` 3.0.0
and `mdast-util-gfm` 3.1.0 (MIT, Titus Wormer), and highlights code with `lowlight`
3.3.0 (MIT, Titus Wormer) and the `highlight.js` grammars it bundles (BSD-3-Clause,
Ivan Sagalaev and contributors). All of them are pinned in `package-lock.json`
and bundled into the app.

The shared TypeScript core computes stable IDs with `@noble/hashes` 2.4.0,
copyright (c) 2022 Paul Miller. The app bundles its [MIT license](LICENSES/NobleHashes.txt).

Botto Desktop's text is set in [Allo](https://allo.joshpuckett.me) **1.1.1**, copyright
2026 Josh Puckett, derived from [Inter](https://github.com/rsms/inter), copyright (c) 2016 The
Inter Project Authors, under the SIL Open Font License 1.1. The app bundles the unmodified
`AlloVariable.woff2` from the `allo-font` npm package; it loads from the app itself, never the
network. The complete license is in [LICENSES/Allo.txt](LICENSES/Allo.txt) and ships inside the
app as `Contents/Resources/licenses/Allo.txt`.

Botto for iPhone and iPad sets its look picker and setup text in the same unmodified
`AlloVariable.woff2` and registers it from the app itself, never the network. The same
[LICENSES/Allo.txt](LICENSES/Allo.txt) ships inside that app.

Inline Mermaid diagrams use the bundled official **Pele 1.9.0** distribution,
upstream commit `e7f092a4de147cc32210913c20e36eaa5fcd0ef1`.
[Pele](https://github.com/obsidianmd/pele) is copyright (c) 2026 kepano, under
the MIT license. Its distributed notice also includes the ISC license for
Lucide's `rotate-ccw` icon. The complete notice is in
[LICENSES/Pele.txt](LICENSES/Pele.txt) and Settings → Open-source licenses.
The bundled `pele-provenance.json` records package integrity, source pins,
checksums, and the controlled render options. No diagram scripts, fonts, or
assets download at runtime.

The Space glyphs ("Change icon → Pick a glyph") are 80 icons from
[Lucide](https://lucide.dev) **1.84.0** (`lucide-static`), copyright (c) 2026 Lucide
Icons and Contributors, under the ISC License. Some of them derive from
[Feather](https://github.com/feathericons/feather), copyright (c) 2013-present Cole
Bemis, under the MIT License. The drawings are unchanged. Botto stores each one
as SVG text in `Sources/BottoCore/Resources/SpaceGlyphs.json`, and the app draws it
locally. The complete notices are in [LICENSES/Lucide.txt](LICENSES/Lucide.txt)
and Settings → Open-source licenses.

Botto's push relay retains its [MIT notice](Push/relay/LICENSE). Historical
project names in copyright notices identify the original authorship.

Botto's macOS release tooling uses [Sparkle](https://sparkle-project.org/)
**2.9.6** to sign the upgrade feed for the retired SwiftUI Mac app. Sparkle is
licensed under the MIT License. The full notice is in
[LICENSES/Sparkle.txt](LICENSES/Sparkle.txt).
