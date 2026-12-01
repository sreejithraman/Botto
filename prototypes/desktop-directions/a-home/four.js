// PROTOTYPE ONLY. A·4 (W6-D4): one pinned set, shaped for each device, and an icon for every Space.
//   iPhone ('tabbar'): a regular bottom tab bar of pinned Spaces; slide the page or the bar between neighbours.
//   iPad ('ipad'): A·5 now draws it with the Mac's rail and morph (five.js).
//   Mac ('dock'): a slim floating rail (Main's face + pinned icons) with a button that opens the full sidebar.
//   Boards ('icons', 'icons-phone'): three ways to give a Space its icon, at real sizes.
//   (d) 'drawn' (W6-D5): Pip draws each Space's icon; drawings, picker and board live in drawn.js.
// Main is the agent's own Space and always shows the bot's face; every other Space shows its icon.
import { html, useState, useEffect, useLayoutEffect, useRef, act, getState, useStore, Face, STILL, COLORS } from '../shared/core.js';
import { GLYPHS } from '../shared/vendor/lucide/glyphs.js';
import { ui, setUI, useUI, nav, I, pipFace, live, CUE, Composer, spaceFiles, toast } from './app.js';
import { SW, swOrder, needsYou, swActivity, swOpen, swSetField, matchesOf } from './switcher.js';
import { openSide, closeSide } from './five.js';
import { DRAWN_PAGE, drawnOf, monogram, DrawnTile, DrawnPick, seedDrawn, seedJustMade, startDrawing } from './drawn.js';
import {
  hooks, EASE, reduced, GAP, spring, rubber, velocity, markSwipeArrival, resetEnter, useEnterSlide, pinnedOf, othersOf,
  dropPin, movePin, togglePin, SpaceList, Footer, OneHeader, OneCorner, RowMenu, Messages, FakePill, Panel, openPanel, closePanel,
} from './one.js';

const PHONE = () => SW === 'tabbar' || SW === 'icons-phone';
const hashArg = (k) => new URLSearchParams(location.hash.slice(1)).get(k);

// ---------------------------------------------------------------------------
// Icons. (a) a glyph in a coloured tile, picked by the bot; (b) the bot's face in a colour per Space; (c) an emoji;
// (d) a drawing the bot makes for each Space, on the same coloured tile.

/** Eight tile colours that sit with the warm paper and keep a white glyph readable in light and dark. */
export const TILES = [
  { id: 'clay', hex: '#C4553A' }, { id: 'amber', hex: '#C98516' }, { id: 'olive', hex: '#6F8A2E' }, { id: 'sage', hex: '#3F8A68' },
  { id: 'teal', hex: '#2B7C8C' }, { id: 'slate', hex: '#4E679A' }, { id: 'plum', hex: '#85558F' }, { id: 'rose', hex: '#C24F76' },
];
/** Words the glyph tags don't cover, mapped onto a glyph. The bot reads the name first, then the first message. */
const SYN = {
  renovation: 'hammer', remodel: 'hammer', contractor: 'hammer', countertop: 'hammer', repair: 'wrench', fix: 'wrench',
  tax: 'receipt', taxes: 'receipt', 'w-2': 'receipt', invoice: 'receipt', budget: 'piggy-bank', savings: 'piggy-bank',
  trip: 'plane', travel: 'plane', flight: 'plane', japan: 'plane', kyoto: 'plane', ryokan: 'luggage', vacation: 'luggage',
  run: 'footprints', running: 'footprints', race: 'footprints', marathon: 'footprints', gym: 'dumbbell',
  book: 'book-open', books: 'book-open', reading: 'book-open', novel: 'book-open', club: 'book-open',
  garden: 'sprout', gardening: 'sprout', tomatoes: 'sprout', plants: 'leaf', bike: 'bike', cycling: 'bike', wedding: 'gift',
  move: 'truck', moving: 'truck', boxes: 'package', recipe: 'utensils', dinner: 'utensils', baby: 'baby', puppy: 'dog',
};
const STOP = new Set(['the', 'a', 'and', 'for', 'my', 'of', 'to', 'in', 'on', 'with', 'plan', 'new', 'can', 'you', 'too', 'me', 'it', 'is']);
/** The bot's pick: score each glyph by its name, its tags and a few synonyms; the name counts double. */
export function pickGlyph(title, first = '') {
  const words = (t) => (t.toLowerCase().match(/[a-z0-9-]+/g) || []).filter((w) => w.length > 1 && !STOP.has(w));
  const score = {}; let why = {};
  const add = (g, n, w) => { score[g] = (score[g] || 0) + n; if (!why[g]) why[g] = w; };
  for (const [weight, list] of [[2, words(title)], [1, words(first)]]) for (const w of list) {
    if (SYN[w]) add(SYN[w], 3 * weight, w);
    for (const [g, d] of Object.entries(GLYPHS)) {
      if (g === w || g.split('-').includes(w)) add(g, 2 * weight, w);
      else if (d.tags.some((t) => t === w || t.split(' ').includes(w))) add(g, weight, w);
    }
  }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best ? { glyph: best[0], why: why[best[0]] } : { glyph: 'sparkles', why: null };
}
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Seeded Spaces get distinct colours; new ones take one from their id. */
const SEED_TILE = { kitchen: 'clay', taxes: 'slate', japan: 'rose', running: 'teal', books: 'plum', garden: 'olive', car: 'amber', worknotes: 'sage' };
const SEED_EMOJI = { kitchen: '🔨', taxes: '🧾', japan: '🗾', running: '🏃', books: '📚', garden: '🌱' };
const SEED_FACE = { kitchen: '#ef4444', taxes: '#38bdf8', japan: '#ec4899', running: '#22c55e', books: '#8b5cf6', garden: '#84cc16' };
const SEED_SHAPE = { kitchen: 'controller', taxes: 'chat', japan: 'lightbulb', running: 'barbell', books: 'chat', garden: 'sprout' };

/** What a Space's icon would be stored as.
 *  (a) Space.icon = { glyph, color, origin: 'auto' | 'chosen' }; (c) { emoji }.
 *  (d) proposed: Space.icon? = { svg, color, origin: 'auto' | 'chosen', prompt? }. svg is Pip's sanitized drawing; it is
 *      absent while Pip draws or after a failed draw, and the tile shows the monogram. 'chosen' means the user picked a
 *      Lucide glyph instead (then glyph is set too); prompt is what the user asked for in "Describe it…".
 *  Here the choices live in ui.icons (glyph, color) and ui.drawn (which drawing, drawing now, prompt). */
export function iconOf(sp) {
  const s = getState();
  const chosen = (ui.icons || {})[sp.id];
  const first = (s.conversations[sp.id] || []).find((m) => m.role === 'user')?.text || '';
  const auto = pickGlyph(sp.title, first);
  const color = TILES.find((t) => t.id === (SEED_TILE[sp.id] || TILES[hash(sp.id) % TILES.length].id)).hex;
  return {
    glyph: chosen?.glyph || auto.glyph, color: chosen?.color || color, origin: chosen?.glyph ? 'chosen' : 'auto', why: auto.why,
    emoji: chosen?.emoji || SEED_EMOJI[sp.id] || '💬', faceColor: SEED_FACE[sp.id] || COLORS[hash(sp.id) % COLORS.length].hex,
    shape: SEED_SHAPE[sp.id] || 'mug',
    ...drawnFields(sp),
  };
}
function drawnFields(sp) {
  const d = drawnOf(sp);
  return { svg: d.svg, drawState: d.state, prompt: d.prompt, mono: monogram(sp.title) };
}
/** glyph | face | emoji | drawn. A page can default to one (window.BOTTO_ICONS); #icons= overrides it. */
export const iconMode = () => ui.iconMode || hashArg('icons') || (typeof window !== 'undefined' && window.BOTTO_ICONS) || 'glyph';

export function Glyph({ name, size = 16, stroke = 2 }) {
  const g = GLYPHS[name] || GLYPHS.sparkles;
  return html`<svg viewBox="0 0 24 24" width=${size} height=${size} fill="none" stroke="currentColor" stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    ${g.nodes.map(([tag, a]) => html`<${tag} ...${a} />`)}</svg>`;
}

/** A Space's icon at a given size. Main is always the bot's live face. */
export function SpaceIcon({ s, sp, size = 28, mode = iconMode(), still, shape = false }) {
  const a = swActivity(s, sp);
  if (sp.main) return html`<span class="ic ic-face" style=${`--t:${size}px`}><${Face} ...${pipFace(s)} size=${size} activity=${a} still=${still} /></span>`;
  const ic = iconOf(sp);
  if (mode === 'face') return html`<span class="ic ic-face" style=${`--t:${size}px`}><${Face} shape=${shape ? ic.shape : s.bot.shape} color=${ic.faceColor} size=${size} activity=${a} still=${still} /></span>`;
  if (mode === 'emoji') return html`<span class="ic ic-tile ic-emoji" style=${`--t:${size}px`} aria-hidden="true">${ic.emoji}</span>`;
  if (mode === 'drawn' && ic.origin !== 'chosen') return html`<${DrawnTile} ic=${ic} size=${size} />`;
  return html`<span class="ic ic-tile" style=${`--t:${size}px;--c:${ic.color}`} aria-hidden="true"><${Glyph} name=${ic.glyph} size=${Math.round(size * 0.6)} stroke=${size < 26 ? 2.2 : 2} /></span>`;
}

/** Lists (sidebar, panel) take the Space's icon; a ring marks the ones that need you. */
function Lead({ s, sp, size }) {
  const needs = needsYou(s, sp);
  return html`<span class=${'one-lead four-lead' + (needs ? ' ring' : '') + (sp.main ? ' is-face' : '')} style=${`--lead:${size + 8}px`}><${SpaceIcon} s=${s} sp=${sp} size=${size + 2} /></span>`;
}
/** In a Space's header the bot's face stays the hero; the Space's icon sits at its corner as a badge. */
function HeaderBadge({ s, sp }) {
  if (sp.main || iconMode() === 'face') return null;
  return html`<span class="four-badge" aria-hidden="true"><${SpaceIcon} s=${s} sp=${sp} size=${24} still /></span>`;
}

// ---------------------------------------------------------------------------
// The icon picker: "picked for you · Change", glyphs and eight colours (or emoji).

const EMOJI = ['🔨', '🧾', '🗾', '🏃', '📚', '🌱', '🚲', '🍳', '✈️', '🏠', '💼', '🎓', '🐶', '🎁', '💰', '🩺', '🎨', '📷', '🎮', '🧳', '🌍', '⛺️', '🎵', '☕️', '🍷', '🛒', '🧘', '🏋️', '⚽️', '🎬', '📝', '💡'];
export function IconPicker({ s, id, inline = false }) {
  const sp = s.spaces.find((x) => x.id === id); if (!sp) return null;
  const ic = iconOf(sp); const mode = iconMode();
  const set = (patch) => setUI({ icons: { ...(ui.icons || {}), [id]: { ...((ui.icons || {})[id] || {}), ...patch } } });
  const reset = () => { const n = { ...(ui.icons || {}) }; delete n[id]; setUI({ icons: n }); };
  const close = () => setUI({ picker: null });
  const ref = useRef();
  useEffect(() => { if (!inline) (mode === 'drawn' ? ref.current : ref.current?.querySelector('[aria-pressed="true"]'))?.focus(); }, []);
  const body = html`<div class=${'pick' + (inline ? ' inline' : '') + (mode === 'drawn' ? ' dr-pick' : '')} role="dialog" aria-label=${`Icon for ${sp.title}`} ref=${ref} tabIndex=${mode === 'drawn' ? -1 : null}
      onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }}>
    ${mode === 'drawn' ? html`<${DrawnPick} s=${s} sp=${sp} ic=${ic} set=${set} reset=${reset} close=${close} />` : html`
    <div class="pick-head"><${SpaceIcon} s=${s} sp=${sp} size=${40} /><div><b>${sp.title}</b>
      ${mode === 'emoji' ? html`<small>Pick an emoji for this Space</small>`
        : ic.origin === 'auto' ? html`<small>Picked for you${ic.why ? html` from “${ic.why}”` : ''} · <span class="pick-change">Change</span></small>`
        : html`<small>Chosen by you · <button class="link" onClick=${reset}>Use ${s.bot.name}’s pick</button></small>`}</div></div>
    ${mode === 'emoji' ? html`<div class="pick-grid emoji">${EMOJI.map((e) => html`<button aria-pressed=${ic.emoji === e} aria-label=${e} onClick=${() => set({ emoji: e })}>${e}</button>`)}</div>`
      : html`<div class="pick-grid">${Object.keys(GLYPHS).map((g) => html`<button aria-pressed=${ic.glyph === g} aria-label=${g.replace(/-/g, ' ')} title=${g.replace(/-/g, ' ')} onClick=${() => set({ glyph: g, color: ic.color })}><${Glyph} name=${g} size=${18} /></button>`)}</div>
        <div class="pick-colors" role="radiogroup" aria-label="Tile colour">${TILES.map((t) => html`<button role="radio" aria-checked=${ic.color === t.hex} aria-label=${t.id} style=${`--c:${t.hex}`} onClick=${() => set({ glyph: ic.glyph, color: t.hex })}></button>`)}</div>`}
    ${!inline && html`<div class="pick-foot"><button class="pick-done" onClick=${close}>Done</button></div>`}`}
  </div>`;
  return inline ? body : html`<div class="catch" onClick=${close}></div><div class="pick-pop">${body}</div>`;
}

// ---------------------------------------------------------------------------
// Mac and iPad live in five.js (A·5): the morphing rail on the Mac, Apple's sidebarAdaptable shell on iPad.

/** The sidebar toggle, drawn on the icons board's rail. */
const SIDEBAR = html`<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><rect x="2.2" y="3" width="13.6" height="12" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 3.4v11.2" stroke="currentColor" stroke-width="1.6"/></svg>`;

// ---------------------------------------------------------------------------
// iPhone: pages you slide between, a message pill, and a regular tab bar of pinned Spaces.

const MAX_TABS = 5;
const short = (s, sp) => (sp.main ? s.bot.name : sp.title.replace(/\s+\d{4}$/, '').split(/\s+/)[0]);
function swipeSet(s) { const p = pinnedOf(s); const cur = s.spaces.find((x) => x.id === s.selected); return cur && !p.includes(cur) ? [...p, cur] : p; }

function Page({ s, sp, role }) {
  const scroller = useRef(); const isCur = role === 'cur';
  useLayoutEffect(() => { scroller.current?.scrollTo(0, 0); }, [sp?.id, s.step]);
  if (!sp) return html`<section class=${'one-page empty ' + role} aria-hidden="true"></section>`;
  return html`<section class=${'one-page t4-page ' + role} inert=${isCur ? null : true} aria-hidden=${isCur ? null : 'true'} aria-label=${isCur ? sp.title : null}>
    <${OneHeader} s=${s} sp=${sp} phone inert=${!isCur} />
    <main class="ph-scroll ph-room one-scroll" ref=${scroller}><${Messages} s=${s} sp=${sp} /></main>
    <div class="t4-zone">${isCur ? html`<${Composer} s=${s} sp=${sp} autoFocus=${false} pill />` : html`<${FakePill} s=${s} />`}</div>
  </section>`;
}

/** The tab bar: Main's face, then each pinned Space's icon. Past five, the last tab is "More" (the panel). */
export function TabBar({ s, mode, still }) {
  const p = pinnedOf(s);
  const over = p.length > MAX_TABS;
  const tabs = over ? p.slice(0, MAX_TABS - 1) : p;
  const i = tabs.findIndex((x) => s.view === 'space' && x.id === s.selected);
  return html`<nav class="t4-bar" aria-label="Pinned Spaces" style=${`--n:${tabs.length + (over ? 1 : 0)};--ti:${i}`}>
    ${i >= 0 && html`<i class="t4-ind" aria-hidden="true"></i>`}
    ${tabs.map((sp) => { const on = s.view === 'space' && s.selected === sp.id; const needs = needsYou(s, sp);
      return html`<button key=${sp.id} class=${'t4-tab' + (on ? ' on' : '') + (needs ? ' needs' : '')} aria-current=${on ? 'page' : null}
        aria-label=${`${sp.title}${needs ? ', needs you' : ''}`} onClick=${() => { if (!on) swOpen(sp.id); }}>
        <span class="t4-icon"><${SpaceIcon} s=${s} sp=${sp} size=${28} mode=${mode} still=${still} />${needs && html`<i class="t4-dot"></i>`}</span>
        <span class="t4-label">${short(s, sp)}</span></button>`; })}
    ${over && html`<button class="t4-tab" onClick=${openPanel} aria-label=${`More, ${p.length - tabs.length} more pinned`}><span class="t4-icon"><span class="ic ic-tile more" style="--t:28px">${I.more}</span></span><span class="t4-label">More</span></button>`}
  </nav>`;
}

export function FourPhone({ s }) {
  useUI();
  const sp = s.spaces.find((x) => x.id === s.selected);
  const root = useRef(); const stage = useRef(); const track = useRef();
  const X = useRef(0); const P = useRef(ui.panel ? 1 : 0);
  const anim = useRef(null); const panim = useRef(null);
  const g = useRef(null); const suppress = useRef(false); const pending = useRef(false);
  const set = swipeSet(s); const i = set.findIndex((x) => x.id === s.selected);
  const prev = set[i - 1], next = set[i + 1];
  const W = () => stage.current?.clientWidth || 390;
  const PW = () => Math.round(W() * 0.84);
  // The tab indicator follows the slide: --tp is how far (in tabs) the page has travelled.
  const setX = (x) => { X.current = x; if (track.current) track.current.style.transform = `translate3d(calc(-100% - ${GAP}px + ${x}px),0,0)`; root.current?.style.setProperty('--tp', (-x / (W() + GAP)).toFixed(4)); };
  const setP = (p) => { P.current = p; root.current?.style.setProperty('--p', p.toFixed(4)); root.current?.style.setProperty('--pw', `${PW()}px`); };

  useLayoutEffect(() => { anim.current?.(); setX(pending.current ? 0 : ui.peek ? ui.peek * W() : 0); pending.current = false; }, [s.selected, ui.peek]);
  useLayoutEffect(() => { setP(P.current); }, []);
  useLayoutEffect(() => {
    if (g.current?.panel) return;
    const to = ui.panel ? 1 : 0; if (P.current === to) return;
    panim.current?.(); panim.current = spring({ from: P.current * PW(), to: to * PW(), onFrame: (x) => setP(x / PW()) });
  }, [!!ui.panel]);
  useEffect(() => () => { anim.current?.(); panim.current?.(); }, []);

  // Slide: drag the page or the tab bar sideways.
  const slide = {
    onPointerDown(e) {
      if (e.button > 0 || ui.panel || g.current) return;
      anim.current?.(); if (ui.peek) setUI({ peek: 0 });
      g.current = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, base: X.current, axis: null, samples: [] };
    },
    onPointerMove(e) {
      const d = g.current; if (!d || d.panel || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.axis) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { d.axis = 'x'; stage.current.setPointerCapture(e.pointerId); document.activeElement?.blur?.(); root.current.classList.add('sliding'); }
        else if (Math.abs(dy) > 8) { g.current = null; return; } else return;
      }
      let x = d.base + dx; const w = W();
      if ((x < 0 && !next) || (x > 0 && !prev)) x = rubber(x, w);
      setX(x); d.samples.push({ t: e.timeStamp, x }); if (d.samples.length > 12) d.samples.shift();
    },
    onPointerUp(e) { finish(e, false); },
    onPointerCancel(e) { finish(e, true); },
  };
  function finish(e, cancelled) {
    const d = g.current; if (!d || d.panel || e.pointerId !== d.pid) return;
    g.current = null; root.current.classList.remove('sliding');
    if (d.axis !== 'x') return;
    suppress.current = true; setTimeout(() => { suppress.current = false; }, 0);
    const x = X.current, w = W(), v = cancelled ? 0 : velocity(d.samples);
    let to = 0, go = null;
    if (!cancelled && x < 0 && next && (x < -w * 0.3 || v < -450)) { to = -(w + GAP); go = next; }
    else if (!cancelled && x > 0 && prev && (x > w * 0.3 || v > 450)) { to = w + GAP; go = prev; }
    anim.current = spring({ from: x, to, v, onFrame: setX, onDone: () => { if (go) { pending.current = true; markSwipeArrival(); swOpen(go.id, 'sw-swipe'); } } });
  }

  // The side panel from the left edge, as in A·3.
  const onRootDown = (e) => {
    if (e.button > 0 || g.current) return;
    const r = root.current.getBoundingClientRect(); const x = e.clientX - r.left;
    const fromEdge = !ui.panel && x < 22 && !e.target.closest('.t4-zone, .t4-bar');
    const onOpen = ui.panel && (e.target.closest('.one-panel') || e.target.closest('.one-scrim'));
    if (!fromEdge && !onOpen) return;
    panim.current?.();
    g.current = { panel: true, pid: e.pointerId, x0: e.clientX, y0: e.clientY, base: P.current * PW(), axis: null, samples: [] };
  };
  const onRootMove = (e) => {
    const d = g.current; if (!d?.panel || e.pointerId !== d.pid) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.axis) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { d.axis = 'x'; root.current.setPointerCapture(e.pointerId); root.current.classList.add('sliding'); }
      else if (Math.abs(dy) > 8) { g.current = null; return; } else return;
    }
    const pw = PW(); let x = d.base + dx;
    if (x > pw) x = pw + rubber(x - pw, pw); if (x < 0) x = 0;
    setP(x / pw); d.samples.push({ t: e.timeStamp, x }); if (d.samples.length > 12) d.samples.shift();
  };
  const onRootUp = (e) => {
    const d = g.current; if (!d?.panel || e.pointerId !== d.pid) return;
    root.current.classList.remove('sliding');
    if (d.axis !== 'x') { g.current = null; return; }
    const pw = PW(); const x = P.current * pw; const v = velocity(d.samples);
    const open = v > 450 ? true : v < -450 ? false : x > pw * 0.5;
    suppress.current = true; setTimeout(() => { suppress.current = false; }, 0);
    panim.current = spring({ from: x, to: open ? pw : 0, v, onFrame: (y) => setP(y / pw), onDone: () => { g.current = null; } });
    if (open !== !!ui.panel) (open ? openPanel : closePanel)();
    if (reduced()) g.current = null;
  };

  const pageRef = useRef();
  useEnterSlide(pageRef, s, sp);
  if (s.view === 'bot') return null;
  return html`<div class=${'one-phone four-phone' + (ui.panel ? ' open' : '')} ref=${root} onPointerDownCapture=${onRootDown} onPointerMove=${onRootMove} onPointerUp=${onRootUp} onPointerCancel=${onRootUp}
    onClickCapture=${(e) => { if (suppress.current) { e.preventDefault(); e.stopPropagation(); suppress.current = false; } }}>
    <div class="one-stage t4-stage" ref=${stage} inert=${ui.panel ? true : null} ...${slide}>
      <div class="one-track" ref=${track}>
        <${Page} key=${'p-' + (prev?.id || 'none')} s=${s} sp=${prev} role="prev" />
        <div class="one-cur" ref=${pageRef}><${Page} key=${'c-' + sp?.id} s=${s} sp=${sp} role="cur" /></div>
        <${Page} key=${'n-' + (next?.id || 'none')} s=${s} sp=${next} role="next" />
      </div>
      <${TabBar} s=${s} />
      ${SW === 'icons-phone' && html`<${PhoneNote} s=${s} />`}
    </div>
    <div class="one-scrim" onClick=${closePanel} aria-hidden="true"></div>
    <${Panel} s=${s} />
    <p class="sr" role="status">${ui.announce?.msg || ''}</p>
  </div>`;
}

/** Phone board: what the option means, under the header. */
function PhoneNote({ s }) {
  const sp = s.spaces.find((x) => x.id === s.selected); const mode = iconMode(); if (!sp || sp.main) return null;
  const ic = iconOf(sp);
  return html`<div class="t4-note">${mode === 'glyph' ? html`<${SpaceIcon} s=${s} sp=${sp} size=${30} /><span><b>Icon picked for you</b><small>from “${ic.why}” · Tap to change</small></span>`
    : mode === 'face' ? html`<${SpaceIcon} s=${s} sp=${sp} size=${30} /><span><b>${s.bot.name}, in this Space’s colour</b><small>The face is the icon; no badge</small></span>`
    : html`<${SpaceIcon} s=${s} sp=${sp} size=${30} /><span><b>Emoji you picked</b><small>Tap to change</small></span>`}</div>`;
}

// ---------------------------------------------------------------------------
// The Mac icons board: each option on a rail, a tab bar, a header and the sidebar list; then all three side by side.

const OPTS = { 'ic-glyph': 'glyph', 'ic-face': 'face', 'ic-emoji': 'emoji' };
const TITLE = { glyph: '(a) Glyph in a coloured tile, picked by the bot', face: '(b) The bot’s face in a colour per Space', emoji: '(c) An emoji you pick' };
const NOTE = {
  glyph: 'Picked from the Space’s name and first message when it’s made; change it any time. Readable at 24 pt; the face stays Main’s alone.',
  face: 'Hue alone does separate seven Spaces at 24–36 px, but it says nothing about what is inside: you learn that pink means Japan. Red and green, green and lime sit close, and a recoloured face reads as another bot.',
  emoji: 'Distinct and personal, but you have to pick every one, and the colourful emoji compete with the bot’s face and the warm palette.',
};

function BoardHeader({ s, sp, mode }) {
  const props = mode === 'face' && !sp.main ? { shape: s.bot.shape, color: iconOf(sp).faceColor } : pipFace(s);
  return html`<div class="bd-head"><span class="bd-face"><span class="halo"></span><${Face} ...${props} size=${64} activity=${swActivity(s, sp)} still />
    ${mode !== 'face' && !sp.main && html`<span class="four-badge"><${SpaceIcon} s=${s} sp=${sp} size=${24} mode=${mode} still /></span>`}</span>
    <span class="one-name"><b>${sp.title}</b></span></div>`;
}
function BoardRail({ s, mode }) {
  return html`<div class="r4 bd-rail"><span class="r4-side">${SIDEBAR}</span><i class="r4-sep"></i>${pinnedOf(s).map((sp) => html`<span class=${'r4-item' + (sp.id === 'japan' ? ' on' : '') + (needsYou(s, sp) ? ' needs' : '')}>
    <span class="r4-icon"><${SpaceIcon} s=${s} sp=${sp} size=${36} mode=${mode} still /></span>${needsYou(s, sp) && html`<i class="r4-dot"></i>`}</span>`)}</div>`;
}
function BoardList({ s, mode }) {
  return html`<ul class="bd-list">${swOrder(s).map((sp) => html`<li class=${sp.id === 'japan' ? 'on' : ''}><span class=${'one-lead four-lead' + (needsYou(s, sp) ? ' ring' : '')} style="--lead:34px"><${SpaceIcon} s=${s} sp=${sp} size=${26} mode=${mode} still /></span><span>${sp.title}</span>${sp.pinned && html`<i class="bd-pin">${I.pin}</i>`}</li>`)}</ul>`;
}
function BoardTabs({ s, mode }) {
  return html`<div class="bd-phone"><${TabBar} s=${s} mode=${mode} still /><div class="ph-home-ind"><i></i></div></div>`;
}

export function IconsBoard() {
  const [s] = useStore(); useUI();
  const step = ui.board || 'ic-glyph';
  if (step === 'ic-compare') {
    const rows = [['glyph', '(a) Glyph tile', false], ['face', '(b) Face, colour only', false], ['face', '(b′) Face, colour + shape', true], ['emoji', '(c) Emoji', false]];
    const sizes = [['Rail', 36], ['Tab bar', 28], ['Sidebar', 24], ['Small', 18]];
    return html`<main class="board compare"><h1>All three at real sizes</h1>
      <p class="bd-sub">Seven Spaces: Main (always the face), then Kitchen renovation, Taxes 2026, Japan trip, Running plan, Book club, Garden beds.</p>
      <table class="cmp-table"><thead><tr><th></th>${sizes.map(([l, n]) => html`<th>${l} · ${n} px</th>`)}<th>Header</th></tr></thead><tbody>
      ${rows.map(([mode, label, shape]) => html`<tr><th>${label}</th>${sizes.map(([, n]) => html`<td><div class="cmp-row">${swOrder(s).map((sp) => html`<${SpaceIcon} s=${s} sp=${sp} size=${n} mode=${mode} still shape=${shape} />`)}</div></td>`)}
        <td><${BoardHeader} s=${s} sp=${s.spaces.find((x) => x.id === 'japan')} mode=${mode} /></td></tr>`)}
      </tbody></table>
      <p class="bd-verdict"><b>Verdict.</b> (a) holds up down to 18 px: shape and colour both differ, the glyph says what the Space is, and the face stays Main’s. (b) stays apart by hue, but the colours carry no meaning, lean on colour vision, and the shape variant stops reading as one bot. (c) is distinct and personal, but you pick each one, and colour emoji are noisier than the tiles.</p>
    </main>`;
  }
  const mode = OPTS[step] || 'glyph';
  const japan = s.spaces.find((x) => x.id === 'japan'); const kitchen = s.spaces.find((x) => x.id === 'kitchen');
  return html`<main class="board"><h1>${TITLE[mode]}</h1><p class="bd-sub">${NOTE[mode]}</p>
    <div class="bd-grid">
      <section class="bd-card bd-railcard"><h2>Mac rail</h2><${BoardRail} s=${s} mode=${mode} /></section>
      <section class="bd-card"><h2>Header</h2><div class="bd-heads"><${BoardHeader} s=${s} sp=${japan} mode=${mode} /><${BoardHeader} s=${s} sp=${kitchen} mode=${mode} /></div>
        <h2>iPhone tab bar</h2><${BoardTabs} s=${s} mode=${mode} /></section>
      <section class="bd-card"><h2>Sidebar</h2><${BoardList} s=${s} mode=${mode} /></section>
      <section class="bd-card bd-pick"><h2>${mode === 'face' ? 'Colours' : mode === 'emoji' ? 'Picker' : 'Picked for you · Change'}</h2>
        ${mode === 'face' ? html`<div class="bd-faces">${swOrder(s).map((sp) => html`<span><${SpaceIcon} s=${s} sp=${sp} size=${44} mode="face" still /><small>${short(s, sp)}</small></span>`)}</div>
          <p class="bd-sub">The hues stay apart even small. What fails is meaning: nothing ties pink to Japan, and red “?” Kitchen next to green Running is hard for red–green colour blindness.</p>`
          : html`${mode === 'glyph' && html`<div class="bd-new"><span class="one-lead"><${SpaceIcon} s=${s} sp=${{ id: 'x-bike', title: 'Bike repair' }} size=${28} mode="glyph" still /></span><span>Start a Space called “Bike repair”<small>Icon picked for you from “bike”</small></span></div>`}
            <${IconPicker} s=${s} id="japan" inline />`}
      </section>
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------
// Seeds, steps and keys (A·4 boards and A·5 pages)

const STEP_MAP = {
  mac: { 'sw-home': 'r-home', 'sw-space': 'r-space', 'sw-swipe': 'r-space', 'sw-needs': 'r-needs', 'sw-filter': 'r-search', 'sw-create': 'r-search', 'sw-panel': 'r-sidebar' },
  ipad: { 'sw-home': 'i-space', 'sw-space': 'i-space', 'sw-swipe': 'i-space', 'sw-needs': 'i-needs', 'sw-filter': 'i-panel', 'sw-create': 'i-panel', 'sw-panel': 'i-panel' },
  phone: { 'sw-home': 't-main', 'sw-space': 't-space', 'sw-swipe': 't-space', 'sw-needs': 't-needs', 'sw-filter': 't-panel', 'sw-create': 't-panel', 'sw-panel': 't-panel' },
};
const DEFAULT = DRAWN_PAGE ? { dock: 'd-rail', ipad: 'd-rail', tabbar: 'd-tabs' } : { dock: 'r-space', ipad: 'i-space', tabbar: 't-main', icons: 'ic-glyph', 'icons-phone': 'ic-glyph' };
/** On the drawn pages, moving around reports the nearest d- step to the shell. */
const DRAWN_STEP = { 'r-space': 'd-rail', 'i-space': 'd-rail', 'r-sidebar': 'd-sidebar', 'i-panel': 'd-sidebar', 't-main': 'd-tabs', 't-space': 'd-selected' };
/** Steps that show the dark appearance whatever the shell's theme; leaving one gives the theme back. */
let lentTheme;
function stepTheme(step) {
  const root = document.documentElement; const dark = /-dark$/.test(step);
  if (dark && lentTheme === undefined) { lentTheme = root.dataset.theme ?? null; root.dataset.theme = 'dark'; }
  if (!dark && lentTheme !== undefined) { if (lentTheme) root.dataset.theme = lentTheme; else delete root.dataset.theme; lentTheme = undefined; }
}

/** Seed extras: a seventh Space, and Japan and Running pinned so the bar has five. */
function seedWorld4() {
  const s = getState();
  if (!s.spaces.some((x) => x.id === 'garden')) {
    s.spaces.push({ id: 'garden', title: 'Garden beds', status: 'idle', preview: 'Tomatoes go in this weekend; the drip line after.', updated: 'Mon' });
    s.conversations.garden = [
      { id: 'g1', role: 'user', text: 'Plan three raised garden beds: tomatoes, basil and peppers, on a drip line.', at: 'Mon' },
      { id: 'g2', role: 'bot', text: 'Tomatoes go in this weekend; the drip line after. I drew the beds 4×8 with a path between.', at: 'Mon' },
    ];
  }
  for (const id of ['japan', 'running']) { const sp = s.spaces.find((x) => x.id === id); if (sp) sp.pinned = true; }
}

export function fourSeed(step) {
  const kind = SW;
  if (!step || !step.match(/^(r|t|i|ic|d)-/) || (step.startsWith('d-') && !DRAWN_PAGE)) step = DEFAULT[kind];
  act.go(step);
  seedWorld4();
  const iconsHash = hashArg('icons');
  setUI({ field: '', gridFrom: null, hint: null, arrive: null, palette: false, drawer: false, menu: null, sheet: null, renaming: null,
    archivedOpen: false, oneMenu: null, creating: false, peek: 0, panel: false, side: false, sideTransient: false, drag: null, picker: null, icons: {}, drawn: {}, board: null,
    morphHold: null, noHold: false, split: false, more: false, moreEdit: false,
    iconMode: kind === 'icons-phone' ? OPTS[step] || 'glyph' : iconsHash || null, board: kind === 'icons' ? step : null,
    pinOrder: ['kitchen', 'japan', 'taxes', 'running'] });
  if (iconMode() === 'drawn') seedDrawn();
  stepTheme(step);
  resetEnter();
  const open = (id) => act.open(id);
  switch (step) {
    case 'r-space': case 'i-space': case 't-space': open('japan'); break;
    case 'r-sidebar': case 'i-panel': open('japan'); setUI({ side: true }); break;
    case 'r-morph': case 'i-morph': open('japan'); setUI({ side: true, morphHold: +(hashArg('morph') || 0.5) }); break;
    case 'i-drag': open('japan'); setUI({ side: true, drag: { id: 'books', src: 'side', slot: 2, fake: true } }); break;
    case 'i-narrow': open('main'); setUI({ split: true }); break;
    case 't-more': { const st = getState(); for (const id of ['books', 'garden']) { const sp = st.spaces.find((x) => x.id === id); if (sp) sp.pinned = true; }
      setUI({ pinOrder: ['kitchen', 'japan', 'taxes', 'running', 'books', 'garden'], more: true }); open('main'); break; }
    case 'r-home': act.show('home'); break;
    case 'r-drag': open('japan'); setUI({ side: true, drag: { id: 'books', src: 'side', slot: 2, fake: true } }); break;
    case 'r-menu': open('japan'); setUI({ side: true, oneMenu: { id: 'books' } }); break;
    case 'r-search': open('japan'); setUI({ side: true, field: 'Bike repair' }); requestAnimationFrame(() => document.getElementById('one-search')?.focus({ preventScroll: true })); break;
    case 'r-needs': case 'i-needs': case 't-needs': open('kitchen');
      if (PHONE()) setTimeout(() => document.querySelector('.one-page:not([inert]) .req')?.scrollIntoView({ block: 'start' }), 80); break;
    case 't-main': open('main'); break;
    case 't-swipe': open('main'); setUI({ peek: -0.4 }); break;
    case 't-panel': open('main'); setUI({ panel: true }); break;
    case 'ic-glyph': case 'ic-face': case 'ic-emoji': case 'ic-compare': open('japan'); break;
    // (d) Pip-drawn icons: Mac and iPad
    case 'd-rail': case 'd-dark': case 'd-selected': open('japan'); break;
    case 'd-sidebar': case 'd-sidebar-dark': open('japan'); setUI({ side: true }); break;
    case 'd-drawing':
      if (PHONE()) seedJustMade(['kitchen', 'japan', 'worknotes', 'car']);
      else { seedJustMade(['kitchen', 'japan', 'taxes', 'running', 'worknotes', 'car']); setUI({ side: true }); }
      open('car'); break;
    case 'd-picker': open('kitchen'); setUI({ picker: 'kitchen', drawn: { kitchen: { v: 2, seen: 3 } } }); break;
    case 'd-board': open('japan'); setUI({ board: 'd-board' }); break;
    // (d) on iPhone
    case 'd-tabs': case 'd-tabs-dark': open('main'); break;
  }
  act.setStep(step);
}

export function fourInit(p) {
  hooks.lead = ({ s, sp, size }) => html`<${Lead} s=${s} sp=${sp} size=${size} />`;
  hooks.headerBadge = ({ s, sp }) => html`<${HeaderBadge} s=${s} sp=${sp} />`;
  hooks.faceFor = (s, sp) => (iconMode() === 'face' && !sp.main ? { shape: s.bot.shape, color: iconOf(sp).faceColor } : pipFace(s));
  hooks.createLead = (q) => { if (iconMode() === 'drawn') return html`<span class="one-lead four-lead" title="Pip draws its icon when you start it"><span class="ic ic-tile ic-drawn is-drawing" style=${`--t:26px;--c:${TILES[hash(q) % TILES.length].hex}`}><span class="dr-mono">${monogram(q)}</span></span></span>`;
    const g = pickGlyph(q); return html`<span class="one-lead four-lead" title=${`Icon picked for you${g.why ? ` from “${g.why}”` : ''}`}><span class="ic ic-tile" style=${`--t:26px;--c:${TILES[hash(q) % TILES.length].hex}`}><${Glyph} name=${g.glyph} size=${16} /></span></span>`; };
  hooks.createNote = (q) => { if (iconMode() === 'drawn') return html`<small class="four-note">Pip draws its icon from the name and your first message</small>`;
    const g = pickGlyph(q); return html`<small class="four-note">Icon picked for you${g.why ? ` from “${g.why}”` : ''} · change it any time</small>`; };
  hooks.cardIcon = ({ s, sp, size }) => html`<span class=${'swc-face four-card-icon' + (needsYou(s, sp) ? ' ring' : '')}><${SpaceIcon} s=${s} sp=${sp} size=${size} /></span>`;
  hooks.rowMenuExtra = (sp, item) => (sp.main || PHONE() ? null : item('Change icon…', () => setUI({ picker: sp.id })));
  // Each platform reports its own step ids to the shell.
  const kind = SW === 'ipad' ? 'ipad' : PHONE() ? 'phone' : 'mac';
  const raw = act.setStep;
  act.setStep = (id) => {
    let m = STEP_MAP[kind][id] || id;
    const s = getState();
    if (m === 't-space' && s.selected === 'main') m = 't-main';
    if (kind !== 'phone' && ui.side && (m === 'r-space' || m === 'r-home' || m === 'r-needs')) m = ui.field ? 'r-search' : m;
    if (kind !== 'phone' && ui.side && ui.sideTransient && ui.sideTransient !== `${s.view}:${s.selected}`) setUI({ side: false, sideTransient: false }); // you went somewhere
    if (DRAWN_PAGE) m = DRAWN_STEP[m] || m;
    raw(m);
  };
  // (d): a Space you start gets the shimmering monogram while Pip draws its icon.
  const start = act.startSpace;
  act.startSpace = (...a) => { const id = start(...a); if (id && iconMode() === 'drawn') startDrawing(id); return id; };
  if (PHONE()) Object.assign(nav, {
    home() { closePanel(); swOpen('main'); },
    newSpace() { openPanel(); setUI({ creating: true }); requestAnimationFrame(() => document.getElementById('one-search')?.focus()); },
  });
  else Object.assign(nav, {
    newSpace() { openSide(true); setUI({ creating: true }); },
  });
  addEventListener('hashchange', () => { const m = hashArg('icons'); if (m !== (ui.iconMode || null) && SW !== 'icons-phone') setUI({ iconMode: m }); });
}

/** Mac keys: ⌘K opens the sidebar with search focused; ⌃⌘S toggles it; ⌘1–9 follows the rail (switcher.js). */
export function fourKeys(e) {
  const c = e.code;
  if ((e.metaKey || e.ctrlKey) && c === 'KeyK') { e.preventDefault(); openSide(true); return true; }
  if ((e.metaKey || e.ctrlKey) && c === 'KeyN') { e.preventDefault(); openSide(true); setUI({ creating: true }); return true; }
  if (e.ctrlKey && e.metaKey && c === 'KeyS') { e.preventDefault(); ui.side ? closeSide() : openSide(); return true; }
  if (e.key === 'Escape' && ui.drag) { e.preventDefault(); setUI({ drag: null }); return true; }
  if (e.key === 'Escape' && ui.picker) { e.preventDefault(); setUI({ picker: null }); return true; }
  return undefined;
}
