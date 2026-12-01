// PROTOTYPE ONLY. A·3 (W6-D3): one calm switcher on both platforms, built on switcher.js's model.
//   Mac ('sidebar'): a Muse-shaped sidebar — Pinned (Main Space first, then your pins, reorderable), Spaces,
//     "Create a space", and a footer with settings, the one search field and compose. Home is the main pane's landing.
//   iPhone ('tabs'): a Space is a full page with a floating face header and one slim message pill. A floating bar of
//     pinned Spaces sits at the edge; sliding the pill moves between them, Safari-style. The side panel (edge swipe or
//     the menu button) holds the same list and search.
// Everything is a Space. A row may carry its own icon (sp.icon) instead of the bot's face.
import { html, useState, useEffect, useLayoutEffect, useRef, act, getState, shelf, Face, STILL, FILES } from '../shared/core.js';
import {
  ui, setUI, useUI, nav, I, pipFace, live, greeting, summary, compact, headerCue, CUE, openRequests, NeedCard,
  UserGroup, Item, EmptyRoom, Composer, spaceFiles, focusSoon, toast,
} from './app.js';
import { SW, swOrder, needsYou, swActivity, matchesOf, swOpen, swMove, swSetField, swCreate, SwCard, G } from './switcher.js';

// ---------------------------------------------------------------------------
// Motion: one curve and one spring for both platforms.

export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const RM = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reduced = () => STILL || !!RM?.matches;
export const GAP = 14; // between pages while sliding

/** A damped spring on one number (px). Carries release velocity (px/s); returns a cancel function. */
export function spring({ from, to, v = 0, k = 260, c = 29, onFrame, onDone }) {
  if (reduced()) { onFrame(to); onDone?.(); return () => {}; }
  let x = from, vel = v, last = performance.now(), raf = 0, live = true;
  const step = (now) => {
    if (!live) return;
    const dt = Math.max(0, Math.min(0.034, (now - last) / 1000 / (window.BOTTO_TIME_SCALE || 1))); last = now; // the motion tool slows time to sample frames
    for (let i = 0; i < 4; i++) { const h = dt / 4; vel += (-k * (x - to) - c * vel) * h; x += vel * h; }
    if (Math.abs(x - to) < 0.4 && Math.abs(vel) < 6) { onFrame(to); onDone?.(); return; }
    onFrame(x); raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { live = false; cancelAnimationFrame(raf); };
}
/** Rising resistance past the first or last Space. */
export const rubber = (d, w) => Math.sign(d) * (1 - 1 / (Math.abs(d) * 0.55 / w + 1)) * w;
/** Recent velocity (px/s) from the last ~90 ms of samples, so a flick after a pause still counts. */
export function velocity(samples) {
  const now = samples.at(-1); if (!now) return 0;
  const old = samples.find((p) => now.t - p.t < 90) || samples[0];
  return now.t === old.t ? 0 : ((now.x - old.x) / (now.t - old.t)) * 1000;
}

/** Arriving by a jump (sidebar click, ⌃Tab, the bar of pinned Spaces): the page enters from the side it lies on. */
let lastIndex = -1; let skipEnter = false;
export const markSwipeArrival = () => { skipEnter = true; };
export const resetEnter = () => { lastIndex = -1; };
export function useEnterSlide(ref, s, sp) {
  useLayoutEffect(() => {
    const o = swOrder(s); const i = o.findIndex((x) => x.id === sp?.id);
    const was = lastIndex; lastIndex = i;
    if (skipEnter) { skipEnter = false; return; }
    if (was < 0 || i < 0 || was === i || reduced() || !ref.current) return;
    const d = i > was ? 1 : -1;
    ref.current.animate([{ transform: `translateX(${d * 28}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE });
  }, [sp?.id]);
}

// ---------------------------------------------------------------------------
// Pinned Spaces: Main first, then your pins in your order.

export const pinnedOf = (s) => swOrder(s).filter((x) => x.main || x.pinned);
export const othersOf = (s) => swOrder(s).filter((x) => !x.main && !x.pinned);
function announce(msg) { setUI({ announce: { msg, k: Date.now() } }); }
export function togglePin(id) {
  const s = getState(); const sp = s.spaces.find((x) => x.id === id); if (!sp || sp.main) return;
  act.pin(id);
  const order = (ui.pinOrder || []).filter((x) => x !== id);
  setUI({ pinOrder: sp.pinned ? order : [...order, id] }); // act.pin flipped it; sp is the old object
  announce(sp.pinned ? `Unpinned ${sp.title}` : `Pinned ${sp.title}`);
}
export function movePin(id, d) {
  const s = getState();
  const ids = pinnedOf(s).filter((x) => !x.main).map((x) => x.id);
  const i = ids.indexOf(id); const j = i + d;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  setUI({ pinOrder: ids });
  announce(`${s.spaces.find((x) => x.id === id).title} moved ${d < 0 ? 'up' : 'down'}, ${j + 2} of ${ids.length + 1}`);
  return true;
}
/** Drag a row onto the pinned group to pin it there; onto the Spaces group to unpin. */
export function dropPin(id, beforeId, intoPinned) {
  const s = getState(); const sp = s.spaces.find((x) => x.id === id); if (!sp || sp.main) return;
  if (!intoPinned) { if (sp.pinned) togglePin(id); return; }
  if (!sp.pinned) act.pin(id);
  const ids = pinnedOf(getState()).filter((x) => !x.main && x.id !== id).map((x) => x.id);
  const at = beforeId ? ids.indexOf(beforeId) : ids.length;
  ids.splice(at < 0 ? ids.length : at, 0, id);
  setUI({ pinOrder: ids });
  announce(`${sp.title} pinned, ${ids.indexOf(id) + 2} of ${ids.length + 1}`);
}

// ---------------------------------------------------------------------------
// Pieces shared by the Mac sidebar and the iPhone panel

/** A Space's lead: its own icon when it has one, otherwise the bot's face in that Space's state. */
/** A·4 swaps in per-Space icons (and a header badge) through these; A·3 leaves them empty. */
export const hooks = { lead: null, createLead: null, createNote: null, headerBadge: null, rowMenuExtra: null, faceFor: null, cardIcon: null };
export function SpaceLead({ s, sp, size = 26 }) {
  if (hooks.lead) return hooks.lead({ s, sp, size });
  const needs = needsYou(s, sp);
  return html`<span class=${'one-lead' + (needs ? ' ring' : '')} style=${`--lead:${size + 8}px`}>
    ${sp.icon ? html`<span class="one-icon" aria-hidden="true">${sp.icon}</span>` : html`<${Face} ...${pipFace(s)} size=${size} activity=${swActivity(s, sp)} />`}
  </span>`;
}

function trailOf(s, sp, cur, phone) {
  const a = swActivity(s, sp);
  // On the Mac the ring and the face's "?" carry it; the narrow sidebar keeps the name whole.
  if (needsYou(s, sp)) return phone ? html`<span class="one-trail needs">Needs you</span>` : null;
  if (a !== 'idle' && a !== 'offline') return html`<span class="one-trail cue">${CUE[a]}</span>`;
  if (sp.unread && !cur) return html`<span class="dot" aria-hidden="true"></span>`;
  return null;
}

function Row({ s, sp, phone, cur, first, drag }) {
  const label = `${sp.title}${sp.main ? ', Main Space' : ''}${needsYou(s, sp) ? ', needs you' : ''}${sp.unread && !cur ? ', new' : ''}`;
  const open = () => { if (phone) closePanel(); if (!(cur && getState().view === 'space')) swOpen(sp.id); else if (phone) return; };
  const menu = (e, x, y) => { e.preventDefault(); setUI({ oneMenu: { id: sp.id, x, y } }); };
  const onKey = (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) return menu(e);
    if (e.altKey && e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && sp.pinned) {
      e.preventDefault(); e.stopPropagation();
      if (movePin(sp.id, e.key === 'ArrowUp' ? -1 : 1)) requestAnimationFrame(() => document.querySelector(`[data-row="${sp.id}"]`)?.focus());
    }
  };
  const canDrag = !phone && !sp.main;
  return html`<li class=${'one-li' + (drag?.over === sp.id ? ' drop-before' : '')} key=${sp.id} draggable=${canDrag ? 'true' : null}
    onDragStart=${canDrag ? (e) => { e.dataTransfer.setData('text/plain', sp.id); e.dataTransfer.effectAllowed = 'move'; drag.set({ id: sp.id }); } : null}
    onDragEnd=${canDrag ? () => drag.set(null) : null}
    onDragOver=${drag && sp.pinned || drag && sp.main ? (e) => { if (!drag.id) return; e.preventDefault(); drag.set({ id: drag.id, over: sp.main ? null : sp.id, into: true }); } : null}>
    <button class=${'one-row' + (cur ? ' on' : '') + (first ? ' first' : '') + (ui.oneMenu?.id === sp.id ? ' menu-for' : '')} data-row=${sp.id} aria-current=${cur ? 'page' : null} aria-label=${label}
      onClick=${open} onContextMenu=${phone ? null : (e) => menu(e, e.clientX, e.clientY)} onKeyDown=${onKey}
      title=${!phone && sp.pinned ? 'Drag to reorder, or ⌥⌘↑ / ⌥⌘↓' : null}>
      ${canDrag && sp.pinned && html`<span class="one-grip" aria-hidden="true"><i></i><i></i><i></i></span>`}
      <${SpaceLead} s=${s} sp=${sp} size=${phone ? 28 : 24} />
      <span class="one-t">${sp.title}</span>
      ${sp.main && html`<span class="one-main">Main</span>`}
      ${trailOf(s, sp, cur, phone)}
      ${first && html`<kbd class="one-ret" aria-hidden="true">↵</kbd>`}
    </button>
    ${!phone && html`<button class="one-more" aria-label=${`More for ${sp.title}`} aria-haspopup="menu" tabindex="-1"
      onClick=${(e) => { const r = e.currentTarget.getBoundingClientRect(); setUI({ oneMenu: { id: sp.id, x: r.left, y: r.bottom + 4 } }); }}>${I.more}</button>`}
  </li>`;
}

/** Find-or-start: filter as you type; Return opens the top match, or starts a Space with that name. */
export function SearchField({ s, phone }) {
  const q = ui.field || '';
  const m = q.trim() ? matchesOf(s, q) : [];
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault(); if (!q.trim()) return;
      const create = ui.creating || !m.length;
      e.currentTarget.blur(); setUI({ creating: false });
      if (create) swCreate(q); else swOpen(m[0].id);
      if (phone) closePanel(); else focusSoon('room-input');
    } else if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector('.one-list .one-row')?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setUI({ creating: false }); swSetField(''); e.currentTarget.blur(); }
  };
  return html`<label class=${'one-search' + (q ? ' has' : '')}>
    ${I.search}
    <input id="one-search" type="text" autocomplete="off" spellcheck="false" enterkeyhint=${ui.creating || (q.trim() && !m.length) ? 'go' : 'search'} value=${q}
      placeholder=${ui.creating ? 'Name a new Space' : 'Search'} aria-label=${ui.creating ? 'Name a new Space' : 'Find a Space, or name a new one'}
      aria-keyshortcuts=${phone ? null : 'Meta+K'} onInput=${(e) => swSetField(e.target.value)} onKeyDown=${onKey}
      onBlur=${() => { if (!ui.field) setUI({ creating: false }); }} />
    ${q ? html`<button class="one-clear" aria-label="Clear" onMouseDown=${(e) => e.preventDefault()} onClick=${() => { swSetField(''); document.getElementById('one-search')?.focus(); }}>${I.x}</button>`
      : !phone && html`<kbd>⌘K</kbd>`}
  </label>`;
}
export function startCreating() { setUI({ creating: true }); swSetField(''); requestAnimationFrame(() => document.getElementById('one-search')?.focus()); }

/** The list: Pinned (Main first), Spaces, "Create a space". While searching: the matches, or "Start a Space called …". */
export function SpaceList({ s, phone }) {
  const [drag, setDrag] = useState(null);
  const q = (ui.field || '').trim();
  const cur = (sp) => s.view === 'space' && s.selected === sp.id;
  const dnd = { ...(drag || {}), set: setDrag };
  const onKey = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.altKey || e.metaKey) return;
    const rows = [...e.currentTarget.querySelectorAll('.one-row')]; const i = rows.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
    if (j < 0) document.getElementById('one-search')?.focus(); else rows[Math.min(rows.length - 1, j)].focus();
  };
  if (q) {
    const m = matchesOf(s, q);
    const createFirst = ui.creating || !m.length;
    return html`<div class="one-list" onKeyDown=${onKey}>
      ${m.length > 0 && html`<p class="one-label">${m.length} ${m.length === 1 ? 'Space' : 'Spaces'}</p>
        <ul role="list">${m.map((sp, i) => html`<${Row} s=${s} sp=${sp} phone=${phone} cur=${cur(sp)} first=${i === 0 && !createFirst} />`)}</ul>`}
      <ul role="list" class=${m.length ? 'one-gap' : ''}><li class="one-li"><button class=${'one-row one-create' + (createFirst ? ' first strong' : '')}
        onClick=${() => { swCreate(q); setUI({ creating: false }); if (phone) closePanel(); }}>
        ${hooks.createLead ? hooks.createLead(q) : html`<span class="one-lead plus">${G.plus}</span>`}<span class="one-t">Start a Space called “${q}”${hooks.createNote && hooks.createNote(q)}</span>${createFirst && html`<kbd class="one-ret" aria-hidden="true">↵</kbd>`}
      </button></li></ul>
    </div>`;
  }
  const pinned = pinnedOf(s); const others = othersOf(s);
  return html`<div class="one-list" onKeyDown=${onKey}>
    <p class="one-label">Pinned</p>
    <ul role="list" class=${'one-pinned' + (drag?.into && !drag.over ? ' drop-end' : '')}
      onDragOver=${(e) => { if (!drag?.id) return; e.preventDefault(); if (e.target === e.currentTarget) setDrag({ ...drag, over: null, into: true }); }}
      onDrop=${(e) => { e.preventDefault(); if (drag?.id) dropPin(drag.id, drag.over, true); setDrag(null); }}>
      ${pinned.map((sp) => html`<${Row} key=${sp.id} s=${s} sp=${sp} phone=${phone} cur=${cur(sp)} drag=${dnd} />`)}
    </ul>
    <p class="one-label">Spaces</p>
    <ul role="list" class=${'one-others' + (drag?.into === false ? ' drop-here' : '')}
      onDragOver=${(e) => { if (!drag?.id) return; e.preventDefault(); setDrag({ ...drag, over: null, into: false }); }}
      onDrop=${(e) => { e.preventDefault(); if (drag?.id) dropPin(drag.id, null, false); setDrag(null); }}>
      ${others.map((sp) => html`<${Row} key=${sp.id} s=${s} sp=${sp} phone=${phone} cur=${cur(sp)} drag=${dnd} />`)}
      <li class="one-li"><button class="one-row one-create" onClick=${startCreating}><span class="one-lead plus">${G.plus}</span><span class="one-t">Create a space</span></button></li>
    </ul>
  </div>`;
}

const GEAR = html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const COMPOSE = html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13 9v3.5A1.5 1.5 0 0 1 11.5 14h-8A1.5 1.5 0 0 1 2 12.5v-8A1.5 1.5 0 0 1 3.5 3H7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="m11.6 2.2 2.2 2.2L8.2 10l-2.8.6.6-2.8 5.6-5.6Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const MENU = html`<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="M3 6h12M3 12h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export function Footer({ s, phone }) {
  return html`<div class="one-foot">
    <button class="one-round" aria-label=${`${s.bot.name}’s settings`} title=${phone ? null : `${s.bot.name}’s settings`} onClick=${() => { if (phone) closePanel(); nav.bot(); }}>${GEAR}</button>
    <${SearchField} s=${s} phone=${phone} />
    <button class="one-round" aria-label="Create a space" title=${phone ? null : 'Create a space (⌘N)'} aria-keyshortcuts=${phone ? null : 'Meta+N'} onClick=${startCreating}>${COMPOSE}</button>
  </div>`;
}

/** Muse-style header: the Space's live face floats at the top centre, its name in a small pill over it. */
export function OneHeader({ s, sp, phone, inert }) {
  const [activity, cue] = headerCue(s, sp);
  const files = spaceFiles(s, sp.id).length;
  return html`<header class="one-head">
    ${phone && html`<button class="one-round one-menu" aria-label="Spaces" aria-expanded=${!!ui.panel} tabindex=${inert ? -1 : null} onClick=${openPanel}>${MENU}</button>`}
    <button class="one-face" onClick=${nav.bot} tabindex=${inert ? -1 : null} aria-label=${cue ? `${sp.title}, ${s.bot.name} is ${cue}. Open ${s.bot.name}’s page` : `${sp.title}. Open ${s.bot.name}’s page`}>
      <span class="halo"></span>
      <${Face} ...${hooks.faceFor ? hooks.faceFor(s, sp) : pipFace(s)} size=${phone ? 56 : 64} activity=${activity} ...${inert ? { still: true } : live(s)} />
      ${hooks.headerBadge && hooks.headerBadge({ s, sp, inert })}
      <span class="one-name"><b>${sp.title}</b>${cue && html`<small>${cue}</small>`}</span>
    </button>
    ${phone && files > 0 && html`<button class="one-round one-files" aria-label=${`Files in this Space, ${files}`} tabindex=${inert ? -1 : null} onClick=${() => setUI({ sheet: 'files' })}>${I.file}${files > 0 && html`<span>${files}</span>`}</button>`}
  </header>`;
}

// ---------------------------------------------------------------------------
// Mac

export function OneSidebar({ s, view }) {
  const u = useUI();
  const sh = shelf(s);
  const need = sh.needsYou.length;
  return html`<nav class="one-side" aria-label="Spaces">
    <div class="one-side-top"><div class="lights" aria-hidden="true"><i></i><i></i><i></i></div></div>
    <button class=${'one-home' + (view === 'home' ? ' on' : '')} aria-current=${view === 'home' ? 'page' : null} onClick=${() => nav.home()}>
      ${I.home}<span>Home</span>${need > 0 && html`<span class="badge" aria-label=${`${need} ${need === 1 ? 'Space needs' : 'Spaces need'} you`}>${need}</span>`}
    </button>
    <div class="one-side-scroll"><${SpaceList} s=${s} /></div>
    <${Footer} s=${s} />
    <p class="sr" role="status">${u.announce?.msg || ''}</p>
    ${u.oneMenu && html`<${RowMenu} s=${s} />`}
  </nav>`;
}

/** Right-click, "…", ContextMenu or ⇧F10 on a row. */
export function RowMenu({ s }) {
  const m = ui.oneMenu; const ref = useRef();
  const sp = s.spaces.find((x) => x.id === m?.id);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    let { x, y } = m;
    if (x == null) { const r = document.querySelector(m.sel || `[data-row="${m.id}"]`)?.getBoundingClientRect(); x = r ? (m.sel ? r.right + 8 : r.left + 34) : 80; y = r ? (m.sel ? r.top : r.bottom + 2) : 80; }
    setPos({ x: Math.min(x, innerWidth - 210), y: Math.min(y, innerHeight - 200) });
  }, [m?.id, m?.x, m?.y]);
  useLayoutEffect(() => { if (pos) ref.current?.querySelector('button')?.focus(); }, [!!pos]);
  if (!sp) return null;
  const pins = pinnedOf(s).filter((x) => !x.main);
  const i = pins.findIndex((x) => x.id === sp.id);
  const close = (refocus = true) => { const sel = m.sel; setUI({ oneMenu: null }); if (refocus) requestAnimationFrame(() => document.querySelector(sel || `[data-row="${sp.id}"]`)?.focus()); };
  const item = (label, fn, hint) => html`<button role="menuitem" onClick=${() => { close(); fn(); }}><span>${label}</span>${hint && html`<kbd>${hint}</kbd>`}</button>`;
  const keys = (e) => {
    const b = [...ref.current.querySelectorAll('button')]; const k = b.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); b[(k + 1) % b.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); b[(k - 1 + b.length) % b.length].focus(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab') { e.preventDefault(); close(); }
  };
  return html`<div class="catch" onClick=${() => close(false)} onContextMenu=${(e) => { e.preventDefault(); close(false); }}></div>
    <div class="menu one-menu-pop" role="menu" aria-label=${sp.title} ref=${ref} onKeyDown=${keys} style=${pos ? `left:${pos.x}px;top:${pos.y}px` : 'visibility:hidden'}>
      ${!sp.main && item(sp.pinned ? 'Unpin' : 'Pin', () => togglePin(sp.id))}
      ${sp.pinned && i > 0 && item('Move up', () => movePin(sp.id, -1), '⌥⌘↑')}
      ${sp.pinned && i >= 0 && i < pins.length - 1 && item('Move down', () => movePin(sp.id, 1), '⌥⌘↓')}
      ${hooks.rowMenuExtra && hooks.rowMenuExtra(sp, item)}
      ${sp.unread && item('Mark as read', () => act.markRead(sp.id))}
      ${item('Open', () => swOpen(sp.id))}
      ${!sp.main && html`<hr />`}
      ${!sp.main && item('Archive', () => { act.archive(sp.id); toast(`Archived ${sp.title}`); })}
    </div>`;
}

/** Home, the main pane's landing: the face and greeting, what needs you, and what moved while you were away. */
export function OneHome({ s }) {
  const sh = shelf(s);
  const cards = sh.needsYou.flatMap((sp) => { const open = openRequests(s, sp.id); return open.length ? open.map((m) => ({ sp, m })) : [{ sp, m: null }]; });
  const away = swOrder(s).filter((sp) => !needsYou(s, sp) && (sp.unread || sp.status === 'working'));
  const order = swOrder(s);
  return html`<main class="home scroll one-home-pane"><div class="home-in">
    <section class="hero sw-hero" aria-label="Home">
      <div class="hero-pair">
        <button class="hero-face" onClick=${nav.bot} aria-label=${`Open ${s.bot.name}’s page`}><span class="halo"></span><${Face} ...${pipFace(s)} size=${128} activity=${sh.needsYou.length ? 'waiting' : 'idle'} ...${live(s)} /></button>
        <div class="bubble hero-bubble"><h1>${greeting()}</h1><p>${summary(s, sh)}</p></div>
      </div>
    </section>
    ${cards.length > 0 && html`<section class="sw-sec" aria-labelledby="one-needs-h">
      <h2 id="one-needs-h" class="sec">Needs you <span class="count">${cards.length}</span></h2>
      <div class="need-list sw-need-list">${cards.map((c) => html`<${NeedCard} key=${c.m?.id || c.sp.id} s=${s} sp=${c.sp} m=${c.m} />`)}</div>
    </section>`}
    ${away.length > 0 && html`<section class="sw-sec" aria-labelledby="one-away-h">
      <h2 id="one-away-h" class="sec">While you were away</h2>
      <div class="sw-grid">${away.map((sp) => html`<${SwCard} key=${sp.id} s=${s} sp=${sp} index=${order.indexOf(sp)} />`)}</div>
    </section>`}
  </div></main>`;
}

/** The pane's quiet top-right corner: files in this Space and the phone. */
export function OneCorner({ s, where }) {
  const sp = where === 'space' ? s.spaces.find((x) => x.id === s.selected) : null;
  const files = sp ? spaceFiles(s, sp.id).length : 0;
  const paired = s.pairing.paired.length > 0;
  return html`<div class="one-corner">
    ${files > 0 && html`<button class=${'one-round' + (ui.drawer ? ' on' : '')} aria-expanded=${!!ui.drawer} aria-label=${`Files in this Space, ${files}`} title="Files in this Space" onClick=${() => setUI({ drawer: !ui.drawer })}>${I.file}<span class="n">${files}</span></button>`}
    <button class=${'one-round' + (s.view === 'pair' ? ' on' : '')} aria-label=${paired ? 'Phone, paired' : 'Phone, not paired'} title="Phone" onClick=${nav.pair}>${I.phone}${paired && html`<i class="ok-dot" aria-hidden="true"></i>`}</button>
  </div>`;
}

// ---------------------------------------------------------------------------
// iPhone

let panelApi = null;
export function openPanel() { setUI({ panel: true }); act.setStep(ui.field ? (matchesOf(getState(), ui.field).length ? 'sw-filter' : 'sw-create') : 'sw-panel'); }
export function closePanel() { if (!ui.panel) return; setUI({ panel: false, creating: false }); const s = getState(); if (ui.field) swSetField(''); act.setStep(s.view === 'space' ? (needsYou(s, s.spaces.find((x) => x.id === s.selected) || {}) ? 'sw-needs' : 'sw-space') : 'sw-home'); }

/** The pages you slide between: Main and the pinned Spaces, plus the Space you're visiting if it isn't pinned. */
function swipeSet(s) { const p = pinnedOf(s); const cur = s.spaces.find((x) => x.id === s.selected); return cur && !p.includes(cur) ? [...p, cur] : p; }

export function Messages({ s, sp }) {
  const msgs = s.conversations[sp.id] || [];
  const groups = [];
  msgs.forEach((m) => { const last = groups.at(-1); if (m.role === 'user') groups.push({ user: true, items: [m] }); else if (last && !last.user) last.items.push(m); else groups.push({ user: false, items: [m] }); });
  if (sp.status === 'working' && !msgs.some((m) => m.streaming)) { const last = groups.at(-1); const it = { id: 'live-ind', role: 'live' }; if (last && !last.user) last.items.push(it); else groups.push({ user: false, items: [it] }); }
  return html`${msgs.length === 0 && sp.status !== 'working' && html`<${EmptyRoom} s=${s} sp=${sp} />`}
    ${groups.map((g) => g.user ? html`<${UserGroup} key=${g.items[0].id} s=${s} m=${g.items[0]} />`
      : html`<div class="g g-bot" key=${g.items[0].id}>${g.items.map((m) => html`<${Item} key=${m.id} s=${s} sp=${sp} m=${m} />`)}</div>`)}`;
}

/** A neighbour's message pill: the same shape, not interactive. */
export const FakePill = ({ s }) => html`<div class="cmp-wrap pill"><div class="cmp"><div class="cmp-fake"><span class="icon-btn plus">${I.plus}</span><span class="ph">Message ${s.bot.name}</span><span class="send" disabled>${I.up}</span></div></div></div>`;

function OnePage({ s, sp, role, zone }) {
  const scroller = useRef();
  const isCur = role === 'cur';
  useLayoutEffect(() => { scroller.current?.scrollTo(0, 0); }, [sp?.id, s.step]);
  if (!sp) return html`<section class=${'one-page empty ' + role} aria-hidden="true"></section>`;
  return html`<section class=${'one-page ' + role} inert=${isCur ? null : true} aria-hidden=${isCur ? null : 'true'} aria-label=${isCur ? sp.title : null}>
    <${OneHeader} s=${s} sp=${sp} phone inert=${!isCur} />
    <main class="ph-scroll ph-room one-scroll" ref=${scroller}><${Messages} s=${s} sp=${sp} /></main>
    <div class="one-zone" ...${isCur ? zone : {}}>${isCur ? html`<${Composer} s=${s} sp=${sp} autoFocus=${false} pill />` : html`<${FakePill} s=${s} />`}</div>
  </section>`;
}

/** The floating bar of pinned Spaces: tap a face to go there. */
function PinnedBar({ s }) {
  const p = pinnedOf(s); const set = swipeSet(s);
  const visiting = set.length > p.length ? set.at(-1) : null;
  const btn = (sp) => { const on = s.view === 'space' && s.selected === sp.id; const needs = needsYou(s, sp);
    return html`<button key=${sp.id} class=${'one-pin' + (on ? ' on' : '')} aria-current=${on ? 'page' : null} aria-label=${`${sp.title}${needs ? ', needs you' : ''}`} onClick=${() => { if (!on) swOpen(sp.id); }}>
      <${SpaceLead} s=${s} sp=${sp} size=${30} /></button>`; };
  return html`<nav class="one-pins" aria-label="Pinned Spaces">${p.map(btn)}${visiting && html`<i class="one-pins-sep" aria-hidden="true"></i>${btn(visiting)}`}</nav>`;
}

export function Panel({ s }) {
  const ref = useRef();
  useEffect(() => {
    // Focus moves into the panel (the panel itself, so no ring shows until you move with the keyboard).
    if (ui.panel && !ref.current.contains(document.activeElement)) (ui.field ? document.getElementById('one-search') : ref.current).focus({ preventScroll: true });
  }, [!!ui.panel]);
  return html`<aside class="one-panel" ref=${ref} tabindex="-1" aria-label="Spaces" inert=${ui.panel ? null : true} aria-hidden=${ui.panel ? null : 'true'}
    onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); closePanel(); document.querySelector('.one-page.cur .one-menu')?.focus(); } }}>
    <button class="one-panel-title" onClick=${() => { closePanel(); nav.bot(); }} aria-label=${`${s.bot.name}’s page`}>${s.bot.name}</button>
    <div class="one-panel-scroll"><${SpaceList} s=${s} phone /></div>
    <${Footer} s=${s} phone />
  </aside>`;
}

export function OnePhone({ s }) {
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
  const setX = (x) => { X.current = x; if (track.current) track.current.style.transform = `translate3d(calc(-100% - ${GAP}px + ${x}px),0,0)`; };
  const setP = (p) => { P.current = p; root.current?.style.setProperty('--p', p.toFixed(4)); root.current?.style.setProperty('--pw', `${PW()}px`); };

  // Land each new Space centred; the swipe that brought us here already drew the slide.
  useLayoutEffect(() => {
    anim.current?.(); setX(pending.current ? 0 : ui.peek ? ui.peek * W() : 0); pending.current = false;
  }, [s.selected, ui.peek]);
  useLayoutEffect(() => { setP(P.current); }, []);
  // The panel follows ui.panel; a gesture that already put it there leaves nothing to animate.
  useLayoutEffect(() => {
    if (g.current?.panel) return;
    const to = ui.panel ? 1 : 0; if (P.current === to) return;
    panim.current?.(); panim.current = spring({ from: P.current * PW(), to: to * PW(), onFrame: (x) => setP(x / PW()) });
  }, [!!ui.panel]);
  useEffect(() => () => { anim.current?.(); panim.current?.(); }, []);

  // Slide the pill sideways to move between pinned Spaces.
  const zone = {
    onPointerDown(e) {
      if (e.button > 0 || ui.panel || g.current) return;
      anim.current?.(); if (ui.peek) setUI({ peek: 0 });
      g.current = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, base: X.current, axis: null, samples: [] };
    },
    onPointerMove(e) {
      const d = g.current; if (!d || d.panel || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.axis) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { d.axis = 'x'; e.currentTarget.setPointerCapture(e.pointerId); document.activeElement?.blur?.(); root.current.classList.add('sliding'); }
        else if (Math.abs(dy) > 8) { g.current = null; return; } else return;
      }
      let x = d.base + dx; const w = W();
      if ((x < 0 && !next) || (x > 0 && !prev)) x = rubber(x, w);
      setX(x); d.samples.push({ t: e.timeStamp, x }); if (d.samples.length > 12) d.samples.shift();
    },
    onPointerUp(e) { finish(e, false); },
    onPointerCancel(e) { finish(e, true); },
    onClickCapture(e) { if (suppress.current) { e.preventDefault(); e.stopPropagation(); suppress.current = false; } },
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
    anim.current = spring({ from: x, to, v, onFrame: setX, onDone: () => { if (go) { pending.current = true; skipEnter = true; swOpen(go.id, 'sw-swipe'); } } });
  }

  // The side panel: swipe from the left edge to open, swipe it back to close.
  const onRootDown = (e) => {
    if (e.button > 0 || g.current) return;
    const r = root.current.getBoundingClientRect(); const x = e.clientX - r.left;
    const fromEdge = !ui.panel && x < 22 && !e.target.closest('.one-zone');
    const onOpen = ui.panel && (e.target.closest('.one-panel') || e.target.closest('.one-scrim'));
    if (!fromEdge && !onOpen) return;
    panim.current?.();
    g.current = { panel: true, pid: e.pointerId, x0: e.clientX, y0: e.clientY, base: P.current * PW(), axis: null, samples: [], el: e.currentTarget };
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
    // g.current stays set (panel) until the spring lands, so the effect above doesn't start a second animation.
    if (reduced()) g.current = null;
  };

  const pageRef = useRef();
  useEnterSlide(pageRef, s, sp);
  if (s.view === 'bot') return null;
  return html`<div class=${'one-phone' + (ui.panel ? ' open' : '')} ref=${root} onPointerDownCapture=${onRootDown} onPointerMove=${onRootMove} onPointerUp=${onRootUp} onPointerCancel=${onRootUp}
    onClickCapture=${(e) => { if (suppress.current) { e.preventDefault(); e.stopPropagation(); suppress.current = false; } }}>
    <div class="one-stage" ref=${stage} inert=${ui.panel ? true : null}>
      <div class="one-track" ref=${track}>
        <${OnePage} key=${'p-' + (prev?.id || 'none')} s=${s} sp=${prev} role="prev" />
        <div class="one-cur" ref=${pageRef}><${OnePage} key=${'c-' + sp?.id} s=${s} sp=${sp} role="cur" zone=${zone} /></div>
        <${OnePage} key=${'n-' + (next?.id || 'none')} s=${s} sp=${next} role="next" />
      </div>
      <${PinnedBar} s=${s} />
    </div>
    <div class="one-scrim" onClick=${closePanel} aria-hidden="true"></div>
    <${Panel} s=${s} />
    <p class="sr" role="status">${ui.announce?.msg || ''}</p>
  </div>`;
}

// ---------------------------------------------------------------------------
// Seeding, navigation and keys

export function oneSeed(step) {
  act.go(step);
  setUI({ field: '', gridFrom: null, hint: null, arrive: null, palette: false, drawer: false, menu: null, sheet: null, renaming: null,
    archivedOpen: false, oneMenu: null, creating: false, peek: 0, panel: false, pinOrder: ['kitchen', 'taxes'] });
  const phone = SW === 'tabs';
  switch (step) {
    case 'sw-home': if (phone) act.open('main'); else act.show('home'); break;
    case 'sw-space': act.open('japan'); break;
    case 'sw-swipe': if (phone) { act.open('main'); setUI({ peek: -0.4 }); } else { act.open('japan'); swMove(1); } break;
    case 'sw-grid': case 'sw-panel': act.open('main'); if (phone) setUI({ panel: true }); break;
    case 'sw-filter': act.open(phone ? 'main' : 'running'); setUI({ field: 'ja', panel: phone }); break;
    case 'sw-create': act.open(phone ? 'main' : 'running'); setUI({ field: 'Garden', panel: phone }); break;
    case 'sw-needs': act.open('kitchen'); if (phone) setTimeout(() => document.querySelector('.one-page.cur .req')?.scrollIntoView({ block: 'start' }), 80); break;
    case 'sw-pin': act.show('home'); setUI({ oneMenu: { id: 'japan' } }); break;
  }
  lastIndex = -1;
  act.setStep(step === 'sw-grid' ? 'sw-panel' : step);
  if (!phone && (step === 'sw-filter' || step === 'sw-create')) requestAnimationFrame(() => document.getElementById('one-search')?.focus({ preventScroll: true }));
}

export function oneInit(p) {
  Object.assign(nav, {
    home() { if (SW === 'tabs') { closePanel(); swOpen('main'); return; } act.show('home'); setUI({ drawer: false, oneMenu: null }); act.setStep('sw-home'); },
    space(id) { swOpen(id); },
    newSpace() { if (SW === 'tabs') openPanel(); startCreating(); },
    bot() { act.show('bot'); setUI({ drawer: false, sheet: null, panel: false }); act.setStep('bot'); },
  });
  if (RM) RM.addEventListener?.('change', () => { anyAnim(); });
}
const anyAnim = () => {};

/** Mac keys for A·3. Returns true when handled, undefined to let switcher.js handle it (⌘1–9, ⌃Tab). */
export function oneKeys(e) {
  const s = getState(); const c = e.code;
  if ((e.metaKey || e.ctrlKey) && c === 'KeyK') { e.preventDefault(); const f = document.getElementById('one-search'); f?.focus(); f?.select(); return true; }
  if ((e.metaKey || e.ctrlKey) && c === 'KeyN') { e.preventDefault(); if (SW === 'tabs') openPanel(); startCreating(); return true; }
  if (c === 'Backslash' && ((e.metaKey && e.shiftKey) || e.altKey)) { e.preventDefault(); nav.home(); return true; }
  if (e.key === 'Escape' && ui.oneMenu) { e.preventDefault(); setUI({ oneMenu: null }); return true; }
  return undefined;
}
