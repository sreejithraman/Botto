// PROTOTYPE ONLY. A · Home, Space switching (W6-D2). Two switchers on one model:
//   'safari' — Home is the grid; in a Space a bar holds the name, swipe to the neighbour, pinch/⌘⇧\ for the grid.
//   'rail'   — an always-visible rail of live bot faces, one per Space; the last chip "All" opens Home (the grid).
// Both share: the stable order (Main Space, pinned, then creation order), live cards, the filter-and-create field,
// and the shortcuts (⌘1–9 / ⌥1–9, ⌃Tab / ⌥Tab / ⌥] ⌥[, ⌘⇧\, ⌘K). Pages set window.BOTTO_SWITCHER before loading.
import { html, useState, useEffect, useLayoutEffect, useRef, act, getState, shelf, Face, STILL } from '../shared/core.js';
import { ui, setUI, nav, I, pipFace, live, greeting, summary, compact, CUE, BUSY, openRequests, NeedCard } from './app.js';
import { oneSeed, oneInit, oneKeys, hooks } from './one.js';
import { fourSeed, fourInit, fourKeys } from './four.js';

// 'sidebar' (Mac) and 'tabs' (iPhone) are A·3, the cohesive pair in ./one.js; they reuse this model.
// 'dock' (Mac), 'ipad', 'tabbar' (iPhone) and the icon boards ('icons', 'icons-phone') are A·4 in ./four.js.
export const SW = (typeof window !== 'undefined' && ['safari', 'rail', 'sidebar', 'tabs', 'dock', 'ipad', 'tabbar', 'icons', 'icons-phone'].includes(window.BOTTO_SWITCHER)) ? window.BOTTO_SWITCHER : null;
export const FOUR = ['dock', 'ipad', 'tabbar', 'icons', 'icons-phone'].includes(SW);
export const ONE = SW === 'sidebar' || SW === 'tabs' || FOUR;
export const SW_STEPS = ['sw-home', 'sw-space', 'sw-swipe', 'sw-grid', 'sw-panel', 'sw-filter', 'sw-create', 'sw-needs', 'sw-pin'];
let platform = 'mac';

export const G = {
  grid: html`<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="9" y="2" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="2" y="9" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="9" y="9" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`,
  left: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  right: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  plus: html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
};

// ---------------------------------------------------------------------------
// Model: stable order and each Space's live state

const SEED_ORDER = ['main', 'kitchen', 'japan', 'running', 'taxes', 'books', 'moving'];
const createdAt = (id) => { const i = SEED_ORDER.indexOf(id); return i >= 0 ? i : 1000 + (parseInt(String(id).replace(/\D/g, ''), 10) || 0); };
const byCreated = (a, b) => createdAt(a.id) - createdAt(b.id);
/** The pinned Spaces in the order you arranged them (drag, ⌥⌘↑↓, or Move up/down); new pins go last. */
const pinRank = (sp) => { const i = (ui.pinOrder || []).indexOf(sp.id); return i < 0 ? 500 + createdAt(sp.id) : i; };
/** Main Space, pinned (in your order), then the order you made them. Needing you never moves anything. */
export function swOrder(s) {
  const liveSpaces = s.spaces.filter((x) => !x.archived);
  return [
    ...liveSpaces.filter((x) => x.main),
    ...liveSpaces.filter((x) => x.pinned && !x.main).sort((a, b) => pinRank(a) - pinRank(b)),
    ...liveSpaces.filter((x) => !x.pinned && !x.main).sort(byCreated),
  ];
}
export const needsYou = (s, sp) => !!(sp.needsYou || openRequests(s, sp.id).length);
/** The bot's state in that Space, drawn on its face. */
export function swActivity(s, sp) {
  if (s.connection !== 'online') return 'offline';
  if (sp.status === 'working') return sp.id === s.selected && BUSY.includes(s.botStatus) ? s.botStatus : 'working';
  if (needsYou(s, sp)) return 'waiting';
  return 'idle';
}
const shortName = (s, sp) => (sp.main ? s.bot.name : sp.title.split(/\s+/)[0]);
export const matchesOf = (s, q) => { const t = q.trim().toLowerCase(); return t ? swOrder(s).filter((x) => x.title.toLowerCase().includes(t)) : swOrder(s); };

// ---------------------------------------------------------------------------
// Moves (each tells the prototype shell which step it is on)

let hintTimer = 0;
function flashHint(id) { clearTimeout(hintTimer); setUI({ hint: { id, k: Date.now() } }); if (!STILL) hintTimer = setTimeout(() => setUI({ hint: null }), 1700); }

export function swOpen(id, step) {
  act.open(id);
  setUI({ drawer: false, field: '', gridFrom: null, menu: null, palette: false, sheet: null, arrive: null });
  const s = getState(); const sp = s.spaces.find((x) => x.id === id);
  act.setStep(step || (sp && needsYou(s, sp) ? 'sw-needs' : 'sw-space'));
  // iPhone arrives at the top of a Space; when it needs you, bring the request card into view.
  if (platform === 'phone' && sp && needsYou(s, sp) && step !== 'sw-swipe') setTimeout(() => document.querySelector('.ph-room:not([inert]) .req')?.scrollIntoView({ block: 'start' }), 60);
}
/** Neighbour in the stable order. ⌃Tab wraps; swipes and arrows stop at the ends. */
export function swMove(dir, { wrap = false } = {}) {
  const s = getState(); if (s.view !== 'space') return;
  const o = swOrder(s); const i = o.findIndex((x) => x.id === s.selected); if (i < 0) return;
  let j = i + dir; if (wrap) j = (j + o.length) % o.length;
  if (j < 0 || j >= o.length) return;
  swOpen(o[j].id, 'sw-swipe'); flashHint(o[j].id);
}
export function swGrid({ focusField = false, step } = {}) {
  const s = getState();
  const from = s.view === 'space' ? s.selected : ui.gridFrom;
  act.show('home');
  setUI({ gridFrom: from || null, drawer: false, hint: null, menu: null, palette: false, sheet: null });
  act.setStep(step || (ui.field ? (matchesOf(getState(), ui.field).length ? 'sw-filter' : 'sw-create') : from ? 'sw-grid' : 'sw-home'));
  // Placed by SwitchHome's layout effect, so a key typed right after ⌘K already lands in the field.
  setUI({ arrive: { from: from || null, field: focusField, k: Date.now() + Math.random() } });
}
export function swSetField(q) {
  setUI({ field: q });
  const s = getState();
  const rest = ONE ? (SW === 'tabs' && ui.panel ? 'sw-panel' : s.view === 'space' ? (needsYou(s, s.spaces.find((x) => x.id === s.selected) || {}) ? 'sw-needs' : 'sw-space') : 'sw-home')
    : ui.gridFrom ? 'sw-grid' : 'sw-home';
  act.setStep(q.trim() ? (matchesOf(s, q).length ? 'sw-filter' : 'sw-create') : rest);
}
export function swCreate(name) {
  const n = name.trim(); if (!n) return;
  const id = act.startSpace('', n);
  if (id) swOpen(id, 'sw-space');
}

// ---------------------------------------------------------------------------
// Seeding the seven steps (after core's act.go, which the shell also triggers)

export function swSeed(step) {
  if (FOUR) return fourSeed(step);
  if (!SW_STEPS.includes(step)) step = 'sw-home';
  if (ONE) return oneSeed(step);
  act.go(step);
  setUI({ field: '', gridFrom: null, hint: null, arrive: null, palette: false, drawer: false, menu: null, sheet: null, renaming: null, archivedOpen: false });
  switch (step) {
    case 'sw-home': act.show('home'); break;
    case 'sw-space': act.open('japan'); break;
    case 'sw-swipe': act.open('japan'); swMove(1); break;
    case 'sw-grid': act.open('running'); swGrid(); break;
    case 'sw-filter': act.open('running'); swGrid(); setUI({ field: 'ja' }); break;
    case 'sw-create': act.open('running'); swGrid(); setUI({ field: 'Garden' }); break;
    case 'sw-needs': act.open('running'); swGrid(); swOpen('kitchen'); break;
  }
  act.setStep(step);
  if (step === 'sw-filter' || step === 'sw-create') setUI({ arrive: { from: ui.gridFrom, field: true, k: Date.now() + Math.random() } });
}
export const swStepFromUrl = (params, hash) => hash.get('step') || hash.get('screen') || params.get('step') || params.get('screen') || (FOUR ? '' : 'sw-home');

/** Point the shared navigation at the switcher (Home is the grid). */
export function swInit(p) {
  platform = p;
  if (!ui.pinOrder) setUI({ pinOrder: ['kitchen', 'taxes'] });
  if (ONE) { if (STILL) document.documentElement.classList.add('sw-still'); oneInit(p); if (FOUR) fourInit(p); return; }
  if (STILL) document.documentElement.classList.add('sw-still');
  Object.assign(nav, {
    home() { swGrid(); },
    space(id) { swOpen(id); },
    newSpace() { swGrid({ focusField: true }); },
    bot() { act.show('bot'); setUI({ drawer: false, sheet: null }); },
  });
}

// ---------------------------------------------------------------------------
// Keyboard (Mac). Chrome keeps ⌘1–9 and ⌃Tab for its own tabs, so ⌥ variants work too.

export function swKeys(e) {
  const s = getState();
  if (!(s.bot.setUp && s.engine === 'ready' && s.providerReady)) return false;
  const c = e.code;
  if (FOUR) { const r = fourKeys(e); if (r !== undefined) return r; }
  if (ONE) { const r = oneKeys(e); if (r !== undefined) return r; }
  if ((e.metaKey || e.altKey) && !e.ctrlKey && !e.shiftKey && /^Digit[1-9]$/.test(c)) {
    const o = swOrder(s); const t = o[+c.slice(5) - 1]; e.preventDefault();
    if (!t) return true;
    const i = o.findIndex((x) => x.id === s.selected);
    if (s.view === 'space' && o.indexOf(t) === i + 1) swMove(1); else swOpen(t.id);
    return true;
  }
  const next = (c === 'Tab' && (e.ctrlKey || e.altKey) && !e.shiftKey) || (e.altKey && c === 'BracketRight') || (e.metaKey && e.shiftKey && c === 'BracketRight');
  const prev = (c === 'Tab' && (e.ctrlKey || e.altKey) && e.shiftKey) || (e.altKey && c === 'BracketLeft') || (e.metaKey && e.shiftKey && c === 'BracketLeft');
  if (next || prev) {
    e.preventDefault();
    if (s.view === 'space') swMove(next ? 1 : -1, { wrap: true });
    else swOpen(ui.gridFrom || swOrder(s)[0].id);
    return true;
  }
  if (c === 'Backslash' && ((e.metaKey && e.shiftKey) || e.altKey)) {
    e.preventDefault();
    if (s.view === 'home' && ui.gridFrom) swOpen(ui.gridFrom); else swGrid();
    return true;
  }
  if ((e.metaKey || e.ctrlKey) && (c === 'KeyK' || c === 'KeyN')) { e.preventDefault(); swGrid({ focusField: true }); return true; }
  if (e.key === 'Escape' && s.view === 'home' && ui.gridFrom && !ui.menu && !s.preview && !ui.palette) { e.preventDefault(); swOpen(ui.gridFrom); return true; }
  return false;
}

/** Trackpad on the Mac: a two-finger horizontal swipe moves to the neighbour; pinch in (ctrl+wheel) shows the grid. */
export function useSwGestures(ref, on) {
  useEffect(() => {
    const el = ref.current; if (!on || !el) return undefined;
    let ax = 0, az = 0, lock = 0, t = 0;
    const h = (e) => {
      const now = Date.now();
      if (e.ctrlKey) { e.preventDefault(); az += e.deltaY; if (az > 40 && now > lock) { lock = now + 700; az = 0; swGrid(); } return; }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault(); ax += e.deltaX; clearTimeout(t); t = setTimeout(() => { ax = 0; }, 220);
        if (Math.abs(ax) > 140 && now > lock) { lock = now + 700; const d = ax > 0 ? 1 : -1; ax = 0; swMove(d); }
      }
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [on]);
}

/** iPhone: pinch in with two fingers anywhere in the Space shows the grid. */
export function usePinchToGrid(ref, on) {
  useEffect(() => {
    const el = ref.current; if (!on || !el) return undefined;
    const pts = new Map(); let start = 0;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const down = (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) start = dist(); };
    const move = (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2 && start && dist() < start * 0.65) { start = 0; pts.clear(); swGrid(); } };
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) start = 0; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, [on]);
}

// ---------------------------------------------------------------------------
// Home = the grid: greeting and face, the field, Needs you, every Space as a live card

function SwField({ s, phone }) {
  const q = ui.field || '';
  const m = q.trim() ? matchesOf(s, q) : [];
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!q.trim()) return; if (m.length) swOpen(m[0].id); else swCreate(q); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector('.swc')?.focus(); }
    else if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); swSetField(''); }
  };
  return html`<div class="sw-field-wrap">
    <div class="sw-field">
      ${I.search}
      <input id="sw-field" type="text" autocomplete="off" spellcheck="false" enterkeyhint="go" value=${q}
        placeholder="Find a Space, or name a new one" aria-label="Find a Space, or name a new one" aria-describedby="sw-field-note"
        aria-keyshortcuts="Meta+K" onInput=${(e) => swSetField(e.target.value)} onKeyDown=${onKey} />
      ${q ? html`<button class="sw-clear" aria-label="Clear" onClick=${() => { swSetField(''); document.getElementById('sw-field')?.focus(); }}>${I.x}</button>`
        : !phone && html`<kbd>⌘K</kbd>`}
    </div>
    <p class="sw-field-note" id="sw-field-note" role="status">${!q.trim() ? '' : m.length
      ? html`${m.length} ${m.length === 1 ? 'Space' : 'Spaces'} · Return opens <b>${m[0].title}</b>`
      : html`No Space called “${q.trim()}” yet. Return starts one.`}</p>
  </div>`;
}

export function SwCard({ s, sp, index, phone }) {
  const a = swActivity(s, sp);
  const needs = needsYou(s, sp);
  const cur = ui.gridFrom === sp.id;
  const cue = a !== 'idle' ? CUE[a] : null;
  return html`<button class=${'swc' + (needs ? ' needs' : '') + (cur ? ' current' : '') + (sp.main ? ' main' : '')} data-sw=${sp.id}
    aria-current=${cur ? 'true' : null} onClick=${() => swOpen(sp.id)}
    aria-label=${`${sp.title}${needs ? ', needs you' : ''}${sp.unread ? ', new' : ''}${cue && !needs ? `, ${cue}` : ''}`}>
    <span class="swc-top">
      ${hooks.cardIcon ? hooks.cardIcon({ s, sp, size: phone ? 36 : 40 }) : html`<span class=${'swc-face' + (needs ? ' ring' : '')}><${Face} ...${pipFace(s)} size=${phone ? 36 : 40} activity=${a} /></span>`}
      ${cur ? html`<span class="swc-now">Open now</span>` : !phone && index < 9 && html`<kbd class="swc-num" aria-hidden="true">⌘${index + 1}</kbd>`}
    </span>
    ${sp.main && html`<span class="swc-kicker">Main Space</span>`}
    <span class="swc-t">${sp.title}</span>
    ${needs ? html`<span class="swc-pre waiting">${I.qbubble}<span>Waiting on you: ${sp.preview}</span></span>`
      : html`<span class="swc-pre">${sp.preview || 'Nothing here yet.'}</span>`}
    <span class="swc-foot">${cue && !needs ? html`<span class="swc-cue">${cue}</span>` : html`<time>${compact(sp.updated)}</time>`}<span class="grow"></span>${sp.pinned && html`<span class="swc-pin" title="Pinned">${I.pin}</span>`}${sp.unread && html`<span class="dot" aria-hidden="true"></span>`}</span>
  </button>`;
}

function SwGrid({ s, phone }) {
  const q = ui.field || '';
  const list = matchesOf(s, q);
  const order = swOrder(s);
  const onKey = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || e.altKey || e.metaKey) return;
    const grid = e.currentTarget; const cards = [...grid.querySelectorAll('.swc')]; const i = cards.indexOf(document.activeElement);
    if (i < 0) return;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const j = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols }[e.key];
    e.preventDefault();
    if (j < 0 && e.key === 'ArrowUp') document.getElementById('sw-field')?.focus();
    else cards[Math.max(0, Math.min(cards.length - 1, j))]?.focus();
  };
  return html`<div class="sw-grid" onKeyDown=${onKey}>
    ${list.map((sp) => html`<${SwCard} key=${sp.id} s=${s} sp=${sp} index=${order.indexOf(sp)} phone=${phone} />`)}
    ${q.trim() && html`<button class=${'swc swc-new' + (list.length ? '' : ' only')} onClick=${() => swCreate(q)}>
      <span class="swc-plus">${G.plus}</span>
      <span class="swc-t">Start a Space called “${q.trim()}”</span>
      <span class="swc-pre">${list.length ? 'Or pick a match.' : `${s.bot.name} will keep everything about it here.`}</span>
      ${!list.length && html`<span class="swc-foot"><kbd>Return</kbd></span>`}
    </button>`}
  </div>`;
}

export function SwitchHome({ s, phone = false }) {
  const sh = shelf(s);
  const q = (ui.field || '').trim();
  const cards = sh.needsYou.flatMap((sp) => { const open = openRequests(s, sp.id); return open.length ? open.map((m) => ({ sp, m })) : [{ sp, m: null }]; });
  const n = swOrder(s).length;
  useLayoutEffect(() => {
    const a = ui.arrive; if (!a) return;
    if (a.from) document.getElementById('sw-grid')?.scrollIntoView({ block: 'start' });
    if (a.field) document.getElementById('sw-field')?.focus({ preventScroll: !!a.from });
    else if (a.from && !phone) document.querySelector(`[data-sw="${a.from}"]`)?.focus({ preventScroll: true });
  }, [ui.arrive?.k]);
  const hero = phone
    ? html`<section class="ph-hero">
        <button class="ph-hero-face" onClick=${nav.bot} aria-label=${`Open ${s.bot.name}’s page`}><span class="halo"></span><${Face} ...${pipFace(s)} size=${88} activity=${sh.needsYou.length ? 'waiting' : 'idle'} ...${live(s)} /></button>
        <div class="bubble hero-bubble"><h1>${greeting()}</h1><p>${summary(s, sh)}</p></div>
      </section>`
    : html`<section class="hero sw-hero" aria-label="Home">
        <div class="hero-pair">
          <button class="hero-face" onClick=${nav.bot} aria-label=${`Open ${s.bot.name}’s page`}><span class="halo"></span><${Face} ...${pipFace(s)} size=${128} activity=${sh.needsYou.length ? 'waiting' : 'idle'} ...${live(s)} /></button>
          <div class="bubble hero-bubble"><h1>${greeting()}</h1><p>${summary(s, sh)}</p></div>
        </div>
      </section>`;
  const inner = html`
    ${hero}
    <${SwField} s=${s} phone=${phone} />
    ${!q && cards.length > 0 && html`<section class="sw-sec" aria-labelledby="sw-needs-h">
      <h2 id="sw-needs-h" class="sec">Needs you <span class="count">${cards.length}</span></h2>
      <div class=${phone ? 'ph-carousel' : 'need-list sw-need-list'}>${cards.map((c) => phone
        ? html`<div class="ph-slide" key=${c.m?.id || c.sp.id}><${NeedCard} s=${s} sp=${c.sp} m=${c.m} /></div>`
        : html`<${NeedCard} key=${c.m?.id || c.sp.id} s=${s} sp=${c.sp} m=${c.m} />`)}</div>
    </section>`}
    <section class="sw-sec sw-grid-sec" id="sw-grid" aria-labelledby="sw-grid-h">
      <div class="sw-grid-head">
        ${q && !matchesOf(s, q).length ? html`<h2 id="sw-grid-h" class="sec">New Space</h2>`
          : html`<h2 id="sw-grid-h" class="sec">${q ? 'Matching Spaces' : 'Spaces'} <span class="count quiet">${q ? matchesOf(s, q).length : n}</span></h2>`}
        ${!phone && !q && html`<span class="hint">${SW === 'rail' ? 'Same order as the rail' : 'Swipe order'} · ⌘1–9 to jump · ⌃Tab for the next</span>`}
      </div>
      <${SwGrid} s=${s} phone=${phone} />
    </section>`;
  return phone
    ? html`<main class="ph-scroll sw-home ph" id="sw-home">${inner}</main>`
    : html`<main class="home scroll sw-home" id="sw-home"><div class="home-in">${inner}</div></main>`;
}

// ---------------------------------------------------------------------------
// Safari-style bar: the Space's name with its neighbours, position, and the grid

function Dots({ s, o, i }) {
  return html`<span class="sw-dots" aria-hidden="true">${o.map((sp, j) => html`<i class=${(j === i ? 'on' : '') + (needsYou(s, sp) ? ' needs' : '')}></i>`)}</span>`;
}

/** Mac: a slim bar above the composer. */
export function SafariBar({ s, sp }) {
  const o = swOrder(s); const i = o.findIndex((x) => x.id === sp.id);
  const prev = o[i - 1], next = o[i + 1];
  return html`<nav class="sw-bar" aria-label="Spaces">
    <button class="sw-nb" disabled=${!prev} onClick=${() => swMove(-1)} title=${prev ? `${prev.title} — previous Space (⌃⇧Tab)` : 'This is the first Space'} aria-label=${prev ? `Previous Space: ${prev.title}` : 'No previous Space'}>${G.left}<span>${prev ? prev.title : ''}</span></button>
    <span class=${'sw-pos' + (ui.hint?.id === sp.id ? ' moved' : '')} role="status"><${Dots} s=${s} o=${o} i=${i} /><span>${i + 1} of ${o.length}</span></span>
    <button class="sw-nb next" disabled=${!next} onClick=${() => swMove(1)} title=${next ? `${next.title} — next Space (⌃Tab)` : 'This is the last Space'} aria-label=${next ? `Next Space: ${next.title}` : 'No next Space'}><span>${next ? next.title : ''}</span>${G.right}</button>
    <button class="sw-spaces" onClick=${() => swGrid()} title="Show every Space (⌘⇧\\)" aria-keyshortcuts="Meta+Shift+Backslash">${G.grid}<span>Spaces</span></button>
  </nav>`;
}

/** iPhone: the bottom bar's name row. Drag it sideways to the neighbour, which peeks in; release past a third to move. */
export function PhoneSafariBar({ s, sp, files = 0 }) {
  const o = swOrder(s); const i = o.findIndex((x) => x.id === sp.id);
  const prev = o[i - 1], next = o[i + 1];
  const [dx, setDx] = useState(0);
  const drag = useRef(null);
  const width = useRef(320);
  const down = (e) => {
    drag.current = { x: e.clientX, y: e.clientY, on: false };
    width.current = e.currentTarget.getBoundingClientRect().width;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const x = e.clientX - d.x;
    if (!d.on && Math.abs(x) < 6) return;
    d.on = true;
    setDx((x > 0 && !prev) || (x < 0 && !next) ? x / 4 : x);
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    const x = dx; setDx(0);
    if (!d?.on) { nav.bot(); return; }
    const edge = width.current / 3;
    if (x < -edge && next) swMove(1); else if (x > edge && prev) swMove(-1);
  };
  const slot = (x, cls) => x ? html`<div class=${'sw-ph-slot ' + cls} aria-hidden=${cls !== 'cur' ? 'true' : null}>
      <${Face} ...${pipFace(s)} size=${cls === 'cur' ? 44 : 40} activity=${swActivity(s, x)} still=${cls !== 'cur'} ...${cls === 'cur' ? live(s) : {}} />
      <span class="sw-ph-t"><b>${x.title}</b><small>${CUE[swActivity(s, x)] || (needsYou(s, x) ? CUE.waiting : `${o.indexOf(x) + 1} of ${o.length}`)}</small></span>
      ${needsYou(s, x) && cls !== 'cur' && html`<i class="sw-ph-need"></i>`}
    </div>` : html`<div class=${'sw-ph-slot empty ' + cls}></div>`;
  return html`<div class="sw-ph-bar">
    <div class="sw-ph-name">
      <div class="sw-ph-swipe" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}
        role="group" aria-roledescription="Space switcher" aria-label=${`${sp.title}, ${i + 1} of ${o.length}. Swipe left or right for the next Space.`}>
        <div class=${'sw-ph-track' + (dx ? ' dragging' : '')} style=${`transform:translateX(calc(48px - 100% + ${dx}px))`}>
          ${slot(prev, 'prev')}${slot(sp, 'cur')}${slot(next, 'next')}
        </div>
      </div>
      ${files > 0 && html`<button class="ph-round sw-ph-files" aria-label=${`Files in this Space, ${files}`} onClick=${() => setUI({ sheet: 'files' })}>${I.file}<span>${files}</span></button>`}
      <button class="ph-round sw-ph-grid" onClick=${() => swGrid()} aria-label="Show every Space">${G.grid}</button>
    </div>
    <div class=${'sw-ph-pos' + (ui.hint?.id === sp.id ? ' moved' : '')} role="status"><${Dots} s=${s} o=${o} i=${i} /><span>${i + 1} of ${o.length}</span></div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Live rail: one face per Space, always in view; the last chip opens Home

export function Rail({ s, phone = false }) {
  const o = swOrder(s);
  const home = s.view === 'home';
  const curIdx = o.findIndex((x) => x.id === s.selected);
  const ref = useRef();
  useEffect(() => {
    if (!phone) return;
    const el = ref.current?.querySelector('[aria-current="page"]');
    el?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [s.selected, s.view]);
  const go = (sp, j) => { if (!home && s.view === 'space' && j === curIdx + 1) swMove(1); else if (!(s.view === 'space' && sp.id === s.selected)) swOpen(sp.id); };
  const onKey = (e) => {
    const keys = phone ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (!keys.includes(e.key) || e.altKey || e.metaKey) return;
    const items = [...ref.current.querySelectorAll('.rail-item')]; const i = items.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); items[Math.max(0, Math.min(items.length - 1, i + (e.key === keys[1] ? 1 : -1)))].focus();
  };
  return html`<nav class=${'rail ' + (phone ? 'rail-ph' : 'rail-mac')} aria-label="Spaces" ref=${ref} onKeyDown=${onKey}>
    ${o.map((sp, j) => {
      const a = swActivity(s, sp); const needs = needsYou(s, sp); const cur = s.view === 'space' && sp.id === s.selected;
      return html`<button key=${sp.id} class=${'rail-item' + (cur ? ' on' : '') + (needs ? ' needs' : '') + (cur && ui.hint?.id === sp.id ? ' moved' : '')} data-rail=${sp.id} onClick=${() => go(sp, j)}
        aria-current=${cur ? 'page' : null} aria-label=${`${sp.title}${needs ? ', needs you' : ''}${sp.unread ? ', new' : ''}${a !== 'idle' && !needs ? `, ${CUE[a]}` : ''}${!phone && j < 9 ? `, Command ${j + 1}` : ''}`}>
        <span class=${'rail-face' + (needs ? ' ring' : '')}><${Face} ...${pipFace(s)} size=${phone ? 34 : 32} activity=${a} />${sp.unread && !needs && html`<i class="rail-dot"></i>`}</span>
        <span class="rail-name">${shortName(s, sp)}</span>
        ${!phone && html`<span class="rail-tip" aria-hidden="true"><b>${sp.title}</b>${needs ? html`<span class="w">Needs you</span>` : a !== 'idle' ? html`<span>${CUE[a]}</span>` : null}<kbd>${j < 9 ? `⌘${j + 1}` : ''}</kbd></span>`}
      </button>`;
    })}
    <button class=${'rail-item rail-all' + (home ? ' on' : '')} onClick=${() => swGrid()} aria-current=${home ? 'page' : null} aria-label="All Spaces, Home">
      <span class="rail-face rail-all-face">${G.grid}</span><span class="rail-name">All</span>
      ${!phone && html`<span class="rail-tip" aria-hidden="true"><b>All Spaces</b><kbd>⌘⇧\\</kbd></span>`}
    </button>
  </nav>`;
}
