// Run from the repository root with Node 22+: node --experimental-strip-types AppTests/Fixtures/OpenBotAvatarParity/generate.mjs
// Reference geometry and SVG rendering use the pinned upstream directly; no Botto bridge code is imported.
import { readFileSync, writeFileSync } from 'node:fs';
import { renderAvatarSvg } from '../../../scripts/avatar-engine/upstream/render.js';
import { examples } from '../../../scripts/avatar-engine/upstream/examples.js';
const presets = JSON.parse(readFileSync('Sources/BottoCore/Resources/BottoAvatarCatalog.json', 'utf8')).looks.map(entry => entry.definition);
const source = 'open-bot-avatar@0.5.2';
const color = '#b0c8e0';
// Botto intentionally paints 85%-opaque black eyes over this opaque body.
const eyeColor = '#1a1e22';
const official = examples.filter(d => ['mug', 'watering-can'].includes(d.id));
const cat = JSON.parse(readFileSync('AppTests/Fixtures/OpenBotAvatarParity/cat.json', 'utf8'));
const definitions = [...presets, ...official.filter(d => !presets.some(p => p.id === d.id)), cat];
const cases = definitions.map(definition => ({ name: (definition === cat ? 'custom-cat' : definition.id) + '-rest', definition,
  options: { time: 0, depth: 6, motion: 'idle', reducedMotion: true } }));
for (const definition of [...official, cat]) {
  cases.push({ name: definition.id + '-turned-happy', definition,
    options: { time: 1.2, depth: 10, motion: 'happy', mood: 'happy', reducedMotion: true, view: { yaw: 1.1, pitch: 0.17 } } });
}
// 0.5.2 elements the native painter draws: state marks in place of the body (thinking's dots,
// blocked's "!"), filled path eyes (waiting's slits), and ribbons whose colours follow the body.
const states = [
  ['thinking', { state: 'thinking' }],
  ['blocked', { state: 'blocked' }],
  ['waiting', { state: 'waiting' }],
  ['done-ribbons', { state: 'done', mood: 'happy', stateAge: 1, reducedMotion: false }],
];
for (const definition of [presets.find(d => d.id === 'bot'), cat]) {
  for (const [name, state] of states) {
    cases.push({ name: `${definition === cat ? 'custom-cat' : definition.id}-${name}`, definition,
      options: { time: 1.2, depth: 6, motion: 'idle', reducedMotion: true, color, ...state } });
  }
}
for (const item of cases) item.svg = renderAvatarSvg(item.definition, { ...item.options, color, eyeColor, size: 256 });
writeFileSync('AppTests/Fixtures/OpenBotAvatarParity/OpenBotAvatarParity.json', JSON.stringify({ source, color, eyeColor, cases }) + '\n');
