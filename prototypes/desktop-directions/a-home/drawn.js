// PROTOTYPE ONLY. W6-D5 option (d): Pip draws each Space's icon.
// When a Space is made, a model draws one 24-unit SVG in the house style (icons/ICONS.md) from the Space's name and
// first message. The drawings here were made ahead of time (icons/drawn.js); every one still goes through the runtime
// sanitizer before it is inlined, as the app would. While Pip draws, or if a drawing fails, the Space shows its
// monogram on its tile colour. The user can redraw, describe what to draw, recolour, or pick a Lucide glyph instead.
//   Pages: a-home-drawn.html (Mac), a-home-drawn-ipad.html, a-home-drawn-phone.html. Steps start with d-.
// Nothing here touches four.js at load time: four.js imports this module, and this module imports four.js back.
import { html, useState, useEffect, useRef, getState, useStore } from '../shared/core.js';
import { GLYPHS } from '../shared/vendor/lucide/glyphs.js';
import { ui, setUI, useUI } from './app.js';
import { CSS } from './style.js';
import { DRAWN, DRAW_METRICS, SAMPLE_SPACES } from '../icons/drawn.js';
import { sanitizeIcon } from '../icons/sanitize.js';
import { TILES, Glyph, SpaceIcon, iconOf } from './four.js';

/** The page asked for this mode (window.BOTTO_ICONS = 'drawn'), so the extra Spaces and d- steps apply. */
export const DRAWN_PAGE = typeof window !== 'undefined' && window.BOTTO_ICONS === 'drawn';

// ---------------------------------------------------------------------------
// The drawings, sanitized on load as runtime would on arrival. A rejected drawing becomes null: the monogram stays.

const SAFE = Object.fromEntries(Object.entries(DRAWN).map(([k, svg]) => {
  try { return [k, sanitizeIcon(svg)]; } catch (e) { console.warn(`drawn icon ${k} rejected: ${e.message}`); return [k, null]; }
}));
/** Space id → the drawing's id in icons/drawn.js. Book club's seeded id is "books". */
const KEY = { kitchen: 'kitchen', taxes: 'taxes', running: 'running', garden: 'garden', japan: 'japan', books: 'bookclub', car: 'car', worknotes: 'worknotes' };
/** Redraws Pip made for two Spaces; every other Space redraws to the same drawing. */
const VARIANTS = { kitchen: ['kitchen', 'kitchen-r2', 'kitchen-r3'], taxes: ['taxes', 'taxes-r2', 'taxes-r3'] };
const variantsOf = (id) => VARIANTS[id] || (KEY[id] ? [KEY[id]] : []);
const DRAW_MS = 1800;

/** What Pip has drawn for a Space: Space.icon? = { svg, color, origin, prompt? }; state says what the tile shows now. */
/** A Space made in the prototype borrows a drawing when its name matches one of the samples ("Car", "Garden"). */
const byName = (title = '') => SAMPLE_SPACES.find((x) => title.toLowerCase().split(/\s+/).includes(x.name.toLowerCase().split(' ')[0]))?.id;
export function drawnOf(sp) {
  const d = (ui.drawn || {})[sp.id] || {};
  const list = variantsOf(sp.id).length ? variantsOf(sp.id) : [byName(sp.title)].filter(Boolean);
  const key = list[(d.v || 0) % (list.length || 1)];
  const svg = key ? SAFE[key] : null;
  const state = d.drawing ? 'drawing' : svg ? 'ready' : 'failed';
  return { svg, key, state, prompt: d.prompt || '', v: d.v || 0, seen: Math.max(1, d.seen || 1), count: list.length };
}
export const monogram = (title = '') => (title.trim()[0] || '?').toUpperCase();

function patch(id, p) { setUI({ drawn: { ...(ui.drawn || {}), [id]: { ...((ui.drawn || {})[id] || {}), ...p } } }); }
const timers = {};
/** Redraw: the tile goes back to the shimmering monogram, then the next drawing fades in. Kitchen and Taxes cycle
 *  through their three drawings; other Spaces come back with the same one. A prompt rides along (Space.icon.prompt). */
export function redraw(id, prompt) {
  const d = (ui.drawn || {})[id] || {};
  const n = variantsOf(id).length || 1;
  // Asking Pip to redraw also takes back a glyph the user picked.
  const icons = { ...(ui.icons || {}) }; if (icons[id]?.glyph) { icons[id] = { color: icons[id].color }; setUI({ icons }); }
  patch(id, { drawing: true, prompt: prompt ?? d.prompt ?? '' });
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => {
    const cur = (ui.drawn || {})[id] || {}; const v = ((cur.v || 0) + 1) % n;
    patch(id, { drawing: false, v, seen: Math.min(n, Math.max(cur.seen || 1, v + 1)) });
  }, DRAW_MS);
}
/** Pip has started drawing a new Space's icon (the prototype finishes it after a moment). */
export function startDrawing(id, ms = DRAW_MS) {
  patch(id, { drawing: true });
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => patch(id, { drawing: false }), ms);
}

// ---------------------------------------------------------------------------
// Rendering. The tile is the same as (a)'s: TILES colour, white mark at 0.6× the tile, centred in the same grid cell.

const Svg = ({ svg }) => html`<span class="dr-svg" dangerouslySetInnerHTML=${{ __html: svg || '' }}></span>`;

/** Rail, sidebar, header and small sizes: the drawing on its tile; the monogram while Pip draws or if it failed. */
export function DrawnTile({ ic, size }) {
  return html`<span class=${`ic ic-tile ic-drawn is-${ic.drawState}`} style=${`--t:${size}px;--c:${ic.color};--g:${Math.round(size * 0.6)}px`} aria-hidden="true">
    <span class="dr-mono">${ic.mono}</span><${Svg} svg=${ic.svg} /></span>`;
}

/** The iPhone tab: a template image. The drawing bare, or the monogram in a circle (filled with the letter cut out when selected). */
export function TabDrawn({ ic, size = 25 }) {
  const id = `drm-${ic.mono}`;
  return html`<span class=${`nat-dr is-${ic.drawState}`} style=${`--g:${size}px`} aria-hidden="true">
    <svg class="nat-mono" viewBox="0 0 24 24">
      <defs><mask id=${id}><rect width="24" height="24" fill="#fff" /><text x="12" y="16.3" text-anchor="middle" fill="#000">${ic.mono}</text></mask></defs>
      <circle class="mm-disc" cx="12" cy="12" r="11" fill="currentColor" mask=${`url(#${id})`} />
      <circle class="mm-ring" cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" />
      <text class="mm-ch" x="12" y="16.3" text-anchor="middle" fill="currentColor">${ic.mono}</text>
    </svg><${Svg} svg=${ic.svg} /></span>`;
}

// ---------------------------------------------------------------------------
// The picker for (d): Drawn by Pip · Redraw, "Describe it…", the eight tile colours, and "Pick a glyph instead".

const REDRAW = html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13.2 8a5.2 5.2 0 1 1-1.6-3.8M13.4 2.4v3.2h-3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const NTH = ['First draw', 'Redraw', 'Redraw'];

export function DrawnPick({ s, sp, ic, set, reset, close }) {
  useUI();
  const [glyphs, setGlyphs] = useState(ic.origin === 'chosen');
  const [text, setText] = useState('');
  const d = drawnOf(sp); const drawing = ic.drawState === 'drawing';
  const chosen = ic.origin === 'chosen';
  const field = useRef();
  const describe = (e) => { e.preventDefault(); const t = text.trim(); if (!t || drawing) return; redraw(sp.id, t); setText(''); };
  const status = chosen ? html`Chosen by you · <button class="link" onClick=${() => { reset(); setGlyphs(false); }}>Use Pip’s drawing</button>`
    : drawing ? html`<span class="dr-busy">Pip is drawing${d.prompt ? html` “${d.prompt}”` : ''}…</span>`
    : ic.drawState === 'failed' ? 'Pip couldn’t draw this one, so it shows the first letter'
    : html`Drawn by Pip from the name and first message${d.prompt ? html`, then “${d.prompt}”` : ''}`;
  return html`
    <div class="pick-head dr-head"><${SpaceIcon} s=${s} sp=${sp} size=${48} />
      <div class="grow"><b>${sp.title}</b><small>${status}</small></div>
      <button class="dr-redraw" disabled=${drawing} onClick=${() => redraw(sp.id)}>${REDRAW}<span>Redraw</span></button></div>
    <form class="dr-describe" onSubmit=${describe}>
      <input ref=${field} type="text" placeholder="Describe it…" aria-label="Describe the icon you want" value=${text} onInput=${(e) => setText(e.target.value)} />
      <button type="submit" disabled=${!text.trim() || drawing}>Draw</button></form>
    ${!chosen && d.count > 1 && d.seen > 1 && html`<div class="dr-history" role="radiogroup" aria-label="Pip’s drawings">
      ${variantsOf(sp.id).slice(0, d.seen).map((k, i) => html`<button role="radio" aria-checked=${i === d.v && !drawing} aria-label=${NTH[i] || 'Redraw'} disabled=${drawing}
        onClick=${() => patch(sp.id, { v: i })}><span class="ic ic-tile ic-drawn is-ready" style=${`--t:30px;--c:${ic.color};--g:18px`}><${Svg} svg=${SAFE[k]} /></span><small>${NTH[i] || 'Redraw'}</small></button>`)}</div>`}
    <div class="pick-colors" role="radiogroup" aria-label="Tile colour">${TILES.map((t) => html`<button role="radio" aria-checked=${ic.color === t.hex} aria-label=${t.id} style=${`--c:${t.hex}`} onClick=${() => set({ color: t.hex })}></button>`)}</div>
    ${glyphs ? html`<div class="pick-grid dr-grid">${Object.keys(GLYPHS).map((g) => html`<button aria-pressed=${ic.origin === 'chosen' && ic.glyph === g} aria-label=${g.replace(/-/g, ' ')} title=${g.replace(/-/g, ' ')} onClick=${() => set({ glyph: g, color: ic.color })}><${Glyph} name=${g} size=${18} /></button>`)}</div>`
      : html`<button class="link dr-instead" onClick=${() => setGlyphs(true)}>Pick a glyph instead</button>`}
    <div class="pick-foot"><button class="pick-done" onClick=${close}>Done</button></div>`;
}

// ---------------------------------------------------------------------------
// Seeds: Car and Work notes exist only in this mode (their drawings and first messages come from icons/drawn.js).

const SAMPLE = Object.fromEntries(SAMPLE_SPACES.map((x) => [x.id, x]));
export function seedDrawn() {
  const s = getState();
  const add = (id, title, reply, updated) => {
    if (s.spaces.some((x) => x.id === id)) return;
    s.spaces.push({ id, title, status: 'idle', preview: reply, updated });
    s.conversations[id] = [{ id: id + '1', role: 'user', text: SAMPLE[id].first, at: updated }, { id: id + '2', role: 'bot', text: reply, at: updated }];
  };
  add('car', 'Car', 'Both are on the list: the 60,000-mile service, and the registration in June. I’ll remind you two weeks before each.', 'Mon');
  add('worknotes', 'Work notes', 'Started a running page. Action items get pulled out every Friday.', 'Sun');
}
/** The drawing step: Car was just made and Pip is still drawing; Work notes finished a moment ago. */
export function seedJustMade(pins) {
  const s = getState();
  const car = s.spaces.find((x) => x.id === 'car'); const wn = s.spaces.find((x) => x.id === 'worknotes');
  s.spaces = [s.spaces[0], car, wn, ...s.spaces.filter((x) => x !== car && x !== wn && !x.main)];
  Object.assign(car, { pinned: true, status: 'working', updated: 'Now', preview: SAMPLE.car.first });
  s.conversations.car = [{ id: 'car1', role: 'user', text: SAMPLE.car.first, at: 'Now' }];
  Object.assign(wn, { pinned: true, updated: '1 min' });
  for (const sp of s.spaces) if (!sp.main && !pins.includes(sp.id)) sp.pinned = false;
  setUI({ pinOrder: pins, drawn: { car: { drawing: true } } });
}

// ---------------------------------------------------------------------------
// The board: every drawing at real sizes, light and dark, selected (filled), the redraws, and (a) beside it.

const BOARD_IDS = ['kitchen', 'taxes', 'running', 'garden', 'japan', 'books', 'car', 'worknotes'];
// The board paints both themes at once, whatever the page's theme: take the token blocks from style.js.
const block = (re) => (CSS.match(re) || [, ''])[1];
const LIGHT = block(/\n:root\{([^}]*)\}/), ALIAS = block(/\n:root,:root\[data-theme="dark"\]\{([^}]*)\}/), DARK = block(/\n:root\[data-theme="dark"\]\{([^}]*)\}/);
export const BOARD_THEMES = `.db-light{${LIGHT}${ALIAS}}.db-dark{${DARK}${ALIAS}}`;

const med = (xs) => { const a = [...xs].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const bytesOf = (k) => new TextEncoder().encode(DRAWN[k]).length;
function metrics() {
  const first = DRAW_METRICS.filter((m) => !/-r\d$/.test(m.id));
  const ms = first.map((m) => m.api_ms), tok = first.map((m) => m.output_tokens), by = first.map((m) => m.bytes ?? bytesOf(m.id));
  const sec = (x) => (x / 1000).toFixed(1); const n = (x) => Math.round(x).toLocaleString('en-US');
  return { n: first.length, ms: [sec(med(ms)), sec(Math.min(...ms)), sec(Math.max(...ms))], tok: [n(med(tok)), n(Math.min(...tok)), n(Math.max(...tok))], by: [n(med(by)), n(Math.min(...by)), n(Math.max(...by))], est: first.some((m) => m.bytes == null) };
}

/** One drawing for the board, at a size and in a role, independent of the live state. */
function Mark({ k, color, size, role, mono = 'C', state = 'ready' }) {
  const ic = { svg: k ? SAFE[k] : null, color, mono, drawState: state };
  if (role === 'tab' || role === 'tab-on') return html`<span class=${'db-tab' + (role === 'tab-on' ? ' on' : '')}><${TabDrawn} ic=${ic} size=${size} /></span>`;
  if (role === 'rail-on') return html`<span class="db-sel"><${DrawnTile} ic=${ic} size=${size} /></span>`;
  return html`<${DrawnTile} ic=${ic} size=${size} />`;
}

function Panel({ s, dark }) {
  const spaces = BOARD_IDS.map((id) => s.spaces.find((x) => x.id === id)).filter(Boolean);
  const cols = [['Rail', 36, 'rail'], ['Selected', 36, 'rail-on'], ['Tab', 28, 'tab'], ['Selected', 28, 'tab-on'], ['Sidebar', 24, 'tile'], ['Small', 18, 'tile']];
  return html`<section class=${'db-panel ' + (dark ? 'db-dark' : 'db-light')}>
    <h2>${dark ? 'Dark' : 'Light'}</h2>
    <table class="db-table"><thead><tr><th></th>${cols.map(([l, n]) => html`<th>${l}<small>${n}</small></th>`)}<th class="db-a">(a) Lucide<small>36 · 24 · 18</small></th></tr></thead>
    <tbody>${spaces.map((sp) => { const ic = iconOf(sp); const k = KEY[sp.id];
      return html`<tr><th>${sp.title}</th>${cols.map(([, n, role]) => html`<td><${Mark} k=${k} color=${ic.color} size=${n} role=${role} /></td>`)}
        <td class="db-a"><span class="db-lucide">${[36, 24, 18].map((n) => html`<${SpaceIcon} s=${s} sp=${sp} size=${n} mode="glyph" still />`)}</span></td></tr>`; })}
    </tbody></table></section>`;
}

export function DrawnBoard() {
  const [s] = useStore(); useUI();
  const m = metrics();
  const color = (id) => iconOf(s.spaces.find((x) => x.id === id) || { id, title: id }).color;
  const strip = (id, title) => html`<div class="db-group"><h3>${title}</h3><div class="db-cells">${VARIANTS[id].map((k, i) => html`<figure>
    <span class="db-trio"><${Mark} k=${k} color=${color(id)} size=${36} /><${Mark} k=${k} color=${color(id)} size=${28} role="tab" /><${Mark} k=${k} color=${color(id)} size=${18} /></span>
    <figcaption>${NTH[i]}${i > 0 && DRAWN[k] === DRAWN[VARIANTS[id][i - 1]] ? ' (identical)' : ''}</figcaption></figure>`)}</div></div>`;
  return html`<main class="board db"><style>${BOARD_THEMES}</style>
    <h1>(d) Pip draws each Space’s icon</h1>
    <p class="bd-sub">When a Space is made, Pip draws one 24-unit outline from its name and first message, in one house style, on the same tile colours as (a). Main keeps Pip’s face. Selected items fill the drawing’s body.</p>
    <p class="db-metrics"><b>${m.n} first draws</b> · ${m.ms[0]} s median per call (${m.ms[1]}–${m.ms[2]} s) · ${m.tok[0]} output tokens median (${m.tok[1]}–${m.tok[2]}) · ${m.by[0]} bytes median (${m.by[1]}–${m.by[2]})${m.est ? ' · Car’s bytes measured from its sanitized drawing' : ''}</p>
    <div class="db-panels"><${Panel} s=${s} /><${Panel} s=${s} dark /></div>
    <section class="db-redraws db-light"><h2>Redraws</h2>
      ${strip('kitchen', 'Kitchen renovation')}${strip('taxes', 'Taxes 2026')}
      <div class="db-group"><h3>While Pip draws (Car)</h3><div class="db-cells"><figure>
        <span class="db-trio"><${Mark} color=${color('car')} size=${36} state="drawing" /><${Mark} size=${28} role="tab" state="drawing" /><${Mark} color=${color('car')} size=${18} state="drawing" /></span>
        <figcaption>Drawing</figcaption></figure><figure>
        <span class="db-trio"><${Mark} color=${color('car')} size=${36} state="failed" /><${Mark} size=${28} role="tab-on" state="failed" /><${Mark} color=${color('car')} size=${18} state="failed" /></span>
        <figcaption>Failed · selected tab</figcaption></figure></div></div>
    </section>
  </main>`;
}

/** The Mac page: the shell, or the board on its own step. */
export function DrawnMac({ App }) {
  const u = useUI();
  // App seeds the step in its own effect, which runs before this component subscribes: look again once mounted.
  const [, again] = useState(0); useEffect(() => again(1), []);
  return u.board === 'd-board' ? html`<${DrawnBoard} />` : html`<${App} />`;
}
