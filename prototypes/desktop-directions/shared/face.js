// PROTOTYPE ONLY. Draws a bot with Open Bot Avatar 0.5.2 (npm `open-bot-avatar`, vendored unchanged in
// shared/vendor/open-bot-avatar). Shapes are placeholders from the package's built-in gallery; the real
// catalog is being designed separately (W20). Same component API the directions already use.
import { html, useEffect, useRef, useState } from './vendor/preact-htm.js';
import { getExample } from './vendor/open-bot-avatar/index.js';
import { mountAvatar } from './vendor/open-bot-avatar/dom/index.js';
import { fluffy } from './vendor/open-bot-avatar/dom/materials/fluffy.js';
import { glass } from './vendor/open-bot-avatar/dom/materials/glass.js';

/** Gallery placeholders (open-bot-avatar's built-in examples). */
export const SHAPES = ['mug', 'chat', 'sprout', 'lightbulb', 'controller', 'barbell', 'watering-can'];
/** Old Botto shape ids still found in seeded state map onto a gallery shape. */
const ALIAS = { squircle: 'mug', circle: 'chat', blob: 'sprout', pill: 'controller', triangle: 'lightbulb', hexagon: 'barbell', cloud: 'watering-can', drop: 'sprout' };
export const MATERIALS = ['flat', 'fluffy', 'glass'];
const MATERIAL = { fluffy, glass };
export const COLORS = [
  ['red', '#ef4444'], ['orange', '#f97316'], ['yellow', '#facc15'], ['lime', '#84cc16'],
  ['green', '#22c55e'], ['mint', '#34d399'], ['teal', '#14b8a6'], ['blue', '#38bdf8'],
  ['indigo', '#6366f1'], ['purple', '#8b5cf6'], ['magenta', '#d946ef'], ['pink', '#ec4899'],
].map(([id, hex]) => ({ id, hex }));

const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
export const STILL = params.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;

const shapeId = (s) => (SHAPES.includes(s) ? s : ALIAS[s] ?? 'mug');
const definition = (s) => getExample(shapeId(s));
export const shapeName = (s) => definition(s)?.name ?? s;

// Botto's activities onto the avatar's six states. Asleep/offline: a calm pose with closed eyes.
const sleeping = { id: 'botto-sleeping', pose: (ctx) => ({ ...ctx.rest(), blink: 0.92 }) };
const STATE = { idle: 'idle', thinking: 'thinking', tools: 'working', working: 'working', replying: 'working', waiting: 'waiting', sleeping, offline: sleeping, error: 'blocked' };

/** Textured finishes need WebGL per avatar, so only larger faces get them; small repeats draw flat. */
const MATERIAL_MIN = 44;
/** The finish a face uses when no `material` prop is given: core sets it to the bot's own finish. */
let defaultMaterial = 'flat';
export const setDefaultMaterial = (m) => { defaultMaterial = m || 'flat'; };

/**
 * activity: idle | thinking | tools | working | replying | waiting | sleeping | offline | error
 * reaction: null | 'happy' | 'surprised'  (a brief turn reaction; pass a changing `reactionKey` to replay)
 * material: 'flat' | 'fluffy' | 'glass'
 */
export function Face({ shape = 'mug', color = '#f97316', material, size = 64, activity = 'idle', reaction = null, reactionKey = 0, still = false, label, className = '' }) {
  const host = useRef(null);
  const avatar = useRef(null);
  const [react, setReact] = useState(null);
  const isStill = still || STILL;
  const finish = size >= MATERIAL_MIN ? MATERIAL[material ?? defaultMaterial] ?? 'flat' : 'flat';

  useEffect(() => {
    if (!reaction) return;
    setReact(reaction);
    const t = setTimeout(() => setReact(null), 1800);
    return () => clearTimeout(t);
  }, [reaction, reactionKey]);

  const state = react === 'happy' && !isStill ? 'done' : STATE[activity] ?? 'idle';
  const mood = react === 'happy' ? 'happy' : 'neutral';
  const opts = { definition: definition(shape), color, material: finish, state, mood, label: label ?? '', reducedMotion: isStill ? true : 'system' };

  useEffect(() => {
    avatar.current = mountAvatar(host.current, { ...opts, still: isStill });
    return () => { avatar.current?.destroy(); avatar.current = null; };
  }, [isStill]);
  useEffect(() => { avatar.current?.update(opts); }, [shape, color, finish, state, mood, label]);

  const showCue = ['waiting', 'sleeping', 'offline'].includes(activity);
  return html`
    <span class=${`bf ${className} ${react === 'surprised' && !isStill ? 'face-jolt' : ''}`} style=${`--s:${size}px;width:${size}px;height:${size}px`} role=${label ? 'img' : null} aria-label=${label || null} aria-hidden=${label ? null : 'true'}>
      <span class="bf-host" ref=${host}></span>
      ${showCue && html`<${Cue} activity=${activity} animated=${!isStill} />`}
    </span>`;
}

/** Botto's activity cues the avatar doesn't draw itself: question mark, sleeping z, no-signal. */
function Cue({ activity, animated }) {
  const anim = animated ? ' bf-anim' : '';
  switch (activity) {
    case 'waiting': return html`<span class=${'bf-cue bf-q' + anim}>?</span>`;
    case 'sleeping': return html`<span class=${'bf-cue bf-z' + anim}>z<small>z</small></span>`;
    case 'offline': return html`<span class="bf-cue bf-nosig"><svg viewBox="0 0 24 24"><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>`;
    default: return null;
  }
}

export const FACE_CSS = `
.bf{position:relative;display:inline-block;flex:none;line-height:0;vertical-align:middle}
.bf-host{position:absolute;inset:0;display:block}
.bf-host>*{width:100%;height:100%}
.bf-cue{position:absolute;line-height:1;font-family:ui-rounded,system-ui,sans-serif;font-weight:800;display:grid;place-items:center;z-index:1}
.bf-q{right:-4%;top:-4%;width:calc(max(14px,var(--s)*.32));height:calc(max(14px,var(--s)*.32));border-radius:50%;background:var(--accent,#c2410c);color:var(--on-accent,#fff);font-size:calc(max(9px,var(--s)*.19));box-shadow:0 0 0 calc(max(1.5px,var(--s)*.025)) var(--paper,#fff)}
.bf-q.bf-anim{animation:bfwobble 1.2s ease-in-out infinite}
.bf-z{right:-2%;top:-10%;font-size:calc(max(10px,var(--s)*.22));color:var(--muted,#888);opacity:.8}
.bf-z small{font-size:.6em;margin-left:1px;vertical-align:super}
.bf-z.bf-anim{animation:bfz 2.4s ease-in-out infinite}
.bf-nosig{right:-6%;top:-6%;width:calc(max(13px,var(--s)*.3));height:calc(max(13px,var(--s)*.3));color:var(--muted,#888);background:var(--paper,#fff);border-radius:50%;padding:2px}
.bf-nosig svg{width:100%;height:100%}
.face-jolt{animation:bfjolt .5s ease-out}
@keyframes bfwobble{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}
@keyframes bfz{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(-15%);opacity:.95}}
@keyframes bfjolt{0%{transform:none}30%{transform:translateY(-5%) scale(1.04)}100%{transform:none}}
@media (prefers-reduced-motion: reduce){.bf *{animation:none!important}.face-jolt{animation:none}}
`;

/** Placeholder picker cells (the real picker is designed in W20): each gallery shape, still, in the current color. */
export function FaceShapes({ value, color, onPick, size = 40, className = 'face-shapes' }) {
  return html`<div class=${className} role="radiogroup" aria-label="Shape">
    ${SHAPES.map((s) => html`<button type="button" role="radio" aria-checked=${shapeId(value) === s} aria-label=${shapeName(s)} class=${shapeId(value) === s ? 'on' : ''} onClick=${() => onPick(s)}>
      <${Face} shape=${s} color=${color} size=${size} still />
    </button>`)}
  </div>`;
}

export function FaceColors({ value, onPick, className = 'face-colors' }) {
  return html`<div class=${className} role="radiogroup" aria-label="Color">
    ${COLORS.map((c) => html`<button type="button" role="radio" aria-checked=${value === c.hex} aria-label=${c.id} class=${value === c.hex ? 'on' : ''} style=${`--c:${c.hex}`} onClick=${() => onPick(c.hex)}></button>`)}
  </div>`;
}

/** Placeholder finish picker: flat, fluffy fur, or glass. */
export function FaceMaterials({ value = 'flat', onPick, className = 'face-materials' }) {
  const names = { flat: 'Flat', fluffy: 'Fluffy', glass: 'Glass' };
  return html`<div class=${className} role="radiogroup" aria-label="Finish">
    ${MATERIALS.map((m) => html`<button type="button" role="radio" aria-checked=${value === m} class=${value === m ? 'on' : ''} onClick=${() => onPick(m)}>${names[m]}</button>`)}
  </div>`;
}
