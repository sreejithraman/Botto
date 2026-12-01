// PROTOTYPE ONLY. Direction A — "Home" on iPhone: the same Home, room and Pip's page as the Mac,
// in one column with a navigation bar, sheets and touch. Components come from ./app.js.
import {
  html, useState, useEffect, useRef, useStore, act, getState, PARAMS, shelf, selectedSpace, FILES, FileBody, Face,
} from '../shared/core.js';
import {
  nav, ui, setUI, useUI, toast, I, pipFace, live, greeting, summary, compact, headerCue, newsElsewhere, openRequests,
  KIND, spaceFiles, Says, Ask, RequestCard, NeedCard, RowPreview, RenameField, UserGroup, Item, Composer, EmptyRoom, BotRoom,
} from './app.js';
import { SW, swInit, swSeed, swOpen, SwitchHome, PhoneSafariBar, Rail, usePinchToGrid } from './switcher.js';
import { OnePhone } from './one.js';
import { FourPhone } from './four.js';
import { NativePhone } from './five.js';

// ---------------------------------------------------------------------------
// Which screen: #screen=home|space|bot (also ?screen=). Each seeds its journey step.

const SEED = { home: 'return', space: 'approval', bot: 'bot' };
const readHash = () => new URLSearchParams(location.hash.slice(1));
const screenFromUrl = () => { const id = readHash().get('screen') || PARAMS.get('screen'); return SEED[id] ? id : 'home'; };
function themeFromHash() {
  const t = readHash().get('theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
}
themeFromHash();

let screen = screenFromUrl();
const screenListeners = new Set();
const go = (id) => { screen = id; setUI({ sheet: null, menu: null }); screenListeners.forEach((l) => l()); document.querySelector('.ph-scroll')?.scrollTo(0, 0); };
function useScreen() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); screenListeners.add(l); return () => screenListeners.delete(l); }, []);
  return screen;
}
function seed(id) { act.go(SEED[id]); setUI({ nameOpen: false, askMain: false, sheet: null, menu: null, renaming: null }); go(id); }

// The phone's navigation: the shared components call nav.*, so point it at phone screens.
Object.assign(nav, {
  home() { act.show('home'); go('home'); },
  space(id) { act.open(id); go('space'); },
  bot() { go('bot'); },
  newSpace() { go('home'); setUI({ nameOpen: true, askMain: false }); setTimeout(() => document.getElementById('home-ask')?.focus(), 60); },
  pair() { toast('Pair from Botto on your Mac — click Phone in its title bar'); },
  preview(id) { act.preview(id); },
  closePreview() { act.closePreview(); },
});

const swScreen = () => readHash().get('screen') || PARAMS.get('screen') || 'sw-home';

export function startPhone() {
  let last = location.hash;
  if (SW) {
    // Switcher pages: #screen= holds one of the seven sw-* steps; the shell may also post botto-proto-go.
    swInit('phone');
    addEventListener('hashchange', () => {
      themeFromHash();
      const was = new URLSearchParams(last.slice(1)).get('screen'); last = location.hash;
      if (readHash().get('screen') !== was) swSeed(swScreen());
    });
    addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-go') setTimeout(() => swSeed(e.data.step), 0); });
    return;
  }
  // The shell picks a screen through the hash: any change of screen (even back to the current one) reseeds it.
  addEventListener('hashchange', () => {
    themeFromHash();
    const was = new URLSearchParams(last.slice(1)).get('screen'); last = location.hash;
    if (readHash().get('screen') !== was) seed(screenFromUrl());
  });
}

// ---------------------------------------------------------------------------
// iOS chrome

function StatusBar() {
  return html`<div class="ph-status" aria-hidden="true">
    <span class="ph-time">9:41</span>
    <span class="ph-island"></span>
    <span class="ph-icons">
      <svg viewBox="0 0 18 12" width="18" height="12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
      <svg viewBox="0 0 16 12" width="16" height="12"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.4 10.4 0 0 0 8 .5 10.4 10.4 0 0 0 .6 3.5l1.2 1.2A8.7 8.7 0 0 1 8 2.2Zm0 3.4c1.5 0 2.8.6 3.8 1.5L13 5.9A7 7 0 0 0 8 3.9a7 7 0 0 0-5 2l1.2 1.2c1-.9 2.3-1.5 3.8-1.5Zm0 3.4c.6 0 1.1.2 1.5.6L8 11.2 6.5 9.6c.4-.4.9-.6 1.5-.6Z"/></svg>
      <svg viewBox="0 0 27 13" width="27" height="13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.2"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" opacity=".45"/></svg>
    </span>
  </div>`;
}
const HomeIndicator = () => html`<div class="ph-home-ind" aria-hidden="true"><i></i></div>`;

function BackHome({ s, current }) {
  const n = newsElsewhere(s, current);
  return html`<button class="ph-back" onClick=${nav.home} aria-label=${n ? `${SW ? 'Spaces' : 'Home'}, ${n} ${n === 1 ? 'Space has' : 'Spaces have'} something for you` : (SW ? 'Spaces' : 'Home')}>
    <svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <span>${SW ? 'Spaces' : 'Home'}</span>${n > 0 && html`<span class="badge">${n}</span>`}
  </button>`;
}

// ---------------------------------------------------------------------------
// Screens

function PhoneHome({ s }) {
  const sh = shelf(s);
  const cards = sh.needsYou.flatMap((sp) => { const open = openRequests(s, sp.id); return open.length ? open.map((m) => ({ sp, m })) : [{ sp, m: null }]; });
  const notes = [...sh.away.filter((x) => !x.needsYou), ...s.spaces.filter((x) => x.status === 'working' && !x.archived && !x.needsYou && !x.unread)].slice(0, 3);
  const rows = [sh.main, ...sh.pinned, ...sh.others].filter(Boolean);
  return html`
    <header class="ph-nav ph-nav-home">
      <span class="ph-brand">Botto</span>
      <button class="ph-round" aria-label="Search spaces and files" onClick=${() => setUI({ sheet: 'search' })}>${I.search}</button>
    </header>
    <main class="ph-scroll">
      <section class="ph-hero">
        <button class="ph-hero-face" onClick=${nav.bot} aria-label=${`Open ${s.bot.name}’s page`}>
          <span class="halo"></span><${Face} ...${pipFace(s)} size=${92} activity=${activityFor(s)} ...${live(s)} />
        </button>
        <div class="bubble hero-bubble"><h1>${greeting()}</h1><p>${summary(s, sh)}</p></div>
      </section>
      <${Ask} s=${s} />

      <section class="ph-sec" aria-labelledby="ph-needs">
        <h2 id="ph-needs" class="sec">Needs you ${cards.length > 0 && html`<span class="count">${cards.length}</span>`}</h2>
        ${cards.length ? html`<div class="ph-carousel">${cards.map((c) => html`<div class="ph-slide" key=${c.m?.id || c.sp.id}><${NeedCard} s=${s} sp=${c.sp} m=${c.m} /></div>`)}</div>`
          : html`<p class="quiet-note">Nothing needs you right now.</p>`}
      </section>

      ${notes.length > 0 && html`<section class="ph-sec" aria-labelledby="ph-away">
        <h2 id="ph-away" class="sec">While you were away</h2>
        <ul class="ph-list">${notes.map((sp) => html`<li key=${sp.id}><${Row} s=${s} sp=${sp} away /></li>`)}</ul>
      </section>`}

      <section class="ph-sec" aria-labelledby="ph-spaces">
        <div class="ph-sec-head"><h2 id="ph-spaces" class="sec">Spaces</h2><button class="link" onClick=${nav.newSpace}>New space</button></div>
        <ul class="ph-list">${rows.map((sp) => html`<li key=${sp.id}><${Row} s=${s} sp=${sp} /></li>`)}</ul>
        ${sh.archived.length > 0 && html`<button class="link quiet ph-arch" aria-expanded=${ui.archivedOpen} onClick=${() => setUI({ archivedOpen: !ui.archivedOpen })}>Archived · ${sh.archived.length} ${I.chev}</button>`}
        ${ui.archivedOpen && html`<ul class="ph-list">${sh.archived.map((sp) => html`<li key=${sp.id}><${Row} s=${s} sp=${sp} /></li>`)}</ul>`}
      </section>
      <p class="ph-hint">Touch and hold a Space for Pin, Rename, Mark as read and Archive.</p>
    </main>`;
}

const activityFor = (s) => (shelf(s).needsYou.length ? 'waiting' : 'idle');

/** The Space row: the same anatomy as the Mac's tiles and "While you were away" notes. */
function Row({ s, sp, away }) {
  const timer = useRef(0);
  const hold = () => { timer.current = setTimeout(() => setUI({ sheet: { kind: 'row', id: sp.id } }), 450); };
  const cancel = () => clearTimeout(timer.current);
  if (ui.renaming === sp.id) return html`<div class="ph-row"><span class="ph-row-lead"></span><span class="ph-row-t"><${RenameField} sp=${sp} /></span></div>`;
  return html`<button class=${'ph-row' + (sp.unread ? ' unread' : '')} onClick=${() => nav.space(sp.id)}
    onContextMenu=${(e) => { e.preventDefault(); setUI({ sheet: { kind: 'row', id: sp.id } }); }} onTouchStart=${hold} onTouchEnd=${cancel} onTouchMove=${cancel}>
    <span class="ph-row-lead">${sp.main ? html`<${Face} ...${pipFace(s)} size=${34} still />`
      : sp.status === 'working' ? html`<span class="mini-dots" aria-label="Working"><i></i><i></i><i></i></span>`
      : sp.pinned && !away ? html`<span class="pinned" aria-label="Pinned">${I.pin}</span>` : null}</span>
    <span class="ph-row-t"><b>${sp.main ? (away ? 'Main Space' : sp.title) : sp.title}</b><${RowPreview} sp=${sp} cls="ph-row-pre" /></span>
    <span class="ph-row-trail">${sp.unread ? html`<span class="dot" aria-label="Unread"></span>` : html`<time>${compact(sp.updated)}</time>`}</span>
  </button>`;
}

function PhoneSpace({ s }) {
  const sp = selectedSpace(s);
  const scroller = useRef();
  const msgs = sp ? (s.conversations[sp.id] || []) : [];
  const sig = msgs.length + ':' + (msgs.at(-1)?.text?.length || 0) + ':' + s.botStatus;
  const base = useRef(null);
  // Arrive at the top of the Space (shared files, then the question); follow the reply once something new arrives.
  useEffect(() => { base.current = sig; scroller.current?.scrollTo(0, 0); }, [sp?.id, s.step]);
  useEffect(() => { const el = scroller.current; if (el && base.current !== null && sig !== base.current) el.scrollTop = el.scrollHeight; }, [sig]);
  const roomRef = useRef();
  usePinchToGrid(roomRef, SW === 'safari');
  if (!sp) return html`<${PhoneHome} s=${s} />`;
  const [activity, cue] = headerCue(s, sp);
  const files = spaceFiles(s, sp.id);
  const groups = [];
  msgs.forEach((m) => { const last = groups.at(-1); if (m.role === 'user') groups.push({ user: true, items: [m] }); else if (last && !last.user) last.items.push(m); else groups.push({ user: false, items: [m] }); });
  if (sp.status === 'working' && !msgs.some((m) => m.streaming)) { const last = groups.at(-1); const it = { id: 'live-ind', role: 'live' }; if (last && !last.user) last.items.push(it); else groups.push({ user: false, items: [it] }); }
  const room = html`${groups.map((g) => g.user ? html`<${UserGroup} key=${g.items[0].id} s=${s} m=${g.items[0]} />`
      : html`<div class="g g-bot" key=${g.items[0].id}>${g.items.map((m) => html`<${Item} key=${m.id} s=${s} sp=${sp} m=${m} />`)}</div>`)}`;
  if (SW === 'safari') return html`
    <main class="ph-scroll ph-room sw-ph-room" ref=${(el) => { scroller.current = el; roomRef.current = el; }}>
      ${msgs.length === 0 && sp.status !== 'working' && html`<${EmptyRoom} s=${s} sp=${sp} />`}${room}
    </main>
    <div class="sw-ph-dock"><${PhoneSafariBar} s=${s} sp=${sp} files=${files.length} /><${Composer} s=${s} sp=${sp} autoFocus=${false} /></div>`;
  return html`
    <header class="ph-nav">
      ${!SW && html`<${BackHome} s=${s} current=${sp.id} />`}
      <button class=${'ph-head' + (SW ? ' sw-ph-head' : '')} onClick=${nav.bot} aria-label=${cue ? `${sp.title}, ${s.bot.name} is ${cue}. Open ${s.bot.name}’s page` : `${sp.title}. Open ${s.bot.name}’s page`}>
        <${Face} ...${pipFace(s)} size=${SW ? 44 : 30} activity=${activity} ...${live(s)} />
        <span class="tb-head-t"><b>${sp.title}</b>${cue && html`<small>${cue}</small>`}</span>
      </button>
      <button class="ph-round ph-files" aria-label=${`Files in this Space, ${files.length}`} onClick=${() => setUI({ sheet: 'files' })}>${I.file}${files.length > 0 && html`<span>${files.length}</span>`}</button>
    </header>
    <main class="ph-scroll ph-room" ref=${scroller}>
      ${msgs.length === 0 && sp.status !== 'working' && html`<${EmptyRoom} s=${s} sp=${sp} />`}
      ${groups.map((g) => g.user ? html`<${UserGroup} key=${g.items[0].id} s=${s} m=${g.items[0]} />`
        : html`<div class="g g-bot" key=${g.items[0].id}>${g.items.map((m) => html`<${Item} key=${m.id} s=${s} sp=${sp} m=${m} />`)}</div>`)}
    </main>
    <${Composer} s=${s} sp=${sp} autoFocus=${false} />`;
}

/** Switcher pages: Home is the grid. Safari keeps the brand line; the rail already sits under the status bar. */
function SwPhoneHome({ s }) {
  return html`${SW === 'safari' && html`<header class="ph-nav ph-nav-home"><span class="ph-brand">Botto</span></header>`}<${SwitchHome} s=${s} phone />`;
}

function PhoneBot({ s }) {
  return html`
    <header class="ph-nav">
      ${SW === 'rail' ? html`<span class="ph-nav-pad"></span>`
        : SW === 'tabs' || SW === 'tabbar' || SW === 'icons-phone' ? html`<button class="ph-back" onClick=${() => swOpen(s.selected || 'main')}><svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Back</span></button>`
        : html`<${BackHome} s=${s} current=${null} />`}
      <span class="ph-nav-title">${s.bot.name}’s page</span>
      <span class="ph-nav-pad"></span>
    </header>
    <div class="ph-scroll ph-bot"><${BotRoom} s=${s} platform="phone" /></div>`;
}

// ---------------------------------------------------------------------------
// Sheets (the phone's menus) and the full-screen preview

function Sheet({ title, children, onClose, tall }) {
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); }, []);
  return html`<div class="ph-scrim" onClick=${onClose}></div>
    <section class=${'ph-sheet' + (tall ? ' tall' : '')} role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${ref}>
      <span class="ph-grabber" aria-hidden="true"></span>
      ${children}
    </section>`;
}

function RowSheet({ s, id }) {
  const sp = s.spaces.find((x) => x.id === id);
  if (!sp) return null;
  const close = () => setUI({ sheet: null });
  const item = (label, fn, cls = '') => html`<button class=${'ph-act ' + cls} onClick=${() => { close(); fn(); }}>${label}</button>`;
  return html`<${Sheet} title=${sp.title} onClose=${close}>
    <p class="ph-sheet-t">${sp.title}</p>
    <div class="ph-acts">
      ${item('Open', () => nav.space(sp.id))}
      ${item('Rename', () => setUI({ renaming: sp.id }))}
      ${!sp.main && item(sp.pinned ? 'Unpin' : 'Pin', () => act.pin(sp.id))}
      ${sp.unread && item('Mark as read', () => act.markRead(sp.id))}
      ${!sp.main && item(sp.archived ? 'Restore' : 'Archive', () => act.archive(sp.id), 'danger')}
    </div>
    <button class="ph-act cancel" onClick=${close}>Cancel</button>
  <//>`;
}

function FilesSheet({ s }) {
  const sp = selectedSpace(s);
  const files = sp ? spaceFiles(s, sp.id) : [];
  const close = () => setUI({ sheet: null });
  return html`<${Sheet} title="Files in this Space" onClose=${close}>
    <div class="ph-sheet-head"><h2>Files in this Space</h2><button class="link" onClick=${close}>Done</button></div>
    ${files.length ? html`<ul class="ph-list ph-file-list">${files.map((f) => html`<li><button class="ph-row" onClick=${() => { close(); act.preview(f.id); }}>
      <span class=${'kind kind-' + f.kind}>${I.file}</span><span class="ph-row-t"><b>${f.name}</b><span class="ph-row-pre">${f.role === 'output' ? `Made by ${s.bot.name}` : 'You shared'} · ${KIND[f.kind]}</span></span></button></li>`)}</ul>`
      : html`<p class="quiet-note">No files here yet.</p>`}
  <//>`;
}

function SearchSheet({ s }) {
  const [q, setQ] = useState('');
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); }, []);
  const close = () => setUI({ sheet: null });
  const t = q.trim().toLowerCase();
  const sh = shelf(s);
  const spaces = [sh.main, ...sh.pinned, ...sh.others].filter(Boolean).filter((x) => !t || (x.title + ' ' + x.preview).toLowerCase().includes(t));
  const files = Object.values(FILES).filter((f) => s.conversations[f.space]?.some((m) => m.files?.includes(f.id))).filter((f) => !t || f.name.toLowerCase().includes(t));
  return html`<${Sheet} title="Search spaces and files" onClose=${close} tall>
    <div class="ph-search">${I.search}<input ref=${ref} placeholder="Search spaces and files" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Search spaces and files" /><button class="link" onClick=${close}>Cancel</button></div>
    ${spaces.length > 0 && html`<h3 class="ph-g">Spaces</h3><ul class="ph-list">${spaces.map((sp) => html`<li><button class="ph-row" onClick=${() => { close(); nav.space(sp.id); }}><span class="ph-row-lead">${sp.main ? html`<${Face} ...${pipFace(s)} size=${26} still />` : null}</span><span class="ph-row-t"><b>${sp.title}</b><span class="ph-row-pre">${sp.preview}</span></span></button></li>`)}</ul>`}
    ${files.length > 0 && html`<h3 class="ph-g">Files</h3><ul class="ph-list">${files.map((f) => html`<li><button class="ph-row" onClick=${() => { close(); nav.space(f.space); act.preview(f.id); }}><span class=${'kind kind-' + f.kind}>${I.file}</span><span class="ph-row-t"><b>${f.name}</b><span class="ph-row-pre">${s.spaces.find((x) => x.id === f.space)?.title} · ${KIND[f.kind]}</span></span></button></li>`)}</ul>`}
    ${!spaces.length && !files.length && html`<p class="quiet-note">Nothing called “${q}”.</p>`}
  <//>`;
}

function PhonePreview({ s }) {
  const f = FILES[s.preview];
  if (!f) return null;
  return html`<section class="ph-preview" role="dialog" aria-modal="true" aria-labelledby="ph-pv-t">
    <${StatusBar} />
    <header class="ph-nav">
      <button class="link ph-done" onClick=${act.closePreview}>Done</button>
      <span class="ph-nav-title" id="ph-pv-t">${f.name}</span>
      <button class="ph-round" aria-label="Share" onClick=${() => toast('Prototype: would open the Share sheet')}>${I.share}</button>
    </header>
    <p class="ph-pv-meta">${KIND[f.kind]} · ${f.size} · ${f.made}</p>
    ${f.kind === 'html' && html`<p class="pv-note">${I.shield} Runs isolated and offline — it can’t reach the internet or your phone.</p>`}
    <div class=${'pv-body pv-' + f.kind}><${FileBody} file=${f} /></div>
    <${HomeIndicator} />
  </section>`;
}

// ---------------------------------------------------------------------------

export function PhoneApp() {
  const [s] = useStore();
  useUI();
  const shown = useScreen();
  const id = SW ? (s.view === 'bot' ? 'bot' : s.view === 'space' && selectedSpace(s) ? 'space' : 'home') : shown;
  useEffect(() => { if (SW) swSeed(swScreen()); else seed(screen); }, []);
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') { if (getState().preview) act.closePreview(); else if (ui.sheet) setUI({ sheet: null }); } };
    addEventListener('keydown', h); return () => removeEventListener('keydown', h);
  }, []);
  const sheet = ui.sheet;
  return html`<div class=${'phone win scr-' + id + (s.connection !== 'online' ? ' offline' : '') + (SW ? ` sw sw-${SW}` : '')} style=${`--halo:color-mix(in srgb,${s.bot.color} 26%,transparent)`}>
    <${StatusBar} />
    ${SW === 'rail' && html`<${Rail} s=${s} phone />`}
    ${SW === 'tabbar' ? (id === 'bot' ? html`<${PhoneBot} s=${s} />` : html`<${NativePhone} s=${s} />`) : SW === 'icons-phone' ? (id === 'bot' ? html`<${PhoneBot} s=${s} />` : html`<${FourPhone} s=${s} />`) : SW === 'tabs' ? (id === 'bot' ? html`<${PhoneBot} s=${s} />` : html`<${OnePhone} s=${s} />`) : id === 'home' ? (SW ? html`<${SwPhoneHome} s=${s} />` : html`<${PhoneHome} s=${s} />`) : id === 'space' ? html`<${PhoneSpace} s=${s} />` : html`<${PhoneBot} s=${s} />`}
    <${HomeIndicator} />
    ${sheet?.kind === 'row' && html`<${RowSheet} s=${s} id=${sheet.id} />`}
    ${sheet === 'files' && html`<${FilesSheet} s=${s} />`}
    ${sheet === 'search' && html`<${SearchSheet} s=${s} />`}
    ${s.preview && html`<${PhonePreview} s=${s} />`}
    ${ui.toast && html`<div class="toast ph-toast" role="status" key=${ui.toast.k}>${ui.toast.msg}</div>`}
  </div>`;
}
