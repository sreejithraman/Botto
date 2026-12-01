// PROTOTYPE ONLY. A·5 (W6-D6).
//   Mac ('dock') and iPad ('ipad'): one surface. A floating rail centred on the left edge widens in place into the
//   sidebar: each pin glides into its Pinned row, the rest of the sidebar rises in, the rail's corners and shadow ease
//   into the docked sidebar's. Collapsing runs the same path back. Reduced motion crossfades; still=1 jumps.
//   The iPad uses the same surface at touch sizes (every target 44 pt or more) under a status bar: the sidebar pushes
//   the content in landscape and overlays it below 1000 pt; under 600 pt (Slide Over, narrow Split View) it falls
//   back to the iPhone's bottom tabs. Pinning is ours: drag, or Pin in the row's menu (long-press on touch).
//   iPhone ('tabbar'): a native-style tab bar (iOS 26 Liquid Glass TabView). No sliding between tabs.
import { html, useState, useEffect, useLayoutEffect, useRef, act, getState, Face, STILL } from '../shared/core.js';
import { ui, setUI, useUI, nav, I, CUE, pipFace, Composer, openRequests } from './app.js';
import { SW, swOrder, needsYou, swActivity, swOpen, swSetField, matchesOf, swCreate } from './switcher.js';
import {
  spring, reduced, pinnedOf, dropPin, movePin, togglePin, SpaceList, Footer, OneCorner, OneHeader, RowMenu, Messages, Panel,
  openPanel, closePanel, rubber, velocity, SearchField, startCreating,
} from './one.js';
import { SpaceIcon, Glyph, IconPicker, iconOf, iconMode } from './four.js';
import { TabDrawn } from './drawn.js';

const hashArg = (k) => new URLSearchParams(location.hash.slice(1)).get(k);
/** still=1 means no motion at all; Reduce Motion alone (which face.js also folds into STILL) gets the crossfade. */
const STILL_PARAM = new URLSearchParams(location.search).has('still') || /(^#|&)still=1/.test(location.hash);
const clamp = (x) => Math.max(0, Math.min(1, x));
const short = (s, sp) => (sp.main ? s.bot.name : sp.title.replace(/\s+\d{4}$/, '').split(/\s+/)[0]);
const DIM = { icon: 36, rail: 56, x: 12, side: 272, radius: 28 };
/** iPad: the same surface, sized for touch. Rail items 52 pt, rows 48 pt, a wider sidebar. */
const DIM_IPAD = { icon: 40, rail: 64, x: 12, side: 320, radius: 32 };
const isIpad = () => SW === 'ipad'; // read late: switcher.js and this module import each other
const SIDEBAR = html`<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><rect x="2.2" y="3" width="13.6" height="12" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 3.4v11.2" stroke="currentColor" stroke-width="1.6"/></svg>`;

// ---------------------------------------------------------------------------
// Opening and closing. ⌘K opens for one pick (a pick collapses it again); the button and ⌃⌘S open it to stay.

function moveFocus(sel) {
  const a = document.activeElement;
  if (a && a !== document.body && a.closest('.five-rail, .five-side')) requestAnimationFrame(() => document.querySelector(sel)?.focus());
}
export function openSide(focusSearch = false) {
  const s = getState();
  setUI({ side: true, morphHold: null, noHold: true, sideTransient: ui.side ? ui.sideTransient : focusSearch ? `${s.view}:${s.selected}` : false });
  act.setStep(SW === 'ipad' ? 'i-panel' : ui.field ? 'r-search' : 'r-sidebar');
  if (focusSearch) requestAnimationFrame(() => { const f = document.getElementById('one-search'); f?.focus(); f?.select(); });
  else moveFocus('.five-toggle');
}
export function closeSide() {
  moveFocus('.r4-side');
  setUI({ side: false, sideTransient: false, field: '', creating: false, morphHold: null, noHold: true });
  act.setStep(viewStep(getState()));
}
function viewStep(s) {
  const sp = s.spaces.find((x) => x.id === s.selected);
  if (SW === 'ipad') return s.view === 'space' && sp && needsYou(s, sp) ? 'i-needs' : 'i-space';
  if (s.view !== 'space') return 'r-home';
  return sp && needsYou(s, sp) ? 'r-needs' : 'r-space';
}
/** A still of the morph: r-morph / i-morph, or #morph=0.5 on any Mac or iPad step. */
function holdOf() {
  if (ui.noHold) return null;
  if (ui.morphHold != null) return ui.morphHold;
  const h = hashArg('morph');
  return h != null && h !== '' && !isNaN(+h) ? clamp(+h) : null;
}

// ---------------------------------------------------------------------------
// The rail (collapsed state of the surface)

function Rail({ s, dim, open }) {
  const u = useUI();
  const all = pinnedOf(s); const d = u.drag;
  const list = d?.src === 'rail' ? all.filter((x) => x.id !== d.id) : all;
  const items = [...list];
  if (d && d.slot != null && !open) items.splice(Math.min(items.length, d.slot + 1), 0, { slot: true });
  const order = swOrder(s);
  const onKey = (e) => {
    const btns = [...e.currentTarget.querySelectorAll('.r4-side, .r4-item')]; const i = btns.indexOf(document.activeElement); if (i < 0) return;
    const id = btns[i].dataset.pin;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (e.altKey && e.metaKey) { if (id && movePin(id, e.key === 'ArrowUp' ? -1 : 1)) requestAnimationFrame(() => document.querySelector(`.r4-item[data-pin="${id}"]`)?.focus()); return; }
      btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
    }
    if (id && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); setUI({ oneMenu: { id, sel: `.r4-item[data-pin="${id}"]` } }); }
  };
  return html`<nav class=${'r4 five-rail' + (d?.slot != null && !open ? ' dropping' : '')} aria-label="Pinned Spaces" onKeyDown=${onKey}
    inert=${open ? true : null} aria-hidden=${open ? 'true' : null}>
    <button class="r4-side" aria-expanded="false" aria-label="Show sidebar" title="Show sidebar (⌃⌘S)" onClick=${() => openSide()}>${SIDEBAR}</button>
    <i class="r4-sep" aria-hidden="true"></i>
    ${items.map((sp) => {
      if (sp.slot) return html`<i class="r4-slot" key="slot" aria-hidden="true"></i>`;
      const on = s.view === 'space' && s.selected === sp.id; const needs = needsYou(s, sp); const n = order.indexOf(sp) + 1;
      return html`<button key=${sp.id} class=${'r4-item' + (on ? ' on' : '') + (needs ? ' needs' : '')} data-pin=${sp.id} aria-current=${on ? 'page' : null}
        aria-label=${`${sp.title}${sp.main ? ', Main Space' : ''}${needs ? ', needs you' : ''}${n < 10 ? `, Command ${n}` : ''}`}
        onClick=${() => { if (!on) swOpen(sp.id); }} onContextMenu=${(e) => { e.preventDefault(); setUI({ oneMenu: { id: sp.id, x: e.clientX, y: e.clientY, sel: `.r4-item[data-pin="${sp.id}"]` } }); }}>
        <span class="r4-icon"><${SpaceIcon} s=${s} sp=${sp} size=${dim.icon} /></span>
        ${needs && html`<i class="r4-dot" aria-hidden="true"></i>`}
        <span class="r4-tip" aria-hidden="true"><b>${sp.title}</b>${needs ? html`<span class="w">Needs you</span>` : swActivity(s, sp) !== 'idle' ? html`<span>${CUE[swActivity(s, sp)]}</span>` : null}${n < 10 && html`<kbd>⌘${n}</kbd>`}</span>
      </button>`;
    })}
  </nav>`;
}

/** The shared elements: one copy of each pin's icon (and the toggle) that travels between rail and row while morphing. */
function Flyers({ s, dim }) {
  return html`<div class="five-fly" aria-hidden="true">
    <span class="fly fly-tg" data-fly="toggle">${SIDEBAR}</span>
    ${pinnedOf(s).map((sp) => html`<span class="fly" key=${sp.id} data-fly=${sp.id} style=${`width:${dim.icon}px;height:${dim.icon}px`}><${SpaceIcon} s=${s} sp=${sp} size=${dim.icon} still /></span>`)}
  </div>`;
}

/** The lifted row while you drag, and where it will land: a slot in the rail, or a line in the Pinned group. */
function DragGhost({ s }) {
  const d = ui.drag; const sp = s.spaces.find((x) => x.id === d?.id);
  const ref = useRef(); const line = useRef();
  useLayoutEffect(() => {
    if (!d?.fake || !ref.current) return; // a still: compute the drop line, sit the lifted row just under it
    const l = dropLine(d.slot, d.id);
    if (l && line.current) { Object.assign(line.current.style, { left: `${l.x}px`, top: `${l.y}px`, width: `${l.w}px`, display: 'block' }); ref.current.style.left = `${l.x + 70}px`; ref.current.style.top = `${l.y - 8}px`; }
  });
  if (!sp) return null;
  const l = !d.fake && d.line;
  return html`<i class="five-line" ref=${line} aria-hidden="true" style=${l ? `left:${l.x}px;top:${l.y}px;width:${l.w}px;display:block` : ''}></i>
    <div class="drag-ghost" ref=${ref} style=${d.fake ? '' : `left:${d.x - 22}px;top:${d.y - 22}px`} aria-hidden="true">
    <${SpaceIcon} s=${s} sp=${sp} size=${28} still /><b>${sp.title}</b>${d.slot != null && html`<span>Pin here</span>`}</div>`;
}
function pinnedLis(id) {
  const ul = document.querySelector('.five-side .one-pinned'); if (!ul) return [null, []];
  return [ul, [...ul.children].filter((li) => !li.querySelector('[data-row="main"]') && !li.querySelector(`[data-row="${id}"]`))];
}
function dropLine(slot, id) {
  const [ul, lis] = pinnedLis(id); if (!ul || slot == null) return null;
  const r = ul.getBoundingClientRect();
  const y = slot < lis.length ? lis[slot].getBoundingClientRect().top : (lis.at(-1) || ul.firstElementChild).getBoundingClientRect().bottom;
  return { x: r.left + 12, y: y - 1.5, w: r.width - 24 };
}

export function IpadStatus() {
  return html`<div class="ipad-status" aria-hidden="true"><span>9:41  Tue Dec 1</span><span class="grow"></span>
    <svg viewBox="0 0 16 12" width="15" height="11"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.4 10.4 0 0 0 8 .5 10.4 10.4 0 0 0 .6 3.5l1.2 1.2A8.7 8.7 0 0 1 8 2.2Zm0 3.4c1.5 0 2.8.6 3.8 1.5L13 5.9A7 7 0 0 0 8 3.9a7 7 0 0 0-5 2l1.2 1.2c1-.9 2.3-1.5 3.8-1.5Zm0 3.4c.6 0 1.1.2 1.5.6L8 11.2 6.5 9.6c.4-.4.9-.6 1.5-.6Z" fill="currentColor"/></svg>
    <span>100%</span><svg viewBox="0 0 27 13" width="25" height="12"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.2" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" fill="currentColor" opacity=".45"/></svg></div>`;
}

// ---------------------------------------------------------------------------
// The surface

/** The morph driver both surfaces share: one.js's spring on a 0–1 progress, a still for #morph=, instant for still=1,
 *  and nothing for reduced motion (the CSS crossfade on .xfade carries it). Interruptions start from the live value. */
function useMorph(open, hold, root, measure, apply, clear) {
  const P = useRef(open ? 1 : 0); const M = useRef(false); const stop = useRef(null);
  const setMorph = (on) => { M.current = on; root.current?.classList.toggle('morphing', on); if (!on) clear(); };
  useLayoutEffect(() => {
    const T = open ? 1 : 0;
    if (hold != null) { stop.current?.(); measure(); setMorph(true); P.current = hold; apply(hold); return; }
    if (!M.current && P.current === T) return;
    stop.current?.(); stop.current = null;
    if (STILL || reduced()) { P.current = T; setMorph(false); return; }
    if (!M.current) measure();
    setMorph(true);
    stop.current = spring({ from: P.current * 100, to: T * 100, onFrame: (x) => { P.current = x / 100; apply(x / 100); }, onDone: () => { stop.current = null; P.current = T; setMorph(false); } });
  }, [open, hold]);
  useEffect(() => () => stop.current?.(), []);
  // A still waits for Allo: rows move when the font arrives, so measure again.
  useEffect(() => { document.fonts.ready.then(() => { if (holdOf() != null && root.current) { measure(); apply(P.current); } }); }, [hold]);
  return M;
}
/** Measure the resting layouts: take the morph off for a moment (no paint happens in between). */
function lift(r) { const on = r.classList.contains('morphing'); r.classList.remove('morphing'); return () => { if (on) r.classList.add('morphing'); }; }
const rectIn = (el, R) => { const q = el.getBoundingClientRect(); return { x: q.left - R.left, y: q.top - R.top, w: q.width, h: q.height }; };
const lerp = (a, b, p) => a + (b - a) * p;
function setVars(r, p) {
  const c = clamp(p);
  r.style.setProperty('--p', c.toFixed(4)); r.style.setProperty('--q', clamp((c - 0.75) / 0.25).toFixed(4)); r.style.setProperty('--r', clamp(1 - c / 0.45).toFixed(4));
}

export function MorphMac({ s, where, body, children }) {
  const IPAD = isIpad(); const u = useUI(); const dim = IPAD ? DIM_IPAD : DIM;
  const root = useRef(), side = useRef(), rail = useRef(), pane = useRef(), skin = useRef(), fly = useRef(); const geo = useRef(null);
  const pend = useRef(null); const suppress = useRef(false); const press = useRef(null); const edge = useRef(null);
  const [w, setW] = useState(innerWidth);
  useEffect(() => { const f = () => setW(innerWidth); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  // A narrow window gives the rail its own column so it never sits on the content; a wide one keeps the column centred.
  // The iPad always keeps the column: a finger needs the rail clear of the content under it.
  const reserve = IPAD || w < 1100 ? dim.rail + dim.x * 2 : 0;
  const overlay = IPAD && w < 1000; // iPad portrait and narrower: the sidebar floats over the content, with a scrim
  const compact = IPAD && (u.split || w < 600);
  const need = s.spaces.filter((x) => !x.archived && needsYou(s, x)).length;
  const hold = holdOf();
  const xfade = !STILL_PARAM && reduced();

  function measure() {
    if (!root.current) return;
    const R = root.current.getBoundingClientRect(); const fly = [];
    const was = lift(root.current);
    root.current.querySelectorAll('.five-fly [data-fly]').forEach((el) => {
      const id = el.dataset.fly;
      const a = id === 'toggle' ? rail.current.querySelector('.r4-side') : rail.current.querySelector(`[data-pin="${id}"] .ic`);
      const b = id === 'toggle' ? side.current.querySelector('.five-toggle') : side.current.querySelector(`.one-pinned [data-row="${id}"] .ic`);
      if (a && b) { const A = rectIn(a, R), B = rectIn(b, R); if (id === 'toggle') Object.assign(el.style, { width: `${A.w}px`, height: `${A.h}px` }); fly.push({ el, a: A, b: B, row: id === 'toggle' ? null : b.closest('.one-row') }); }
    });
    geo.current = { rail: rectIn(rail.current.firstElementChild, R), side: rectIn(side.current, R), fly, W: R.width, H: R.height };
    was();
  }
  function apply(p) {
    const r = root.current, g = geo.current; if (!r || !g) return;
    setVars(r, p);
    const L = (a, b) => lerp(a, b, p);
    const k = { x: L(g.rail.x, g.side.x), y: L(g.rail.y, g.side.y), w: L(g.rail.w, g.side.w), h: L(g.rail.h, g.side.h), r: dim.radius }; // the radius never changes: a rounded rail widens into a rounded panel
    Object.assign(skin.current.style, { left: `${k.x}px`, top: `${k.y}px`, width: `${k.w}px`, height: `${k.h}px`, borderRadius: `${k.r}px` });
    // Everything that moves stays inside the surface: the sidebar's content and the flying icons are clipped to it.
    const inset = (ox, oy, ow, oh) => `inset(${Math.max(0, k.y - oy)}px ${Math.max(0, ox + ow - k.x - k.w)}px ${Math.max(0, oy + oh - k.y - k.h)}px ${Math.max(0, k.x - ox)}px round ${k.r}px)`;
    side.current.style.clipPath = inset(g.side.x, g.side.y, g.side.w, g.side.h);
    // The rest of the panel (Home, section labels, the selection, the foot) appears only once the surface is wide
    // enough to hold it whole, so no background is ever cut square by the moving edge. They all sit 10 pt in.
    r.style.setProperty('--q', clamp((k.x + k.w - (g.side.x + g.side.w - 10)) / 10).toFixed(4));
    fly.current.style.clipPath = inset(0, 0, g.W, g.H);
    for (const f of g.fly) {
      f.el.style.transform = `translate3d(${L(f.a.x, f.b.x)}px,${L(f.a.y, f.b.y)}px,0) scale(${L(1, f.b.w / f.a.w)})`;
      // The row's label rides beside its icon, so name and icon arrive together.
      // It also keeps clear of the icon while the icon is still larger than its row size.
      if (f.row) {
        const st = f.row.style; st.setProperty('--dx', `${L(f.a.x, f.b.x) - f.b.x}px`); st.setProperty('--dy', `${L(f.a.y, f.b.y) - f.b.y}px`);
        st.setProperty('--ex', `${L(f.a.w, f.b.w) - f.b.w}px`); st.setProperty('--ey', `${(L(f.a.h, f.b.h) - f.b.h) / 2}px`);
      }
    }
    pane.current.style.left = `${overlay ? reserve : Math.max(reserve, L(reserve, dim.side + dim.x * 2))}px`;
  }
  const M = useMorph(u.side, hold, root, measure, apply, () => {
    if (pane.current) pane.current.style.left = '';
    if (side.current) side.current.style.clipPath = ''; if (fly.current) fly.current.style.clipPath = '';
    for (const f of geo.current?.fly || []) for (const k of ['--dx', '--dy', '--ex', '--ey']) f.row?.style.removeProperty(k);
  });

  // Drag a row (or a rail icon, or a Home card) to pin it: into the Pinned group when open, onto the rail when collapsed.
  const slotAt = (x, y, id) => {
    if (ui.side) {
      const [ul, lis] = pinnedLis(id); if (!ul) return null; const r = ul.getBoundingClientRect();
      if (x > r.right + 40 || y < r.top - 20 || y > r.bottom + 24) return null;
      const i = lis.findIndex((li) => { const q = li.getBoundingClientRect(); return y < q.top + q.height / 2; });
      return i < 0 ? lis.length : i;
    }
    const r = rail.current.firstElementChild.getBoundingClientRect();
    if (x < r.left - 36 || x > r.right + 70 || y < r.top - 24 || y > r.bottom + 40) return null;
    const pins = [...rail.current.querySelectorAll('.r4-item')].filter((b) => !b.matches('[data-pin="main"]'));
    const i = pins.findIndex((b) => { const q = b.getBoundingClientRect(); return y < q.top + q.height / 2; });
    return i < 0 ? pins.length : i;
  };
  const endPress = () => { clearTimeout(press.current); press.current = null; };
  const onDown = (e) => {
    if (e.button !== 0) return;
    // iPad: a swipe in from the left edge opens the sidebar.
    if (IPAD && !ui.side && e.target.closest('.five-edge')) { edge.current = { x0: e.clientX, y0: e.clientY, pid: e.pointerId }; return; }
    const row = e.target.closest('.five-side .one-row[data-row], .five-rail .r4-item[data-pin], .swc[data-sw]');
    const id = row?.dataset.row || row?.dataset.pin || row?.dataset.sw;
    if (!id) return;
    // Touch: holding still on a row or a rail icon opens its menu (Pin / Unpin), as a long-press does on iPadOS.
    if (e.pointerType === 'touch' && !row.dataset.sw) {
      endPress();
      press.current = setTimeout(() => {
        press.current = null; pend.current = null; suppress.current = true; setTimeout(() => { suppress.current = false; }, 400);
        const q = row.getBoundingClientRect();
        setUI({ oneMenu: { id, x: q.right + 8, y: q.top, sel: row.dataset.pin ? `.r4-item[data-pin="${id}"]` : null } });
      }, 480);
    }
    if (id === 'main') return;
    pend.current = { id, x0: e.clientX, y0: e.clientY, src: row.dataset.pin ? 'rail' : row.dataset.sw ? 'card' : 'side', pid: e.pointerId, touch: e.pointerType === 'touch', on: false };
  };
  const onMove = (e) => {
    const g = edge.current;
    if (g && e.pointerId === g.pid) {
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (dx > 24 && dx > Math.abs(dy) * 1.5) { edge.current = null; openSide(); } else if (Math.abs(dy) > 30) edge.current = null;
      return;
    }
    const p = pend.current; if (!p || e.pointerId !== p.pid) return;
    if (!p.on) {
      const dx = e.clientX - p.x0, dy = e.clientY - p.y0;
      if (Math.hypot(dx, dy) < 6) return;
      endPress();
      // A finger moving mostly up or down in the sidebar is scrolling it, not dragging a row.
      if (p.touch && p.src !== 'rail' && Math.abs(dy) > Math.abs(dx)) { pend.current = null; return; }
      p.on = true; root.current.setPointerCapture(e.pointerId); root.current.classList.add('dragging');
    }
    const slot = slotAt(e.clientX, e.clientY, p.id);
    setUI({ drag: { id: p.id, src: p.src, x: e.clientX, y: e.clientY, slot, line: ui.side && slot != null ? dropLine(slot, p.id) : null } });
  };
  const onUp = (e) => {
    endPress(); edge.current = null;
    const p = pend.current; pend.current = null; if (!p || !p.on) return;
    root.current.classList.remove('dragging'); suppress.current = true; setTimeout(() => { suppress.current = false; }, 0);
    const slot = ui.drag?.slot; setUI({ drag: null });
    const sp = getState().spaces.find((x) => x.id === p.id);
    if (slot == null) {
      if (p.src === 'rail') togglePin(p.id); // drag out of the rail to unpin
      else if (p.src === 'side' && sp?.pinned) { const o = side.current.querySelector('.one-others')?.getBoundingClientRect(); if (o && e.clientY > o.top - 8) togglePin(p.id); }
      return;
    }
    const ids = pinnedOf(getState()).filter((x) => !x.main && x.id !== p.id).map((x) => x.id);
    dropPin(p.id, ids[slot] || null, true);
  };

  if (compact) return html`<${IpadSplit} s=${s} />`;
  const open = u.side;
  const cls = 'win sw sw-four five-mac' + (IPAD ? ' five-ipad' : '') + (overlay ? ' overlay' : '') + (open ? ' open' : '') + (xfade ? ' xfade' : '') + (M.current ? ' morphing' : '');
  return html`<div ref=${root} class=${cls}
    style=${`--halo:color-mix(in srgb,${s.bot.color} 26%,transparent);--sbw:${dim.side}px;--reserve:${reserve}px;--rail-w:${dim.rail}px;--rail-x:${dim.x}px;--surface-r:${dim.radius}px`}
    onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp}
    onPointerCancel=${() => { endPress(); edge.current = null; pend.current = null; setUI({ drag: null }); root.current?.classList.remove('dragging'); }}
    onDragStartCapture=${(e) => e.preventDefault()}
    onClickCapture=${(e) => { if (suppress.current) { e.preventDefault(); e.stopPropagation(); suppress.current = false; } }}>
    ${IPAD ? html`<${IpadStatus} />` : html`<div class="four-lights lights" aria-hidden="true"><i></i><i></i><i></i></div>`}
    <div class="one-pane five-pane" ref=${pane}><${OneCorner} s=${s} where=${where} /><div class="body">${body}</div></div>
    ${overlay && html`<div class="five-scrim" aria-hidden="true" onClick=${closeSide}></div>`}
    <div class="five-skin" ref=${skin} aria-hidden="true"></div>
    <aside class="five-side one-side" ref=${side} aria-label="Spaces" inert=${open ? null : true} aria-hidden=${open ? null : 'true'}
      onClick=${(e) => { if (overlay && ui.side && e.target.closest('.one-row[data-row], .one-home')) closeSide(); }}
      onKeyDownCapture=${(e) => {
        if (e.key !== 'Escape' || ui.oneMenu || ui.picker) return;
        e.preventDefault(); e.stopPropagation();
        if (ui.field) { swSetField(''); document.getElementById('one-search')?.focus(); return; } // the first Escape clears the search
        closeSide(); requestAnimationFrame(() => document.querySelector('.r4-side')?.focus());
      }}>
      <div class="five-side-top"><button class="five-toggle" aria-expanded="true" aria-label="Hide sidebar" title="Hide sidebar (⌃⌘S)" onClick=${closeSide}>${SIDEBAR}</button></div>
      <button class=${'one-home' + (where === 'home' ? ' on' : '')} aria-current=${where === 'home' ? 'page' : null} onClick=${() => nav.home()}>
        ${I.home}<span>Home</span>${need > 0 && html`<span class="badge">${need}</span>`}</button>
      <div class="one-side-scroll"><${SpaceList} s=${s} /></div>
      <${Footer} s=${s} />
      <p class="sr" role="status">${u.announce?.msg || ''}</p>
    </aside>
    <div ref=${rail} class="five-rail-wrap"><${Rail} s=${s} dim=${dim} open=${open} /></div>
    <div ref=${fly} class="five-fly-wrap"><${Flyers} s=${s} dim=${dim} /></div>
    ${IPAD && !open && html`<div class="five-edge" aria-hidden="true"></div>`}
    ${u.oneMenu && html`<${RowMenu} s=${s} />`}
    ${u.drag && html`<${DragGhost} s=${s} /><style>${`.five-side [data-row="${u.drag.id}"],.five-rail [data-pin="${u.drag.id}"],.swc[data-sw="${u.drag.id}"]{opacity:.38}`}</style>`}
    ${u.picker && html`<${IconPicker} s=${s} id=${u.picker} />`}
    ${children}
  </div>`;
}

/** iPad at a compact width (Split View 1/3, Slide Over): the iPhone layout, beside another app. */
export function IpadSplit({ s }) {
  return html`<div class="win five-split" style=${`--halo:color-mix(in srgb,${s.bot.color} 26%,transparent)`}>
    <${IpadStatus} />
    <div class="split-app phone sw-tabbar"><${NativePhone} s=${s} /></div>
    <div class="split-bar" aria-hidden="true"><i></i></div>
    <div class="split-other" aria-hidden="true"><div class="split-other-head"><b>Another app</b></div>${[86, 72, 90, 64, 80, 58, 76].map((w) => html`<i style=${`width:${w}%`}></i>`)}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// iPhone: a native TabView. Tapping a tab switches instantly; no sliding between Spaces.

const MAX_TABS = 5;
const MORE = html`<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="6.5" cy="14" r="2.3" fill="currentColor"/><circle cx="14" cy="14" r="2.3" fill="currentColor"/><circle cx="21.5" cy="14" r="2.3" fill="currentColor"/></svg>`;
const CHEV = html`<svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true"><path d="m1.5 1.5 5 5.5-5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const badgeOf = (s, sp) => { const n = openRequests(s, sp.id).length; return n || (needsYou(s, sp) ? 1 : 0); };
function tabsOf(s) { const p = pinnedOf(s); const over = p.length > MAX_TABS; return { tabs: over ? p.slice(0, MAX_TABS - 1) : p, rest: over ? p.slice(MAX_TABS - 1) : [], over }; }

/** A tab item image as the system draws it: Main as a static face (an image, not a live view), Spaces as template glyphs.
 *  (d): Pip's drawing, bare, as a template image; the selected tab fills its body. */
function TabImage({ s, sp, size = 28 }) {
  if (sp.main) return html`<span class="nat-face"><${Face} ...${pipFace(s)} size=${size} activity="idle" still /></span>`;
  const ic = iconOf(sp);
  if (iconMode() === 'drawn' && ic.origin !== 'chosen') return html`<${TabDrawn} ic=${ic} size=${size - 3} />`;
  return html`<${Glyph} name=${ic.glyph} size=${size - 3} stroke=${1.9} />`;
}
function Badge({ n }) { return n ? html`<span class="nat-badge" aria-hidden="true">${n}</span>` : null; }

export function NativeTabBar({ s }) {
  const { tabs, rest, over } = tabsOf(s);
  const inMore = ui.more || (over && s.view === 'space' && rest.some((x) => x.id === s.selected));
  const restBadge = rest.reduce((n, sp) => n + badgeOf(s, sp), 0);
  const tab = (key, on, label, img, badge, go) => html`<button key=${key} class=${'nat-tab' + (on ? ' on' : '')} role="tab" aria-selected=${on ? 'true' : 'false'}
    aria-label=${`${label}${badge ? `, ${badge} ${badge === 1 ? 'item needs' : 'items need'} you` : ''}`} onClick=${go}>
    <span class="nat-ic">${img}<${Badge} n=${badge} /></span><span class="nat-lb">${label}</span></button>`;
  return html`<nav class="nat-bar" role="tablist" aria-label="Spaces">
    ${tabs.map((sp) => { const on = !inMore && s.view === 'space' && s.selected === sp.id;
      return tab(sp.id, on, short(s, sp), html`<${TabImage} s=${s} sp=${sp} />`, badgeOf(s, sp), () => { setUI({ more: false }); if (!on) swOpen(sp.id); }); })}
    ${over && tab('more', inMore, 'More', MORE, restBadge, () => { setUI({ more: true }); act.setStep('t-more'); })}
  </nav>`;
}

/** iOS's own More list: the tabs that don't fit, with Edit to rearrange them. */
function MoreList({ s }) {
  const { rest } = tabsOf(s);
  return html`<section class="one-page nat-more" aria-label="More">
    <header class="nat-nav"><span></span><button class="nat-edit" onClick=${() => setUI({ moreEdit: !ui.moreEdit })}>${ui.moreEdit ? 'Done' : 'Edit'}</button></header>
    <h1 class="nat-title">More</h1>
    ${ui.moreEdit && html`<p class="nat-foot">Drag a Space onto the tab bar to swap it in.</p>`}
    <ul class="nat-list" role="list">${rest.map((sp) => html`<li key=${sp.id}><button onClick=${() => { setUI({ more: false }); swOpen(sp.id); }}>
      <span class="nat-li-ic"><${TabImage} s=${s} sp=${sp} size=${26} /></span><span class="nat-li-t">${sp.title}</span><${Badge} n=${badgeOf(s, sp)} /><span class="nat-chev">${CHEV}</span></button></li>`)}</ul>
  </section>`;
}

function NatPage({ s, sp }) {
  const scroller = useRef();
  useLayoutEffect(() => { scroller.current?.scrollTo(0, 0); }, [sp.id, s.step]);
  return html`<section class="one-page nat-page" aria-label=${sp.title}>
    <${OneHeader} s=${s} sp=${sp} phone />
    <main class="ph-scroll ph-room one-scroll nat-scroll" ref=${scroller}><${Messages} s=${s} sp=${sp} /></main>
    <div class="nat-pill"><${Composer} s=${s} sp=${sp} autoFocus=${false} pill /></div>
  </section>`;
}

export function NativePhone({ s }) {
  const u = useUI();
  const sp = s.spaces.find((x) => x.id === s.selected);
  const root = useRef(); const P = useRef(u.panel ? 1 : 0); const panim = useRef(null); const g = useRef(null); const suppress = useRef(false);
  const PW = () => Math.round((root.current?.clientWidth || 390) * 0.84);
  const setP = (p) => { P.current = p; root.current?.style.setProperty('--p', p.toFixed(4)); root.current?.style.setProperty('--pw', `${PW()}px`); };
  useLayoutEffect(() => { setP(P.current); }, []);
  useLayoutEffect(() => {
    if (g.current) return;
    const to = u.panel ? 1 : 0; if (P.current === to) return;
    panim.current?.(); panim.current = spring({ from: P.current * PW(), to: to * PW(), onFrame: (x) => setP(x / PW()) });
  }, [!!u.panel]);
  useEffect(() => () => panim.current?.(), []);

  // The edge panel of every Space, as before: swipe in from the left edge, or the menu button.
  const onDown = (e) => {
    if (e.button > 0 || g.current) return;
    const r = root.current.getBoundingClientRect(); const x = e.clientX - r.left;
    const fromEdge = !ui.panel && x < 22 && !e.target.closest('.nat-pill, .nat-bar');
    const onOpen = ui.panel && (e.target.closest('.one-panel') || e.target.closest('.one-scrim'));
    if (!fromEdge && !onOpen) return;
    panim.current?.();
    g.current = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, base: P.current * PW(), axis: null, samples: [] };
  };
  const onMove = (e) => {
    const d = g.current; if (!d || e.pointerId !== d.pid) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.axis) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { d.axis = 'x'; root.current.setPointerCapture(e.pointerId); root.current.classList.add('sliding'); }
      else if (Math.abs(dy) > 8) { g.current = null; return; } else return;
    }
    const pw = PW(); let x = d.base + dx;
    if (x > pw) x = pw + rubber(x - pw, pw); if (x < 0) x = 0;
    setP(x / pw); d.samples.push({ t: e.timeStamp, x }); if (d.samples.length > 12) d.samples.shift();
  };
  const onUp = (e) => {
    const d = g.current; if (!d || e.pointerId !== d.pid) return;
    root.current.classList.remove('sliding');
    if (d.axis !== 'x') { g.current = null; return; }
    const pw = PW(); const x = P.current * pw; const v = velocity(d.samples);
    const open = v > 450 ? true : v < -450 ? false : x > pw * 0.5;
    suppress.current = true; setTimeout(() => { suppress.current = false; }, 0);
    panim.current = spring({ from: x, to: open ? pw : 0, v, onFrame: (y) => setP(y / pw), onDone: () => { g.current = null; } });
    if (open !== !!ui.panel) (open ? openPanel : closePanel)();
    if (reduced()) g.current = null;
  };

  if (s.view === 'bot') return null;
  return html`<div class=${'one-phone nat-phone' + (u.panel ? ' open' : '')} ref=${root} onPointerDownCapture=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp}
    onClickCapture=${(e) => { if (suppress.current) { e.preventDefault(); e.stopPropagation(); suppress.current = false; } }}>
    <div class="one-stage nat-stage" inert=${u.panel ? true : null}>
      ${u.more ? html`<${MoreList} s=${s} />` : sp && html`<${NatPage} key=${sp.id} s=${s} sp=${sp} />`}
      <${NativeTabBar} s=${s} />
    </div>
    <div class="one-scrim" onClick=${closePanel} aria-hidden="true"></div>
    <${Panel} s=${s} />
    <p class="sr" role="status">${u.announce?.msg || ''}</p>
  </div>`;
}
