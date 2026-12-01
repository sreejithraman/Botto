# Botto Desktop design directions (prototype, W6)

Throwaway prototypes for W6, the design directions. They are kept on the branch so they can be rebuilt; this folder is never merged. The user's picks were:

- W6-D1: A·Home
- W6-D4 and W6-D7: shell A·5, with a centred rail that morphs into the sidebar on Mac and iPad, and the native tab bar on iPhone
- W6-D8: the rounded floating sidebar
- W6-D9 (d): Pip draws each Space's icon (`icons/`)

## Run

```sh
python3 tools/serve.py . 8761   # then open http://127.0.0.1:8761/
```

It is plain ES modules with Preact and htm vendored, and has no build step. `index.html` switches between directions, steps, and Mac or phone.

## Re-shoot

The `tools/*.js` scripts drive Chrome through `playwright-core`. Install it in a scratch folder and run the scripts from there; see each script's header. Screenshots go to `shots/`, which is ignored. The record has the copies (`reports/W6-proof/`).

## Space icons (W6-D9 d)

- House style: `icons/ICONS.md`.
- Sanitizer: `icons/sanitize.js`, with its test in `icons/sanitize.test.mjs`.
- Runtime simulation: `icons/run-draws.mjs`.
- The test-run prompt, kept verbatim: `icons/pip-draw-prompt.md`.

## Licences of vendored code

- Allo: OFL
- Lucide subset: ISC
- open-bot-avatar: MIT

Each licence file sits next to its code under `shared/vendor/`.
