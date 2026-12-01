// PROTOTYPE ONLY. Direction A — "Home": the bot's face is where you arrive; each Space is a room.
import {
  html, useState, useEffect, useRef, useLayoutEffect, useStore, act, getState, PARAMS,
  shelf, selectedSpace, allFiles, activityOf, STATUS_WORDS, FILES, MODELS, Markdown, FileBody,
  FakeQR, useCountdown, Face, FaceShapes, FaceColors, STILL,
} from '../shared/core.js';
import { SW, swInit, swSeed, swKeys, swGrid, swStepFromUrl, SwitchHome, SafariBar, Rail, useSwGestures } from './switcher.js';
import { OneSidebar, OneHome, OneCorner, OneHeader, useEnterSlide } from './one.js';
import { MorphMac } from './five.js';
/** A·3 and A·4 on the Mac and iPad share the Muse-style header, the message pill and the slide. */
const MUSE = () => SW === 'sidebar' || SW === 'dock' || SW === 'ipad';

// ---------------------------------------------------------------------------
// Local UI state (overlays, menus) — not part of the fake BottoService.

export let ui = { palette: false, drawer: false, menu: null, toast: null, pairUnder: 'home', archivedOpen: false, renaming: null, nameOpen: false, askMain: false, lastEdited: null };
const uiListeners = new Set();
export const setUI = (p) => { ui = { ...ui, ...(typeof p === 'function' ? p(ui) : p) }; uiListeners.forEach((l) => l()); };
export function useUI() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); uiListeners.add(l); return () => uiListeners.delete(l); }, []);
  return ui;
}
let toastTimer = 0;
export const toast = (msg) => { clearTimeout(toastTimer); setUI({ toast: { msg, k: Date.now() } }); toastTimer = setTimeout(() => setUI({ toast: null }), 2400); };
export const focusSoon = (id) => setTimeout(() => document.getElementById(id)?.focus(), 40);

export const BUSY = ['thinking', 'tools', 'replying'];
export const KIND = { markdown: 'Document', image: 'Image', text: 'Spreadsheet', html: 'Web page', pdf: 'PDF' };
export const openRequests = (s, id) => (s.conversations[id] || []).filter((m) => m.role === 'request' && !m.request.answered);

export const nav = {
  home() {
    const st = getState().step;
    act.show('home'); setUI({ drawer: false, nameOpen: false });
    if (['new', 'bot', 'pair', 'approval', 'files', 'preview', 'first'].includes(st)) act.setStep('return');
  },
  space(id) {
    act.open(id); setUI({ drawer: false });
    const s = getState();
    if (openRequests(s, id).length) act.setStep('approval');
    else if (id === 'kitchen' && s.conversations.kitchen?.some((m) => m.files?.includes('quote'))) act.setStep('files');
  },
  newSpace() { act.newSpacePage(); setUI({ nameOpen: true, askMain: false, drawer: false }); act.setStep('new'); focusSoon('home-ask'); },
  bot() { act.show('bot'); setUI({ drawer: false }); act.setStep('bot'); },
  pair() {
    const v = getState().view;
    if (v === 'pair') return;
    setUI({ pairUnder: v === 'space' ? 'space' : v === 'bot' ? 'bot' : 'home', palette: false });
    act.show('pair'); act.setStep('pair');
  },
  closePair() { act.show(ui.pairUnder); },
  preview(id) { act.preview(id); act.setStep('preview'); },
  closePreview() { act.closePreview(); if (getState().step === 'preview') act.setStep('files'); },
};

/** After the prototype shell (or ?step=) seeds a step, place it in this direction's layout. */
function afterGo(step) {
  setUI({ palette: false, drawer: false, menu: null, renaming: null, nameOpen: step === 'new', askMain: false, pairUnder: 'home', archivedOpen: false });
  if (step === 'return') act.show('home');
  if (step === 'launch') act.startEngine();
  if (step === 'new') focusSoon('home-ask');
}
export function start() {
  if (SW) {
    swInit('mac');
    let last = hashParams().get('step');
    addEventListener('hashchange', () => { const st = hashParams().get('step'); if (st && st !== last) { last = st; swSeed(st); } });
  }
  addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-go') setTimeout(() => (SW ? swSeed : afterGo)(e.data.step), 0); });
}
const hashParams = () => new URLSearchParams(location.hash.slice(1));

// ---------------------------------------------------------------------------
// Icons (drawn for their size; stroke follows currentColor)

export const I = {
  search: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m10.4 10.4 3.4 3.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  phone: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="4.2" y="1.6" width="7.6" height="12.8" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7 12h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  clip: html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10.5 4.5 5.6 9.4a1.5 1.5 0 0 0 2.1 2.1l5-5a3 3 0 0 0-4.2-4.2l-5 5a4.5 4.5 0 0 0 6.4 6.4l4.2-4.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  up: html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 13V3.5M3.8 7.6 8 3.4l4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  stop: html`<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2.4" fill="currentColor"/></svg>`,
  pin: html`<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M9.8 1.8 14.2 6.2l-2 .6-2.7 2.7-.3 3-1.4 1.4L5.6 11.7 2.5 14.8 1.2 13.5l3.1-3.1L2.1 8.2l1.4-1.4 3-.3 2.7-2.7.6-2Z" fill="currentColor"/></svg>`,
  more: html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="12.5" cy="8" r="1.4" fill="currentColor"/></svg>`,
  x: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  check: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.4 8.4 3 3 6.2-6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  wrench: html`<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M14.3 4.2 11.8 6.7 9.3 4.2l2.5-2.5a4 4 0 0 0-5.1 5.1L1.8 11.7a1.7 1.7 0 0 0 2.5 2.5l4.9-4.9a4 4 0 0 0 5.1-5.1Z" fill="currentColor"/></svg>`,
  plus: html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  chev: html`<svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  folder: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1.8 4.2c0-.8.6-1.4 1.4-1.4h3l1.4 1.6h5.2c.8 0 1.4.6 1.4 1.4v6.2c0 .8-.6 1.4-1.4 1.4H3.2c-.8 0-1.4-.6-1.4-1.4Z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  share: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 10V2M5 4.8 8 1.8l3 3M4 7H3.4c-.7 0-1.2.5-1.2 1.2v5c0 .7.5 1.2 1.2 1.2h9.2c.7 0 1.2-.5 1.2-1.2v-5c0-.7-.5-1.2-1.2-1.2H12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shield: html`<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 1.6 13.2 3.5v4c0 3.3-2.2 5.9-5.2 6.9-3-1-5.2-3.6-5.2-6.9v-4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="m5.7 8 1.6 1.6 3-3.1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  copy: html`<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="5.2" y="5.2" width="8.6" height="8.6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.6 3.2V3a1.2 1.2 0 0 0-1.2-1.2H3.2A1.2 1.2 0 0 0 2 3v6.2c0 .7.5 1.2 1.2 1.2h.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  term: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.6" y="2.6" width="12.8" height="10.8" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m4.5 6.4 2 1.7-2 1.7M8.4 10h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  bell: html`<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4 11.2V7.4a4 4 0 0 1 8 0v3.8l1.2 1.3H2.8ZM6.5 14h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  home: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2.4 7.2 8 2.6l5.6 4.6v6c0 .5-.4.9-.9.9H9.8v-3.6H6.2v3.6H3.3a.9.9 0 0 1-.9-.9Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
  qbubble: html`<svg class="qb" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.6c3.6 0 6.4 2.4 6.4 5.4S11.6 12.5 8 12.5c-.6 0-1.2-.1-1.8-.2L2.9 14.3l.8-2.9C2.4 10.4 1.6 8.8 1.6 7 1.6 4 4.4 1.6 8 1.6Z" fill="currentColor"/><path d="M6.4 5.6a1.6 1.6 0 1 1 2.3 1.4c-.5.3-.7.6-.7 1.1v.2" fill="none" stroke="var(--on-accent)" stroke-width="1.35" stroke-linecap="round"/><circle cx="8" cy="10" r=".8" fill="var(--on-accent)"/></svg>`,
  arrowUR: html`<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 11 11 5M6 4.6h5.4V10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  file: html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.6 1.8h5.6l3.2 3.2v8.2c0 .6-.4 1-1 1H3.6c-.6 0-1-.4-1-1V2.8c0-.6.4-1 1-1Z M9 1.8V5.2h3.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
};

// ---------------------------------------------------------------------------
// Shared little pieces

export const pipFace = (s, extra = {}) => ({ shape: s.bot.shape, color: s.bot.color, ...extra });
export const live = (s) => ({ reaction: s.reaction, reactionKey: s.reactionKey });
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const list = (a) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
export function grow(el, max = 200) { if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, max) + 'px'; }

/** The bot speaks: a face and a speech bubble. Used for greetings, guidance and every error. */
export function Says({ s, size = 44, activity, still = false, cls = '', children, reaction }) {
  return html`<div class=${`says ${cls}`}>
    <${Face} ...${pipFace(s)} size=${size} activity=${activity} still=${still} ...${reaction ? live(s) : {}} />
    <div class="bubble">${children}</div>
  </div>`;
}

export function Beads({ n = 5 }) {
  return html`<span class=${'beads' + (STILL ? ' still' : '')} aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<i style=${`--i:${i}`}></i>`)}</span>`;
}

// ---------------------------------------------------------------------------
// Toolbar (title strip with traffic lights)

function Toolbar({ s, where }) {
  const sh = shelf(s);
  const sp = selectedSpace(s);
  const need = newsElsewhere(s, where === 'space' ? s.selected : null);
  const files = sp ? spaceFiles(s, sp.id) : [];
  const paired = s.pairing.paired.length > 0;
  const bare = where === 'bare';
  const [activity, cue] = sp ? headerCue(s, sp) : ['idle', null];
  return html`<header class=${'tb' + (bare ? ' tb-bare' : '')}>
    <div class="lights" aria-hidden="true"><i></i><i></i><i></i></div>
    ${!bare && html`
      <div class="tb-left">
        ${SW !== 'rail' && html`<button class=${'tb-home' + (where === 'home' ? ' on' : '')} aria-current=${where === 'home' ? 'page' : null} onClick=${nav.home}
          title=${SW ? 'Every Space (⌘⇧\\)' : null} aria-keyshortcuts=${SW ? 'Meta+Shift+Backslash' : null}>
          ${SW ? SW_GRID_ICON : I.home}<span>${SW ? 'Spaces' : 'Home'}</span>
          ${where !== 'home' && need > 0 && html`<span class="badge" aria-label=${`${need} ${need === 1 ? 'Space has' : 'Spaces have'} something for you`}>${need}</span>`}
        </button>`}
      </div>
      <div class="tb-center">
        ${where === 'space' && sp && html`
          <button class="tb-head" onClick=${nav.bot} title=${`Open ${s.bot.name}’s page`} aria-label=${cue ? `${sp.title}, ${s.bot.name} is ${cue}. Open ${s.bot.name}’s page` : `${sp.title}. Open ${s.bot.name}’s page`}>
            <${Face} ...${pipFace(s)} size=${SW ? 44 : 32} activity=${activity} ...${live(s)} />
            <span class="tb-head-t"><b>${sp.title}</b>${cue && html`<small>${cue}</small>`}</span>
          </button>
          ${files.length > 0 && html`<button class=${'tb-files' + (ui.drawer ? ' on' : '')} aria-expanded=${ui.drawer} onClick=${() => setUI({ drawer: !ui.drawer })}>${I.file}${files.length} ${files.length === 1 ? 'file' : 'files'}</button>`}`}
        ${where === 'bot' && html`<h1 class="tb-title"><span>${s.bot.name}’s page</span></h1>`}
      </div>
      <div class="tb-right">
        ${SW ? html`<button class="tb-jump" onClick=${() => swGrid({ focusField: true })} aria-keyshortcuts="Meta+K">${I.search}<span>Find or start a Space</span><kbd>⌘K</kbd></button>`
          : html`<button class="tb-jump" onClick=${() => setUI({ palette: true })} aria-keyshortcuts="Meta+K">${I.search}<span>Search spaces and files</span><kbd>⌘K</kbd></button>`}
        <button class=${'tb-phone' + (s.view === 'pair' ? ' on' : '')} onClick=${nav.pair} aria-label=${paired ? 'Phone, paired' : 'Phone, not paired'}>${I.phone}<span>Phone</span>${paired && html`<i class="ok-dot" aria-hidden="true"></i>`}</button>
      </div>`}
  </header>`;
}

const SW_GRID_ICON = html`<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="9" y="2" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="2" y="9" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="9" y="9" width="5" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
/** Spaces other than the current one that need you or have something new: the Home badge on Mac and phone. */
export const newsElsewhere = (s, current) => shelf(s).away.filter((x) => x.id !== current).length;

/** Mobile's T3ActivityCue words, shown under the Space title in the action colour. */
export const CUE = { thinking: 'thinking…', tools: 'using tools…', replying: 'replying…', working: 'working…', waiting: 'waiting on you', offline: 'offline', error: 'hit a snag' };
export function headerCue(s, sp) {
  if (s.connection !== 'online') return ['offline', CUE.offline];
  const busy = sp.status === 'working';
  if (busy) { const a = BUSY.includes(s.botStatus) ? s.botStatus : 'working'; return [a, CUE[a]]; }
  if (openRequests(s, sp.id).length || sp.needsYou || (s.uncertain?.spaceId === sp.id)) return ['waiting', CUE.waiting];
  return ['idle', null];
}

/** Mobile's T3TimeLabel.compact over the seeded stamps (seed "now" is 9:20 AM today). */
export function compact(t = '') {
  if (/^now$/i.test(t)) return 'now';
  const m = t.match(/^(\d+):(\d\d) (AM|PM)$/);
  if (m) {
    const d = (9 * 60 + 20) - (((+m[1]) % 12 + (m[3] === 'PM' ? 12 : 0)) * 60 + (+m[2]));
    return d < 1 ? 'now' : d < 60 ? `${d}m` : `${Math.floor(d / 60)}h`;
  }
  if (/^Yesterday/.test(t)) return 'Yesterday';
  return t.replace(/ \d+:\d\d (AM|PM)$/, '');
}

// ---------------------------------------------------------------------------
// First run: launch → setup → provider

function Launch({ s }) {
  const [awake, setAwake] = useState(STILL);
  useEffect(() => { const t = setTimeout(() => setAwake(true), 700); return () => clearTimeout(t); }, []);
  return html`<main class="fr launch" aria-busy="true">
    <div class="trio" aria-hidden="true">
      <span class="trio-side l"><${Face} shape="blob" color="#8b5cf6" size=${68} activity="sleeping" still /></span>
      <span class="trio-mid"><span class="halo"></span><${Face} shape="squircle" color="#f97316" size=${124} activity=${awake ? 'idle' : 'sleeping'} reaction=${awake ? 'happy' : null} reactionKey=${awake ? 1 : 0} /></span>
      <span class="trio-side r"><${Face} shape="circle" color="#14b8a6" size=${68} activity="sleeping" still /></span>
    </div>
    <p class="wordmark">Botto</p>
    <p class="fr-sub" role="status">Getting ${s.bot.name} ready…</p>
    <${Beads} />
  </main>`;
}

function Setup() {
  const [name, setName] = useState('Pip');
  const [shape, setShape] = useState('mug');
  const [color, setColor] = useState('#f97316');
  const [k, setK] = useState(0);
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const pick = (fn) => (v) => { fn(v); setK((n) => n + 1); };
  const go = () => act.setUpBot(name, shape, color);
  const shown = name.trim() || 'your bot';
  return html`<main class="fr setup">
    <h1 class="fr-title">Meet your new bot</h1>
    <p class="fr-sub">Give it a name and a face. You can change both whenever you like.</p>
    <div class="setup-face" style=${`--halo:color-mix(in srgb,${color} 26%,transparent)`}><span class="halo"></span><${Face} shape=${shape} color=${color} size=${150} reaction=${k ? 'happy' : null} reactionKey=${k} label=${`${shown}’s face`} /></div>
    <label class="sr" for="bot-name">Name</label>
    <input id="bot-name" ref=${ref} class="setup-name" value=${name} maxlength="24" autocomplete="off" spellcheck="false"
      onInput=${(e) => setName(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') go(); }} aria-describedby="name-note" />
    <p class="name-note" id="name-note">Its main space gets this name too.</p>
    <${FaceShapes} value=${shape} color=${color} onPick=${pick(setShape)} size=${34} className="face-shapes setup-shapes" />
    <${FaceColors} value=${color} onPick=${pick(setColor)} className="face-colors setup-colors" />
    <button class="btn primary lg" onClick=${go}>Say hello to ${shown}</button>
  </main>`;
}

function Provider({ s }) {
  const claude = s.providers[0], codex = s.providers[1];
  const copy = (t) => { navigator.clipboard?.writeText(t).catch(() => {}); toast('Copied'); };
  return html`<main class="fr provider">
    <${Says} s=${s} size=${116} activity=${s.checkingProviders ? 'thinking' : 'sleeping'} cls="says-lg">
      <h1>${s.bot.name} needs a brain</h1>
      <p>I think with an AI model that lives on your Mac. Sign in to one and I’m ready to go.</p>
    <//>
    <div class="prov-cards">
      <article class="prov">
        <header><span class="prov-mark" aria-hidden="true">C</span><div><h2>Claude</h2><p class="prov-state warm">${claude.status}</p></div></header>
        <p>Run this in Terminal, sign in, then come back:</p>
        <div class="cmd"><code>${claude.command}</code><button class="btn sm soft" onClick=${() => copy(claude.command)}>${I.copy} Copy</button></div>
        <button class="btn soft" onClick=${() => toast('Prototype: would open Terminal')}>${I.term} Open Terminal</button>
      </article>
      <article class="prov">
        <header><span class="prov-mark alt" aria-hidden="true">X</span><div><h2>Codex</h2><p class="prov-state">${codex.status}</p></div></header>
        <p>Install Codex, sign in once, and ${s.bot.name} can use it too.</p>
        <span class="grow"></span>
        <button class="btn soft" onClick=${() => toast('Prototype: would open the Codex download page')}>Get Codex</button>
      </article>
    </div>
    <div class="prov-foot">
      <button class="btn primary lg" onClick=${act.checkProviders} disabled=${s.checkingProviders}>${s.checkingProviders ? 'Checking…' : 'Check again'}</button>
      <p class="hint">Signed in already? Check again and we’re off.</p>
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------
// Errors that replace the window

const LOG = `[9:20:01] Starting Pip on 127.0.0.1:3774
[9:20:01] error: listen EADDRINUSE: address already in use 127.0.0.1:3774
[9:20:01] Another process (pid 4821, "node") owns this port.
[9:20:02] Pip stopped.`;

function EngineTrouble({ s }) {
  const [details, setDetails] = useState(false);
  const failed = s.engine === 'failed';
  const retry = () => { act.retryEngine(); act.show('home'); setDetails(false); };
  return html`<main class="center">
    <${Says} s=${s} size=${150} activity=${failed ? 'error' : 'thinking'} cls="says-lg">
      ${failed ? html`
        <h1>${s.bot.name} couldn’t start</h1>
        <p>${s.engineReason}</p>
        <div class="acts">
          <button class="btn primary" onClick=${retry}>Try again</button>
          <button class="btn ghost" aria-expanded=${details} onClick=${() => setDetails(!details)}>${details ? 'Hide details' : 'Show details'}</button>
        </div>
        ${details && html`<pre class="log" aria-label="Server log">${LOG.replaceAll('Pip', s.bot.name)}</pre>`}` : html`
        <h1 role="status">Trying again…</h1>
        <p>Give me a second.</p>
        <${Beads} />`}
    <//>
  </main>`;
}

function ConnBubble({ s }) {
  const re = s.connection === 'reconnecting';
  return html`<div class="conn" role="status">
    <${Says} s=${s} size=${30} activity=${re ? 'thinking' : 'offline'} cls="says-sm">
      <span>${re ? `Reconnecting to ${s.bot.name}…` : `Lost connection to ${s.bot.name}. Your draft is safe.`}</span>
      ${!re && html`<button class="btn primary sm" onClick=${act.reconnect}>Reconnect</button>`}
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------
// Home

export function summary(s, sh) {
  const need = sh.needsYou.map((x) => x.title);
  const news = sh.away.filter((x) => !x.needsYou && !x.main).map((x) => x.title);
  const work = s.spaces.filter((x) => x.status === 'working' && !x.archived && !x.needsYou).map((x) => x.title);
  const out = [];
  if (need.length) out.push(`${list(need)} ${need.length > 1 ? 'need' : 'needs'} a decision from you.`);
  const rest = [];
  if (news.length) rest.push(`there’s news in ${list(news)}`);
  if (work.length) rest.push(`I’m still busy with ${list(work)}`);
  if (rest.length) { const t = rest.join(', and '); out.push(t[0].toUpperCase() + t.slice(1) + '.'); }
  if (!s.spaces.some((x) => !x.main)) return 'It’s just us so far. Tell me what you’re working on and I’ll give it its own Space.';
  return out.length ? out.join(' ') : 'All caught up. What’s next?';
}

function Home({ s }) {
  const sh = shelf(s);
  const cards = sh.needsYou.flatMap((sp) => {
    const open = openRequests(s, sp.id);
    return open.length ? open.map((m) => ({ sp, m })) : [{ sp, m: null }];
  });
  const notes = [...sh.away.filter((x) => !x.needsYou), ...s.spaces.filter((x) => x.status === 'working' && !x.archived && !x.needsYou && !x.unread)];
  const paired = s.pairing.paired.length > 0;
  return html`<main class="home scroll">
    <div class="home-in">
      <section class="hero" aria-label="Home">
        <div class="hero-pair">
          <button class="hero-face" onClick=${nav.bot} aria-label=${`Open ${s.bot.name}’s page`}>
            <span class="halo"></span>
            <${Face} ...${pipFace(s)} size=${150} activity=${activityOf(s)} ...${live(s)} />
          </button>
          <div class="bubble hero-bubble">
            <h1>${greeting()}</h1>
            <p>${summary(s, sh)}</p>
          </div>
        </div>
        <${Ask} s=${s} />
      </section>

      <div class="band">
        <section class="needs" aria-labelledby="h-needs">
          <h2 id="h-needs" class="sec">Needs you ${cards.length > 0 && html`<span class="count">${cards.length}</span>`}</h2>
          ${cards.length ? html`<div class="need-list">${cards.map((c) => html`<${NeedCard} key=${c.m?.id || c.sp.id} s=${s} sp=${c.sp} m=${c.m} />`)}</div>`
            : html`<p class="quiet-note">Nothing needs you right now. I’ll put questions here when they come up.</p>`}
        </section>
        <section class="away" aria-labelledby="h-away">
          <h2 id="h-away" class="sec">While you were away</h2>
          ${notes.length ? html`<ul class="notes">${notes.map((sp) => html`<li key=${sp.id}>
              <button class="note" onClick=${() => nav.space(sp.id)}>
                <span class="note-mark">${sp.main ? html`<${Face} ...${pipFace(s)} size=${22} still />` : sp.status === 'working' ? html`<span class="mini-dots" aria-label="Working"><i></i><i></i><i></i></span>` : null}</span>
                <span class="note-text"><b class=${sp.unread ? 'unread' : ''}>${sp.main ? 'Main Space' : sp.title}</b><${RowPreview} sp=${sp} cls="note-pre" /></span>
                ${sp.unread ? html`<span class="dot note-dot" aria-label="Unread"></span>` : html`<time>${compact(sp.updated)}</time>`}
              </button></li>`)}</ul>`
            : html`<p class="quiet-note">Nothing new since you looked.</p>`}
          ${!paired && html`<button class="take" onClick=${nav.pair}>
            <span class="take-phone" aria-hidden="true"><i></i></span>
            <span><b>Take ${s.bot.name} with you</b><span>Pair your iPhone in a few seconds.</span></span>
          </button>`}
        </section>
      </div>

      <section class="spaces" aria-labelledby="h-spaces">
        <h2 id="h-spaces" class="sec">Spaces</h2>
        <div class="tiles">
          ${sh.main && html`<${Tile} s=${s} sp=${sh.main} />`}
          ${sh.pinned.map((sp) => html`<${Tile} key=${sp.id} s=${s} sp=${sp} />`)}
          ${sh.others.map((sp) => html`<${Tile} key=${sp.id} s=${s} sp=${sp} />`)}
          <button class="tile tile-new" onClick=${nav.newSpace} aria-keyshortcuts="Meta+N">${I.plus}<span>New space</span><kbd>⌘N</kbd></button>
        </div>
        ${sh.archived.length > 0 && html`<div class="archived">
          <button class="link quiet" aria-expanded=${ui.archivedOpen} onClick=${() => setUI({ archivedOpen: !ui.archivedOpen })}>Archived · ${sh.archived.length} ${I.chev}</button>
          ${ui.archivedOpen && html`<ul class="arch-list">${sh.archived.map((sp) => html`<li key=${sp.id}>
            <button class="arch-open" onClick=${() => nav.space(sp.id)}><b>${sp.title}</b><span>${sp.preview}</span></button>
            <button class="btn sm ghost" onClick=${() => act.archive(sp.id)}>Restore</button></li>`)}</ul>`}
        </div>`}
      </section>
    </div>
  </main>`;
}

export function Ask({ s }) {
  const ns = s.newSpace;
  const ref = useRef();
  const askMain = ui.askMain;
  const nameOpen = (ui.nameOpen || s.view === 'new') && !askMain;
  useLayoutEffect(() => grow(ref.current, 160), [ns.text]);
  const blocked = s.connectionNotice === 'new' || (askMain && s.connectionNotice === 'main');
  const go = () => {
    const t = ns.text.trim();
    if (!t) return;
    if (s.connection !== 'online') {
      if (askMain) act.send('main', t); else act.startSpace(t, ns.name);
      if (s.connection === 'lost') act.reconnect();
      return;
    }
    if (askMain) { act.send('main', t); act.setNewSpace({ text: '', name: '' }); setUI({ askMain: false }); nav.space('main'); return; }
    const id = act.startSpace(t, ns.name);
    if (id) { setUI({ nameOpen: false }); nav.space(id); }
  };
  return html`<div class=${'ask' + (s.view === 'new' ? ' ask-new' : '')}>
    ${nameOpen && html`<div class="ask-name-row">
      <label class="sr" for="ask-name">Name this space</label>
      <input id="ask-name" class="ask-name" placeholder="Name this space (optional)" value=${ns.name} autocomplete="off"
        onInput=${(e) => act.setNewSpace({ name: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); ref.current?.focus(); } }} />
    </div>`}
    <label class="sr" for="home-ask">${askMain ? `Ask ${s.bot.name} in the Main Space` : 'Start a new Space'}</label>
    <textarea id="home-ask" ref=${ref} rows="1" placeholder=${askMain ? `Message ${s.bot.name}` : 'What are we getting into?'} value=${ns.text}
      onInput=${(e) => { act.setNewSpace({ text: e.target.value }); grow(e.target, 160); }}
      onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } }}></textarea>
    <div class="ask-row">
      <div class="seg" role="radiogroup" aria-label="Where it goes">
        <button role="radio" aria-checked=${!askMain} onClick=${() => setUI({ askMain: false })}>${I.plus} New space</button>
        <button role="radio" aria-checked=${askMain} onClick=${() => setUI({ askMain: true })}><${Face} ...${pipFace(s)} size=${14} still /> <span class="ask-in">Ask in</span>Main Space</button>
      </div>
      ${!askMain && !nameOpen && html`<button class="link" onClick=${() => { setUI({ nameOpen: true }); focusSoon('ask-name'); }}>Name it</button>`}
      <span class="grow"></span>
      ${blocked ? html`<span class="beside" role="status">Reconnecting…</span>` : html`<span class="hint">↵ to ${askMain ? 'send' : 'start'}</span>`}
      <button class="send" aria-label=${askMain ? 'Send' : 'Start space'} disabled=${!ns.text.trim()} onClick=${go}>${I.up}</button>
    </div>
  </div>`;
}

export function NeedCard({ s, sp, m }) {
  if (m) return html`<${RequestCard} s=${s} sp=${sp} m=${m} where="home" />`;
  return html`<div class="req req-home">
    <div class="req-top"><span class="needs-label">${I.qbubble}Needs you</span><time>${compact(sp.updated)}</time></div>
    <h3>${sp.title}</h3><p>${sp.preview}</p>
    <div class="choices"><button class="choice" onClick=${() => nav.space(sp.id)}><span>Open ${sp.title}</span>${I.arrowUR}</button></div>
  </div>`;
}

/** Mobile RequestCard: peach surface, action border, "Needs you", title, body, stacked choices (first is the go-ahead). */
export function RequestCard({ s, sp, m, where }) {
  const r = m.request;
  const [text, setText] = useState('');
  const blocked = s.connectionNotice === sp.id;
  const pick = (o) => {
    act.answer(sp.id, m.id, o);
    const after = getState();
    if (where === 'home' && after.connection === 'online' && !openRequests(after, sp.id).length) toast(`Thanks — ${s.bot.name}’s on it in ${sp.title}`);
  };
  return html`<div class=${'req' + (where === 'home' ? ' req-home' : '')} role="group" aria-label=${r.title}>
    <div class="req-top">
      <span class="needs-label">${I.qbubble}Needs you</span>
      ${where === 'home' && html`<button class="req-where" onClick=${() => nav.space(sp.id)} aria-label=${`Open ${sp.title}`}>${sp.title} · ${compact(m.at)}</button>`}
    </div>
    <h3>${r.title}</h3>
    ${r.detail && html`<p>${r.detail}</p>`}
    ${r.command && html`<code class="req-cmd" title=${r.command}>${r.command}</code>`}
    <div class="choices">${r.options.map((o) => html`<button class="choice" onClick=${() => pick(o)}><span>${o}</span>${I.arrowUR}</button>`)}</div>
    ${r.kind === 'question' && html`<form class="req-answer" onSubmit=${(e) => { e.preventDefault(); if (text.trim()) pick(text.trim()); }}>
      <input aria-label="Write your answer" placeholder="Write your answer" value=${text} onInput=${(e) => setText(e.target.value)} />
      <button class="send" aria-label="Submit answer" disabled=${!text.trim()}>${I.up}</button>
    </form>`}
    ${blocked && html`<p class="beside" role="status">Reconnecting… answer again once ${s.bot.name} is back.</p>`}
  </div>`;
}

export function Tile({ s, sp }) {
  const renaming = ui.renaming === sp.id;
  const openMenu = (x, y) => setUI({ menu: { id: sp.id, x, y } });
  return html`<div class=${'tile' + (sp.main ? ' tile-main' : '') + (sp.unread ? ' unread' : '')} onContextMenu=${(e) => { e.preventDefault(); openMenu(e.clientX, e.clientY); }}>
    ${sp.main && html`<div class="tile-face"><${Face} ...${pipFace(s)} size=${64} still /></div>`}
    <div class="tile-top">
      ${sp.main && html`<span class="tile-kicker">Main Space</span>`}
      ${renaming ? html`<${RenameField} sp=${sp} />`
        : html`<h3><button class="tile-open" onClick=${() => nav.space(sp.id)}>${sp.title}</button></h3>`}
    </div>
    <${RowPreview} sp=${sp} cls="tile-pre" />
    <div class="tile-foot">
      ${sp.status === 'working' && html`<span class="tag tag-work"><span class="mini-dots" aria-hidden="true"><i></i><i></i><i></i></span>Working</span>`}
      ${sp.pinned && html`<span class="pinned" aria-label="Pinned">${I.pin}</span>`}
      <span class="grow"></span>
      ${sp.unread ? html`<span class="dot" aria-label="Unread"></span>` : html`<time>${compact(sp.updated)}</time>`}
    </div>
    <button class="tile-more" aria-label=${`More for ${sp.title}`} aria-haspopup="menu" onClick=${(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu(r.right - 180, r.bottom + 6); }}>${I.more}</button>
  </div>`;
}

/** Mobile row preview: "Waiting on you: …" in the action colour when the Space needs you. */
export function RowPreview({ sp, cls }) {
  return sp.needsYou
    ? html`<p class=${cls + ' waiting'}>${I.qbubble}<span>Waiting on you: ${sp.preview}</span></p>`
    : html`<p class=${cls}>${sp.preview || 'Nothing here yet.'}</p>`;
}

export function RenameField({ sp }) {
  const ref = useRef();
  const done = useRef(false);
  useLayoutEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const save = () => { if (done.current) return; done.current = true; act.rename(sp.id, ref.current.value); setUI({ renaming: null }); };
  return html`<input ref=${ref} class="tile-rename" aria-label="Space name" value=${sp.title}
    onKeyDown=${(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); done.current = true; setUI({ renaming: null }); } }} onBlur=${save} />`;
}

function Menu({ s }) {
  const m = ui.menu;
  const ref = useRef();
  useLayoutEffect(() => { ref.current?.querySelector('button')?.focus(); }, [m?.id]);
  if (!m) return null;
  const sp = s.spaces.find((x) => x.id === m.id);
  if (!sp) return null;
  const close = () => setUI({ menu: null });
  const item = (label, fn) => html`<button role="menuitem" onClick=${() => { close(); fn(); }}>${label}</button>`;
  const x = Math.min(m.x, innerWidth - 196), y = Math.min(m.y, innerHeight - 190);
  const keys = (e) => {
    const b = [...ref.current.querySelectorAll('button')]; const i = b.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); }
  };
  return html`<div class="catch" onClick=${close} onContextMenu=${(e) => { e.preventDefault(); close(); }}></div>
    <div class="menu" role="menu" aria-label=${sp.title} ref=${ref} style=${`left:${x}px;top:${y}px`} onKeyDown=${keys}>
      ${item('Open', () => nav.space(sp.id))}
      ${item('Rename', () => setUI({ renaming: sp.id }))}
      ${!sp.main && item(sp.pinned ? 'Unpin' : 'Pin', () => act.pin(sp.id))}
      ${sp.unread && item('Mark as read', () => act.markRead(sp.id))}
      ${!sp.main && html`<hr />`}
      ${!sp.main && item(sp.archived ? 'Restore' : 'Archive', () => act.archive(sp.id))}
    </div>`;
}

// ---------------------------------------------------------------------------
// Space room

export function spaceFiles(s, id) {
  const ids = new Set();
  (s.conversations[id] || []).forEach((m) => (m.files || []).forEach((f) => FILES[f] && ids.add(f)));
  return [...ids].map((f) => FILES[f]);
}

function Room({ s, sp }) {
  const msgs = s.conversations[sp.id] || [];
  const scroller = useRef();
  const working = sp.status === 'working';
  const streaming = msgs.some((m) => m.streaming);
  const liveAct = working ? (BUSY.includes(s.botStatus) ? s.botStatus : 'working') : null;

  const groups = [];
  msgs.forEach((m) => {
    const last = groups.at(-1);
    if (m.role === 'user') groups.push({ user: true, items: [m] });
    else if (last && !last.user) last.items.push(m);
    else groups.push({ user: false, items: [m] });
  });
  if (liveAct && !streaming) {
    const last = groups.at(-1);
    const item = { id: 'live-ind', role: 'live' };
    if (last && !last.user) last.items.push(item); else groups.push({ user: false, items: [item] });
  }
  const sig = msgs.length + ':' + (msgs.at(-1)?.text?.length || 0) + ':' + s.botStatus + ':' + (s.uncertain ? 1 : 0);
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [sig, sp.id]);

  const roomRef = useRef();
  useSwGestures(roomRef, SW === 'safari');
  const enterRef = useRef();
  useEnterSlide(enterRef, s, MUSE() ? sp : null);
  return html`<main class="room" ref=${roomRef}>
    ${MUSE() && html`<${OneHeader} s=${s} sp=${sp} />`}
    <div class="room-scroll scroll" ref=${scroller}>
      <div class="col" ref=${enterRef}>
        ${msgs.length === 0 && !working && html`<${EmptyRoom} s=${s} sp=${sp} />`}
        ${groups.map((g, gi) => g.user
          ? html`<${UserGroup} key=${g.items[0].id} s=${s} m=${g.items[0]} />`
          : html`<div class="g g-bot" key=${g.items[0].id}>${g.items.map((m) => html`<${Item} key=${m.id} s=${s} sp=${sp} m=${m} />`)}</div>`)}
      </div>
    </div>
    ${SW === 'safari' ? html`<div class="sw-dock"><${SafariBar} s=${s} sp=${sp} /><${Composer} s=${s} sp=${sp} /></div>` : html`<${Composer} s=${s} sp=${sp} pill=${MUSE()} />`}
    ${ui.drawer && html`<${FilesDrawer} s=${s} sp=${sp} />`}
  </main>`;
}



export function EmptyRoom({ s, sp }) {
  const ideas = sp.main
    ? [`Hi ${s.bot.name}! What can you help me with?`, 'Plan my week with me', 'Help me start a new project']
    : ['Give me a plan to start', 'What do you need from me?'];
  return html`<div class="empty">
    <div class="empty-face"><span class="halo"></span><${Face} ...${pipFace(s)} size=${104} ...${live(s)} /></div>
    <h2>${sp.main ? `Say hi to ${s.bot.name}` : 'A fresh Space'}</h2>
    <p>${sp.main ? 'This is your Main Space — the place you two catch up. Try one of these:' : 'Tell me what this is about and I’ll take it from there.'}</p>
    <div class="ideas">${ideas.map((t, i) => html`<button class=${'idea' + (i === 0 ? ' first' : '')} onClick=${() => act.send(sp.id, t)}>${t}</button>`)}</div>
  </div>`;
}

export function UserGroup({ s, m }) {
  const unsure = m.status === 'uncertain';
  const checking = s.checkingUncertain;
  const fileIds = m.files || [];
  return html`<div class="g g-user">
    ${fileIds.length > 0 && html`<div class=${'u-files' + (fileIds.length > 1 ? ' fan' : '')}>${fileIds.map((f) => FILES[f]
      ? html`<button class="mini-page" onClick=${() => nav.preview(f)} aria-label=${`Open ${FILES[f].name}`}><span class=${'thumb thumb-' + FILES[f].kind}><${Thumb} f=${FILES[f]} /></span><span class="mini-name">${FILES[f].name}</span></button>`
      : html`<span class="chip-file">${I.file}${f}</span>`)}</div>`}
    ${m.text && html`<div class=${'ub' + (unsure ? ' unsure' : '')}>${m.text}</div>`}
    <div class="u-meta">${unsure ? html`<span class="tag tag-unsure">Not confirmed</span>` : compact(m.at)}</div>
    ${unsure && s.uncertain?.messageId === m.id && html`<div class="g-says">
      <${Face} ...${pipFace(s)} size=${30} activity=${checking ? 'thinking' : 'waiting'} />
      <div class="bubble says-inline">
        <p>${s.bot.name} may not have received this. Check before sending again.</p>
        <div class="acts">
          <button class="btn primary sm" disabled=${checking} onClick=${() => act.resolveUncertain('check')}>${checking ? 'Checking…' : 'Check'}</button>
          <button class="btn soft sm" disabled=${checking} onClick=${() => { act.resolveUncertain('again'); focusSoon('room-input'); }}>Send again</button>
        </div>
      </div>
    </div>`}
  </div>`;
}

export function Item({ s, sp, m }) {
  switch (m.role) {
    case 'bot': return html`<div class="reply">
      <${Markdown} text=${m.text || ' '} className=${'md prose' + (m.streaming ? ' streaming' : '')} />
      ${m.files?.length > 0 && html`<${Pages} ids=${m.files} />`}
    </div>`;
    case 'tool': return html`<div class="tool">${I.wrench}<span>${m.text}</span></div>`;
    case 'request': return html`<${Request} s=${s} sp=${sp} m=${m} />`;
    case 'live': return html`<div class="live-ind" role="status">${sp.id === 'running' && s.botStatus === 'idle' ? sp.preview : STATUS_WORDS[s.botStatus === 'idle' ? 'working' : s.botStatus]}</div>`;
    default: return null;
  }
}

export function Request({ s, sp, m }) {
  const r = m.request;
  if (r.answered) return html`<div class="req-done">${I.check}<span>${r.title}</span><b>${r.answered}</b></div>`;
  return html`<${RequestCard} s=${s} sp=${sp} m=${m} where="room" />`;
}

const SWATCH = ['#c89b6d', '#efe9df', '#4a5a4f', '#2f2d2b', '#d9c7a7', '#b5683f'];
export function Thumb({ f }) {
  switch (f.kind) {
    case 'image': return html`<img src=${f.src} alt="" />`;
    case 'markdown': return html`<div class="th-doc"><b>${f.body.split('\n')[0].replace(/^# /, '')}</b><i></i><i></i><i class="short"></i>
      ${f.id === 'quote' ? html`<span class="th-table">${Array.from({ length: 9 }, () => html`<span></span>`)}</span>` : html`<i></i><i class="short"></i>`}</div>`;
    case 'text': { const rows = f.body.split('\n').slice(0, 5).map((r) => r.split(','));
      return html`<table class="th-csv"><tbody>${rows.map((r, i) => html`<tr class=${i ? '' : 'h'}>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table>`; }
    case 'html': return html`<div class="th-html"><b>Warm oak & soft white</b><span>${SWATCH.map((c) => html`<i style=${`background:${c}`}></i>`)}</span></div>`;
    case 'pdf': return html`<div class="th-doc th-pdf"><b>${f.pages[0]}</b><i></i><i></i><i class="short"></i><i></i></div>`;
    default: return null;
  }
}

export function Pages({ ids }) {
  const files = ids.map((id) => FILES[id]).filter(Boolean);
  return html`<div class="pages">${files.map((f) => html`<button class="page" onClick=${() => nav.preview(f.id)} aria-label=${`Open ${f.name}`}>
    <span class=${'thumb thumb-' + f.kind}><${Thumb} f=${f} /></span>
    <span class="page-name">${f.name}</span>
    <span class="page-kind">${KIND[f.kind]} · ${f.size}</span>
  </button>`)}</div>`;
}

export function Composer({ s, sp, autoFocus = true, pill = false }) {
  const draft = s.drafts[sp.id] || '';
  const ref = useRef();
  const fileRef = useRef();
  const [model, setModel] = useState(s.brain.defaultModel);
  const [menu, setMenu] = useState(false);
  const [att, setAtt] = useState([]);
  const [drag, setDrag] = useState(false);
  const busy = sp.status === 'working' && BUSY.includes(s.botStatus);
  const offline = s.connection !== 'online';
  const blocked = s.connectionNotice === sp.id || (offline && s.connection === 'reconnecting' && s.connectionNotice);
  useLayoutEffect(() => grow(ref.current, 180), [draft]);
  useEffect(() => { if (autoFocus && (!document.activeElement || document.activeElement === document.body)) ref.current?.focus(); }, [sp.id]);
  const send = () => {
    if (!draft.trim() && !att.length) return;
    if (offline) { act.send(sp.id, draft); if (s.connection === 'lost') act.reconnect(); return; }
    act.send(sp.id, draft, att); setAtt([]);
  };
  const addFiles = (list) => { const names = [...list].map((f) => f.name).filter(Boolean); if (names.length) setAtt((a) => [...a, ...names]); };
  return html`<div class=${'cmp-wrap' + (pill ? ' pill' : '')}>
    <div class=${'cmp' + (drag ? ' drag' : '') + (pill && (draft || att.length) ? ' typed' : '')}
      onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}>
      ${drag && html`<div class="drop-hint" aria-hidden="true">Drop to share with ${s.bot.name}</div>`}
      ${att.length > 0 && html`<div class="att">${att.map((n, i) => html`<span class="chip-file">${I.file}${n}<button aria-label=${`Remove ${n}`} onClick=${() => setAtt(att.filter((_, j) => j !== i))}>${I.x}</button></span>`)}</div>`}
      <label class="sr" for="room-input">Message ${s.bot.name}</label>
      <textarea id="room-input" ref=${ref} rows="1" value=${draft} placeholder=${`Message ${s.bot.name}`}
        onInput=${(e) => { act.setDraft(sp.id, e.target.value); grow(e.target, 180); }}
        onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }}></textarea>
      <div class="cmp-row">
        <button class="icon-btn plus" aria-label="Attach files" title="Attach files — or drop them anywhere on the message" onClick=${() => fileRef.current?.click()}>${I.plus}</button>
        <input type="file" multiple hidden ref=${fileRef} onChange=${(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <span class="grow"></span>
        <div class="model">
          <button class="chip" aria-haspopup="listbox" aria-expanded=${menu} aria-label=${`Model: ${model}`} title=${model} onClick=${() => setMenu(!menu)}>Model ${I.chev}</button>
          ${menu && html`<div class="catch" onClick=${() => setMenu(false)}></div><div class="menu menu-up" role="listbox" aria-label="Model for this Space">
            ${MODELS.map((m) => html`<button role="option" aria-selected=${m === model} onClick=${() => { setModel(m); setMenu(false); }}>${m === model ? I.check : html`<span class="ck"></span>`}${m}</button>`)}
          </div>`}
        </div>
        ${blocked && html`<span class="beside" role="status">Reconnecting…</span>`}
        ${busy ? html`<button class="send stop" aria-label="Stop" onClick=${() => act.stop(sp.id)}>${I.stop}</button>`
          : html`<button class="send" aria-label="Send" disabled=${!draft.trim() && !att.length} onClick=${send}>${I.up}</button>`}
      </div>
    </div>
  </div>`;
}

function FilesDrawer({ s, sp }) {
  const files = spaceFiles(s, sp.id);
  const made = files.filter((f) => f.role === 'output'), shared = files.filter((f) => f.role !== 'output');
  const row = (f) => html`<li><button class="drow" onClick=${() => nav.preview(f.id)}><span class=${'kind kind-' + f.kind}>${I.file}</span><span><b>${f.name}</b><span>${KIND[f.kind]} · ${f.size}</span></span></button></li>`;
  return html`<aside class="drawer" aria-label="Files in this Space">
    <header><h2>Files in this Space</h2><button class="icon-btn" aria-label="Close files" onClick=${() => setUI({ drawer: false })}>${I.x}</button></header>
    ${made.length > 0 && html`<h3>Made by ${s.bot.name}</h3><ul>${made.map(row)}</ul>`}
    ${shared.length > 0 && html`<h3>You shared</h3><ul>${shared.map(row)}</ul>`}
  </aside>`;
}

// ---------------------------------------------------------------------------
// Overlays: preview, pairing, Jump to

export function Preview({ s }) {
  const f = FILES[s.preview];
  const ref = useRef();
  useLayoutEffect(() => { ref.current?.focus(); }, [s.preview]);
  if (!f) return null;
  return html`<div class="scrim" onClick=${nav.closePreview}></div>
    <section class="sheet pv" role="dialog" aria-modal="true" aria-labelledby="pv-title">
      <header class="pv-head">
        <span class=${'kind big kind-' + f.kind} aria-hidden="true">${I.file}</span>
        <div class="pv-t"><h2 id="pv-title">${f.name}</h2><p>${KIND[f.kind]} · ${f.size} · ${f.made}</p></div>
        <span class="grow"></span>
        <button class="btn soft sm" onClick=${() => toast('Prototype: would show in Finder')}>${I.folder} Show in Finder</button>
        <button class="btn soft sm" onClick=${() => toast('Prototype: would open the Share menu')}>${I.share} Share</button>
        <button class="icon-btn" ref=${ref} aria-label="Close preview" onClick=${nav.closePreview}>${I.x}</button>
      </header>
      ${f.kind === 'html' && html`<p class="pv-note">${I.shield} This page runs isolated and offline — it can’t reach the internet or your Mac.</p>`}
      <div class=${'pv-body pv-' + f.kind}><${FileBody} file=${f} /></div>
    </section>`;
}

function Pair({ s }) {
  const p = s.pairing;
  const left = useCountdown(p.expiresAt);
  const expired = left === '0:00';
  const done = p.paired.length > 0 && p.paired[0].since === 'Paired just now';
  const ref = useRef();
  const [tunnel, setTunnel] = useState(false);
  const [notif, setNotif] = useState(false);
  useEffect(() => { ref.current?.focus(); }, []);
  const routes = p.routes;
  return html`<div class="scrim" onClick=${nav.closePair}></div>
    <section class="sheet pair" role="dialog" aria-modal="true" aria-labelledby="pair-title">
      <button class="icon-btn pair-x" ref=${ref} aria-label="Close" onClick=${nav.closePair}>${I.x}</button>
      ${done ? html`<div class="pair-done">
          <${Face} ...${pipFace(s)} size=${120} ...${live(s)} />
          <h2 id="pair-title">${s.bot.name} is on your iPhone now</h2>
          <p>Every Space is there too. Close the app on your phone any time — ${s.bot.name} keeps working here.</p>
          <button class="btn primary lg" onClick=${nav.closePair}>Done</button>
        </div>` : html`
        <div class="pair-code">
          <div class="qr-card">${expired ? html`<div class="qr-expired"><p>This code expired.</p></div>` : html`<${FakeQR} size=${188} seed=${(p.expiresAt / 1000) % 97 | 0} />`}</div>
          <p class="countdown" role="timer">${expired ? 'Expired' : html`Expires in <b>${left}</b> · works once`}</p>
          <div class="acts center-acts">
            <button class=${'btn sm ' + (expired ? 'primary' : 'on-peach')} onClick=${act.freshLink}>Fresh link</button>
            <button class="btn sm on-peach" onClick=${() => { navigator.clipboard?.writeText('botto://pair?code=prototype').catch(() => {}); toast('Link copied'); }}>${I.copy} Copy link</button>
          </div>
        </div>
        <div class="pair-info">
          <h2 id="pair-title">Take ${s.bot.name} with you</h2>
          <p class="lede">Open Botto on your iPhone and scan this code. Your phone talks straight to this Mac — nothing goes through a cloud.</p>
          <h3>How your phone finds ${s.bot.name}</h3>
          <ul class="routes">${routes.map((r) => html`<li>
            <span class=${'rt-mark' + (r.ok || (r.name === 'HTTPS tunnel' && tunnel) ? ' ok' : '')} aria-hidden="true">${r.ok ? I.check : ''}</span>
            <span class="rt-t"><b>${r.name}</b><span>${r.ok ? 'In the code' : tunnel ? 'Paste your tunnel address in Advanced' : 'Not set up — for reaching home from anywhere'}</span></span>
            ${!r.ok && !tunnel && html`<button class="btn sm soft" onClick=${() => setTunnel(true)}>Add tunnel</button>`}
          </li>`)}</ul>
          <div class="notif">
            <span class="notif-i" aria-hidden="true">${I.bell}</span>
            <span class="rt-t"><b>Phone notifications</b><span>${notif ? 'On — your phone hears when a Space needs you.' : `${s.bot.name} can tap your phone when a Space needs you.`}</span></span>
            <button class="switch" role="switch" aria-checked=${notif} aria-label="Phone notifications" onClick=${() => setNotif(!notif)}><i></i></button>
          </div>
          <button class="proto-btn" onClick=${act.phonePaired}>Prototype only · Simulate phone scanned</button>
        </div>`}
    </section>`;
}

function Palette({ s }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef();
  useLayoutEffect(() => { ref.current?.focus(); }, []);
  const close = () => setUI({ palette: false });
  const sh = shelf(s);
  const spaces = [sh.main, ...sh.pinned, ...sh.others].filter(Boolean);
  const all = [
    ...spaces.map((sp) => ({ g: 'Spaces', k: sp.id, label: sp.main ? `${sp.title} · Main Space` : sp.title, sub: sp.preview, icon: sp.main ? html`<${Face} ...${pipFace(s)} size=${18} still />` : html`<span class=${'p-dot' + (sp.unread || sp.needsYou ? ' on' : '')}></span>`, run: () => nav.space(sp.id) })),
    ...allFiles(s).map((f) => ({ g: 'Files', k: f.id, label: f.name, sub: `${s.spaces.find((x) => x.id === f.space)?.title || ''} · ${KIND[f.kind]}`, icon: html`<span class=${'kind kind-' + f.kind}>${I.file}</span>`, run: () => { nav.space(f.space); nav.preview(f.id); } })),
    ...sh.archived.map((sp) => ({ g: 'Archived', k: sp.id, label: sp.title, sub: sp.preview, icon: html`<span class="p-dot"></span>`, run: () => nav.space(sp.id) })),
    { g: 'Go to', k: 'home', label: 'Home', icon: I.home, run: nav.home },
    { g: 'Go to', k: 'new', label: 'New space', sub: '⌘N', icon: I.plus, run: nav.newSpace },
    { g: 'Go to', k: 'bot', label: `${s.bot.name}’s page`, sub: 'Personality, memory, routines', icon: html`<${Face} ...${pipFace(s)} size=${18} still />`, run: nav.bot },
    { g: 'Go to', k: 'pair', label: `Take ${s.bot.name} with you`, sub: 'Pair a phone', icon: I.phone, run: nav.pair },
  ];
  const t = q.trim().toLowerCase();
  const items = t ? all.filter((x) => (x.label + ' ' + (x.sub || '')).toLowerCase().includes(t)) : all.filter((x) => x.g !== 'Archived');
  const sel = Math.min(i, Math.max(0, items.length - 1));
  const run = (x) => { close(); x.run(); };
  const keys = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((sel + 1) % Math.max(1, items.length)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setI((sel - 1 + items.length) % Math.max(1, items.length)); }
    if (e.key === 'Enter' && items[sel]) { e.preventDefault(); run(items[sel]); }
  };
  useEffect(() => { document.getElementById(`pi-${sel}`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  let lastG = '';
  return html`<div class="scrim light" onClick=${close}></div>
    <div class="palette" role="dialog" aria-modal="true" aria-label="Search spaces and files">
      <div class="p-in">${I.search}<input ref=${ref} role="combobox" aria-expanded="true" aria-controls="p-list" aria-activedescendant=${items[sel] ? `pi-${sel}` : null}
        placeholder="Search spaces and files" value=${q} onInput=${(e) => { setQ(e.target.value); setI(0); }} onKeyDown=${keys} /><kbd>esc</kbd></div>
      <div class="p-list" id="p-list" role="listbox">
        ${items.length === 0 && html`<p class="p-none">Nothing called “${q}”. Try another word.</p>`}
        ${items.map((x, n) => {
          const head = x.g !== lastG ? html`<div class="p-g" role="presentation">${x.g}</div>` : null; lastG = x.g;
          return html`${head}<div id=${`pi-${n}`} role="option" aria-selected=${n === sel} class=${'p-item' + (n === sel ? ' on' : '')} onMouseMove=${() => n !== sel && setI(n)} onClick=${() => run(x)}>
            <span class="p-icon">${x.icon}</span><span class="p-label">${x.label}</span>${x.sub && html`<span class="p-sub">${x.sub}</span>`}</div>`;
        })}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// The bot's page — "Pip's room"

export function Prose({ s, field, label }) {
  const ref = useRef();
  useLayoutEffect(() => grow(ref.current, 600), [s.brain[field]]);
  return html`<div class="prose-ed">
    <textarea ref=${ref} aria-label=${label} value=${s.brain[field]} onInput=${(e) => { setUI({ lastEdited: field }); act.editBrain(field, e.target.value); grow(e.target, 600); }}></textarea>
    <${SaveTag} s=${s} field=${field} />
  </div>`;
}

export function SaveTag({ s, field }) {
  const st = ui.lastEdited === field ? s.brain.saveState : 'idle';
  return html`<span class=${'save save-' + st} role="status">${st === 'saving' ? 'Saving…' : st === 'saved' ? 'Saved' : ''}</span>`;
}

export function Memory({ s }) {
  const [asText, setAsText] = useState(false);
  const items = s.brain.memory.split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
  const forget = (i) => { setUI({ lastEdited: 'memory' }); act.editBrain('memory', items.filter((_, j) => j !== i).map((x) => '- ' + x).join('\n')); };
  if (asText) return html`<${Prose} s=${s} field="memory" label=${`What ${s.bot.name} remembers`} />
    <div class="mem-foot"><span class="hint">One thing per line.</span><button class="link" onClick=${() => setAsText(false)}>Done</button></div>`;
  return html`${items.length ? html`<ul class="rows mem">${items.map((t, i) => html`<li key=${t}>
      <span class="mem-t">${t}</span>
      <button class="btn sm ghost forget" onClick=${() => forget(i)} aria-label=${`Forget: ${t}`}>Forget</button>
    </li>`)}</ul>` : html`<p class="hint">Nothing yet. Tell ${s.bot.name} “remember that…” in any space.</p>`}
    <div class="mem-foot"><span class="hint">${s.bot.name} adds to this as you talk.</span><${SaveTag} s=${s} field="memory" /><button class="link" onClick=${() => setAsText(true)}>Edit as text</button></div>`;
}

export function BotRoom({ s, platform = 'mac' }) {
  const [look, setLook] = useState(false);
  const [log, setLog] = useState(false);
  const [restart, setRestart] = useState('');
  const b = s.brain;
  const name = s.bot.name;
  const made = allFiles(s).filter((f) => f.role === 'output');
  const rename = (v) => {
    const main = s.spaces.find((x) => x.main);
    if (main && main.title === s.bot.name && v.trim()) act.rename('main', v);
    act.rename_bot(v);
  };
  const doRestart = () => { setRestart('Restarting…'); setTimeout(() => setRestart('Restarted just now'), 1400); };
  return html`<main class="botroom scroll">
    <div class="br-wrap">
      <aside class="br-hero">
        <div class="br-face"><span class="halo"></span><${Face} ...${pipFace(s)} size=${132} activity=${activityOf(s)} ...${live(s)} /></div>
        <label class="sr" for="br-name">Name</label>
        <input id="br-name" class="br-name" value=${name} maxlength="24" spellcheck="false" onInput=${(e) => rename(e.target.value)} onBlur=${(e) => { if (!e.target.value.trim()) rename('Pip'); }} />
        <p class="br-status"><i class=${'st-dot st-' + activityOf(s)}></i>${STATUS_WORDS[activityOf(s)]}</p>
        <button class=${'btn soft sm' + (look ? ' on' : '')} aria-expanded=${look} onClick=${() => setLook(!look)}>Change look</button>
        ${look && html`<div class="br-look">
          <${FaceShapes} value=${s.bot.shape} color=${s.bot.color} onPick=${(v) => act.setLook(v, s.bot.color)} size=${28} className="face-shapes br-shapes" />
          <${FaceColors} value=${s.bot.color} onPick=${(v) => act.setLook(s.bot.shape, v)} className="face-colors br-colors" />
        </div>`}
      </aside>
      <div class="br-main">
        <section>
          <h2>Personality</h2>
          <p class="sub">How ${name} talks and works. ${name} reads this before every reply.</p>
          <${Prose} s=${s} field="personality" label="Personality" />
        </section>
        <section>
          <h2>What ${name} remembers</h2>
          <${Memory} s=${s} />
        </section>
        <section>
          <h2>Routines</h2>
          <ul class="rows">${b.routines.map((r) => html`<li>
            <span class="rt-t"><b>${r.name}</b><span>${r.schedule} · in ${r.space}${r.enabled ? '' : ' · Paused'}</span></span>
            <button class="switch" role="switch" aria-checked=${r.enabled} aria-label=${`${r.name} active`} onClick=${() => act.toggleRoutine(r.id)}><i></i></button>
          </li>`)}</ul>
          <p class="hint">Tip: you can also just ask ${name} in a space, like “every Sunday at 8, plan my week.”</p>
        </section>
        <section>
          <h2>Skills</h2>
          <ul class="rows">${b.skills.map((k) => html`<li><span class="sk-mark" aria-hidden="true">${I.wrench}</span><span class="rt-t"><b>${k.name}</b><span>${k.detail}</span></span></li>`)}</ul>
        </section>
        <section>
          <div class="sec-row"><h2>Made by ${name}</h2>${made.length > 0 && html`<button class="link" onClick=${() => setUI({ palette: true })}>See all</button>`}</div>
          ${made.length ? html`<${Pages} ids=${made.slice(0, 4).map((f) => f.id)} />` : html`<p class="hint">Files ${name} makes for you show up here.</p>`}
        </section>
        <details class="adv">
          <summary><span class="adv-t"><b>Advanced</b><span>${platform === 'phone' ? 'Model, files on your Mac, connection' : 'Model, files on this Mac, connection'}</span></span>${I.chev}</summary>
          <div class="adv-in">
            <h3>Default model</h3>
            <p class="sub">New spaces start with this. You can switch per space from “Model” in the message box.</p>
            <div class="models" role="radiogroup" aria-label="Default model">${MODELS.map((m) => html`<button role="radio" aria-checked=${b.defaultModel === m} onClick=${() => act.setDefaultModel(m)}>${m}</button>`)}</div>
            <ul class="rows adv-rows">
              ${platform === 'phone' ? html`
              <li><span class="rt-t"><b>Connection</b><span>Connected to your Mac over Home network</span></span><button class="btn sm soft" onClick=${() => toast('Prototype: would scan a fresh pairing code')}>Pair again</button></li>
              <li><span class="rt-t"><b>Files on your Mac</b><span>${name} keeps its files on your Mac. Open them from any Space.</span></span></li>` : html`
              <li><span class="rt-t"><b>Files on this Mac</b><span class="mono">~/Library/Application Support/Botto/${name}</span></span><button class="btn sm soft" onClick=${() => toast('Prototype: would show in Finder')}>Show in Finder</button></li>
              <li><span class="rt-t"><b>Connection</b><span>${restart && restart !== 'Restarting…' ? restart : 'Engine running on this Mac · port 3774'}</span></span><button class="btn sm soft" disabled=${restart === 'Restarting…'} onClick=${doRestart}>${restart === 'Restarting…' ? restart : 'Restart'}</button></li>
              <li><span class="rt-t"><b>Server log</b><span>For troubleshooting</span></span><button class="btn sm soft" aria-expanded=${log} onClick=${() => setLog(!log)}>${log ? 'Hide log' : 'Show log'}</button></li>`}
            </ul>
            ${log && html`<pre class="log">${[`[9:01:12] ${name} started on 127.0.0.1:3774`, `[9:01:12] Model: ${b.defaultModel}`, '[9:09:40] Space “Kitchen renovation”: read 3 files', '[9:10:02] Waiting for approval: python3 compare_quotes.py'].join('\n')}</pre>`}
          </div>
        </details>
      </div>
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------
// App

function useKeys() {
  useEffect(() => {
    const h = (e) => {
      if (SW && swKeys(e)) return;
      const s = getState();
      const mod = e.metaKey || e.ctrlKey;
      const ready = s.bot.setUp && s.engine === 'ready' && s.providerReady;
      const k = e.key.toLowerCase();
      if (mod && k === 'k' && ready) { e.preventDefault(); setUI({ palette: !ui.palette, menu: null }); return; }
      if (mod && k === 'n' && ready) { e.preventDefault(); setUI({ palette: false, menu: null }); if (s.view === 'pair') act.show('home'); if (s.preview) act.closePreview(); nav.newSpace(); return; }
      if (e.key === 'Escape') {
        if (ui.menu) setUI({ menu: null });
        else if (ui.palette) setUI({ palette: false });
        else if (s.preview) nav.closePreview();
        else if (s.view === 'pair') nav.closePair();
        else if (ui.drawer) setUI({ drawer: false });
        else return;
        e.preventDefault();
      }
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, []);
}

export function App() {
  const [s] = useStore();
  useUI();
  useKeys();
  useEffect(() => { if (SW) swSeed(swStepFromUrl(PARAMS, hashParams())); else afterGo(PARAMS.get('step') || 'launch'); }, []);
  let where = 'bare', body;
  if (!s.bot.setUp) body = s.engine === 'starting' ? html`<${Launch} s=${s} />` : html`<${Setup} />`;
  else if (s.engine !== 'ready') body = html`<${EngineTrouble} s=${s} />`;
  else if (!s.providerReady) body = html`<${Provider} s=${s} />`;
  else {
    const view = s.view === 'pair' ? ui.pairUnder : s.view;
    const sp = selectedSpace(s);
    if (view === 'bot') { where = 'bot'; body = html`<${BotRoom} s=${s} />`; }
    else if (view === 'space' && sp) { where = 'space'; body = html`<${Room} key=${sp.id} s=${s} sp=${sp} />`; }
    else { where = 'home'; body = MUSE() ? html`<${OneHome} s=${s} />` : SW ? html`<${SwitchHome} s=${s} />` : html`<${Home} s=${s} />`; }
  }
  const ready = where !== 'bare';
  const offline = ready && s.connection !== 'online';
  const rail = SW === 'rail' && ready;
  if ((SW === 'dock' || SW === 'ipad') && ready) return html`<${MorphMac} s=${s} where=${where} body=${body}>
    ${offline && html`<${ConnBubble} s=${s} />`}
    ${s.view === 'pair' && html`<${Pair} s=${s} />`}
    ${s.preview && FILES[s.preview] && html`<${Preview} s=${s} />`}
    ${ui.toast && html`<div class="toast" role="status" key=${ui.toast.k}>${ui.toast.msg}</div>`}
  <//>`;
  if (SW === 'sidebar' && ready) return html`<div class=${'win sw sw-sidebar' + (offline ? ' offline' : '')} style=${`--halo:color-mix(in srgb,${s.bot.color} 26%,transparent)`}>
    <${OneSidebar} s=${s} view=${s.view === 'pair' ? ui.pairUnder : s.view} />
    <div class="one-pane"><${OneCorner} s=${s} where=${where} /><div class="body">${body}</div>
      ${offline && html`<${ConnBubble} s=${s} />`}</div>
    ${s.view === 'pair' && html`<${Pair} s=${s} />`}
    ${s.preview && FILES[s.preview] && html`<${Preview} s=${s} />`}
    ${ui.toast && html`<div class="toast" role="status" key=${ui.toast.k}>${ui.toast.msg}</div>`}
  </div>`;
  return html`<div class=${'win' + (offline ? ' offline' : '') + (where === 'bare' ? ' first' : '') + (SW ? ` sw sw-${SW}` : '')} style=${`--halo:color-mix(in srgb,${s.bot.color} 26%,transparent)`}>
    <${Toolbar} s=${s} where=${where} />
    <div class=${'body' + (rail ? ' with-rail' : '')}>${rail && html`<${Rail} s=${s} />`}${body}</div>
    ${offline && html`<${ConnBubble} s=${s} />`}
    ${ready && s.view === 'pair' && html`<${Pair} s=${s} />`}
    ${ready && s.preview && FILES[s.preview] && html`<${Preview} s=${s} />`}
    ${ready && ui.palette && html`<${Palette} s=${s} />`}
    ${ui.menu && html`<${Menu} s=${s} />`}
    ${ui.toast && html`<div class="toast" role="status" key=${ui.toast.k}>${ui.toast.msg}</div>`}
  </div>`;
}
