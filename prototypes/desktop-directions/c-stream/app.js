// PROTOTYPE ONLY. Direction C — "Stream": one conversation, everything a keystroke away.
// The window is one wide conversation. Spaces are a strip of chips, ⌘K does the rest, and setup,
// errors and approvals happen in the conversation, told by the bot from the presence spot.
import {
  html, mount, useStore, useState, useEffect, useRef, useMemo, useLayoutEffect,
  act, shelf, selectedSpace, allFiles, activityOf, STATUS_WORDS, FILES, MODELS,
  Markdown, FileBody, FakeQR, useCountdown, Face, FaceShapes, FaceColors, FaceMaterials,
} from '../shared/core.js';
import { CSS } from './css.js';
import { Icon } from './icons.js';

// ---------------------------------------------------------------------------
// Accent: the bot's colour drives the whole UI, on Mac and phone.

function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const DARK_INK = '#141210';
/** Text on the accent: whichever of white or near-black reads better (dark ink on yellow, lime, orange…). */
export const onAccent = (hex) => { const L = lum(hex); return 1.05 / (L + 0.05) > (L + 0.05) / (lum(DARK_INK) + 0.05) ? '#ffffff' : DARK_INK; };
export function useAccent(color) {
  useLayoutEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--accent', color);
    r.setProperty('--on-accent', onAccent(color));
  }, [color]);
}

export const KIND = { markdown: 'Document', image: 'Image', text: 'Spreadsheet', html: 'Web page', pdf: 'PDF' };
// The first real line of a file, for page miniatures (never just an extension badge).
export const firstLine = (f) => f.kind === 'markdown' ? (f.body.match(/^# (.+)$/m) || [])[1] || f.name
  : f.kind === 'text' ? f.body.split('\n')[0].replaceAll(',', ' · ')
  : f.kind === 'html' ? ((f.body.match(/<h1>([^<]*)<\/h1>/) || [])[1] || f.name).replace(/&amp;/g, '&')
  : f.kind === 'pdf' ? f.pages[0] : f.name;
const isEditable = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
export const spaceFiles = (s, id) => [...new Set((s.conversations[id] || []).flatMap((m) => m.files || []))].map((f) => FILES[f]).filter(Boolean);
export const chipOrder = (s) => { const sh = shelf(s); return [sh.main, ...sh.pinned, ...sh.others].filter(Boolean); };

// ---------------------------------------------------------------------------
// App: picks the moment — waking, naming, or the stream itself.

export function App() {
  const [s] = useStore();
  const [pick, setPick] = useState(null); // setup's live look, before it is saved
  useAccent(!s.bot.setUp && pick ? pick.color : s.bot.color);
  useEffect(() => { if (s.bot.setUp) setPick(null); }, [s.bot.setUp]);

  if (!s.bot.setUp && s.engine === 'starting') return html`<${Launch} s=${s} />`;
  if (!s.bot.setUp) return html`<${Setup} s=${s} pick=${pick} setPick=${setPick} />`;
  return html`<${Shell} s=${s} />`;
}

export const Lights = () => html`<div class="lights" aria-hidden="true"><i></i><i></i><i></i></div>`;

// ---------------------------------------------------------------------------
// First run, in the stream.

function Launch({ s }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    setAwake(false);
    act.startEngine();
    const t = setTimeout(() => setAwake(true), 1000);
    return () => clearTimeout(t);
  }, [s.spaces]);
  return html`<div class="win launch">
    <header class="strip"><${Lights} /></header>
    <div class="body"><main class="stage">
      <div class="halo" aria-hidden="true"></div>
      <div class="stream"><div class="stream-in"></div></div>
      <div class="bottom" role="status" aria-live="polite">
        <span class="presence live" style="cursor:default">
          <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${60} activity=${awake ? 'idle' : 'sleeping'} reaction=${awake ? 'happy' : null} reactionKey=${awake ? 1 : 0} />
        </span>
        <div class="waking">Waking up<span>…</span></div>
      </div>
    </main></div>
  </div>`;
}

export function Setup({ s, pick, setPick }) {
  const p = pick || { name: '', shape: s.bot.shape, color: s.bot.color, material: s.bot.material || 'fluffy' };
  const [rk, setRk] = useState(0);
  const inputRef = useRef();
  useEffect(() => { inputRef.current?.focus(); }, []);
  const update = (patch) => { setPick({ ...p, ...patch }); if (patch.shape || patch.color || patch.material) setRk((k) => k + 1); };
  const done = () => act.setUpBot(p.name, p.shape, p.color, p.material);
  const doneRef = useRef(); doneRef.current = done;
  useEffect(() => {
    // Enter anywhere in setup means "That's me", even right after picking a face or colour.
    const onKey = (e) => { if (e.key === 'Enter' && !e.isComposing && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); doneRef.current(); } };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const name = p.name.trim();
  return html`<div class="win">
    <header class="strip"><${Lights} /></header>
    <div class="body"><main class="stage">
      <div class="stream"><div class="stream-in">
        <div class="msgs">
          <div class="m-bot">
            <p class="say">Hi! I’m new here.<br />What would you like to call me?</p>
            <div class="attach" aria-label="Pick my look">
              <div class="attach-row"><span>Face</span>
                <${FaceShapes} value=${p.shape} color=${p.color} size=${40} className="pick-shapes" onPick=${(shape) => update({ shape })} />
              </div>
              <div class="attach-row"><span>Colour</span>
                <${FaceColors} value=${p.color} className="pick-colors" onPick=${(color) => update({ color })} />
              </div>
              <div class="attach-row"><span>Finish</span>
                <${FaceMaterials} value=${p.material} className="pick-mats" onPick=${(material) => update({ material })} />
              </div>
            </div>
            <p class="small-note">Give it a name and a face. You can change both whenever you like.</p>
          </div>
        </div>
      </div></div>
      <div class="bottom">
        <span class="presence live" style="cursor:default">
          <${Face} shape=${p.shape} color=${p.color} material=${p.material} size=${60} reaction=${rk ? 'happy' : null} reactionKey=${rk} label=${name ? `${name}’s face` : 'Your bot’s face'} />
        </span>
        <div class="status" aria-live="polite">
          ${name ? html`<span class="w busy">“${name}”. I like it.</span><span class="hint2">Its main space gets this name too.</span>` : html`<span class="w">Listening…</span><span class="hint2">Its main space gets this name too.</span>`}
        </div>
        <form class="composer" onSubmit=${(e) => { e.preventDefault(); done(); }}>
          <div class="c-row">
            <input ref=${inputRef} class="field" value=${p.name} maxlength="24" placeholder="Name your bot" aria-label="Name your bot"
              onInput=${(e) => update({ name: e.target.value })} />
            <button class="send go" type="submit">Say hello to ${name || 'Botto'} <${Icon} name="arrowR" /></button>
          </div>
        </form>
      </div>
    </main></div>
  </div>`;
}

// The provider part of onboarding: the bot asks for a brain, in the Main Space.
export function Prelude({ s, toast }) {
  const n = s.bot.name;
  const [claude, codex] = s.providers;
  return html`
    <div class="m-bot"><p class="say sm">Hi! I’m new here. What would you like to call me?</p></div>
    <div class="m-user"><div class="bubble">${n}</div></div>
    <div class="m-bot">
      <p class="say">${n} needs a brain</p>
      <p class="lede">I think with an AI provider on this Mac. Claude is already here and just needs you to sign in. When you’re done, I’ll check again.</p>
      <div class="prov">
        <div class="pcard">
          <h4>Claude</h4>
          <span class=${'pstate' + (claude.state === 'ready' ? ' ready' : '')}><i></i>${claude.state === 'ready' ? 'Ready' : 'Installed — needs sign-in'}</span>
          <div class="pcmd"><code>${claude.command}</code>
            <button class="c-ib" aria-label="Copy command" onClick=${() => { navigator.clipboard?.writeText(claude.command).catch(() => {}); toast('Copied “claude auth login”'); }}><${Icon} name="copy" /></button>
          </div>
          <div class="row"><button class="btn sm" onClick=${() => toast('Terminal would open here')}><${Icon} name="term" /> Open Terminal</button></div>
        </div>
        <div class="pcard">
          <h4>Codex</h4>
          <span class="pstate none"><i></i>${codex.status}</span>
          <p class="lede" style="margin:0;font-size:14px">Prefer OpenAI? Install Codex and sign in instead.</p>
          <div class="row"><button class="btn sm ghost" onClick=${() => toast('Opens the Codex download page')}><${Icon} name="external" /> Get Codex</button></div>
        </div>
      </div>
      <div class="check-row">
        <button class="btn primary lg" disabled=${s.checkingProviders} onClick=${() => act.checkProviders()}>
          ${s.checkingProviders ? html`<span class="beside"><span class="spin"></span></span> Checking…` : html`<${Icon} name="refresh" /> Check again`}
        </button>
        <span class="beside">${s.checkingProviders ? 'Looking for a signed-in provider…' : 'Signed in? Let me look.'}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// The shell: strip, stream, presence + composer, shelf and overlays.

function Shell({ s }) {
  const sp = selectedSpace(s);
  const [pal, setPal] = useState(false);
  const [shelfOpen, setShelf] = useState(false);
  const [shelfTab, setShelfTab] = useState('space');
  const [allMenu, setAllMenu] = useState(null); // anchor x or null
  const [awayGone, setAwayGone] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [botOpts, setBotOpts] = useState({ tab: 'personality', advanced: false });
  const [models, setModels] = useState({});
  const [blocked, setBlocked] = useState(null); // 'send' | request id, attempted while offline
  const [toastMsg, setToast] = useState(null);
  const [visibleReqs, setVisibleReqs] = useState(null); // open request cards currently on screen
  const [bigTitle, setBigTitle] = useState(false);
  const composerRef = useRef();
  const focusComposer = () => setTimeout(() => composerRef.current?.focus(), 0);
  const toast = (msg) => setToast({ msg, k: Date.now() });

  useEffect(() => { if (!toastMsg) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t); }, [toastMsg]);
  useEffect(() => {
    setPal(false); setAllMenu(null); setBlocked(null);
    if (s.step === 'return') setAwayGone(false);
    const seeded = s.conversations.kitchen?.some((m) => m.id === 'k7');
    setShelf(s.step === 'files' && seeded);
  }, [s.step]);
  useEffect(() => { if (s.engine === 'ready') setRetrying(false); }, [s.engine]);
  useEffect(() => { if (s.connection === 'online') setBlocked(null); }, [s.connection]);

  const ui = {
    pal, setPal, shelfOpen, setShelf, shelfTab, setShelfTab, allMenu, setAllMenu, awayGone, setAwayGone,
    retrying, setRetrying, botOpts, setBotOpts, models, setModels, blocked, setBlocked, toast, composerRef, focusComposer, visibleReqs, setVisibleReqs, bigTitle, setBigTitle,
    openSpace: (id) => { act.open(id); setAllMenu(null); focusComposer(); },
    newSpace: () => { act.newSpacePage(); setAllMenu(null); setPal(false); focusComposer(); },
    openBot: (advanced = false) => { setBotOpts((o) => ({ ...o, advanced: advanced || o.advanced })); act.show('bot'); },
    openPair: () => act.show('pair'),
    closeView: () => { act.show('space'); focusComposer(); },
    attemptOffline: (where) => { setBlocked(where); if (s.connection === 'lost') act.reconnect(); },
  };

  // Keyboard: modifier shortcuts anywhere; Esc closes the top layer; typing anywhere goes to the composer.
  const live = useRef(); live.current = { s, ui, sp };
  useEffect(() => {
    const onKey = (e) => {
      const { s, ui, sp } = live.current;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const overlay = ui.pal || s.preview || s.view === 'bot' || s.view === 'pair' || ui.allMenu != null;
      if (!s.providerReady || s.engine !== 'ready') return;
      if (mod && k === 'k') { e.preventDefault(); ui.setPal((v) => !v); ui.setAllMenu(null); return; }
      if (mod && e.shiftKey && k === 'f') { e.preventDefault(); ui.setShelf((v) => !v); return; }
      if (mod && !e.shiftKey && k === 'n') { e.preventDefault(); ui.newSpace(); return; }
      if (mod && k === 'i') { e.preventDefault(); ui.openBot(); return; }
      if (mod && k === ',') { e.preventDefault(); ui.openBot(true); return; }
      if (mod && /^[1-9]$/.test(e.key) && !overlay) { const c = chipOrder(s)[+e.key - 1]; if (c) { e.preventDefault(); ui.openSpace(c.id); } return; }
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (s.preview) { act.closePreview(); return; }
        if (ui.pal) { ui.setPal(false); ui.focusComposer(); return; }
        if (ui.allMenu != null) { ui.setAllMenu(null); return; }
        if (s.view === 'pair' || s.view === 'bot') { ui.closeView(); return; }
        if (!sp && s.spaces.length) { ui.openSpace('main'); return; }
        if (ui.shelfOpen) { ui.setShelf(false); return; }
        return;
      }
      if (!mod && !e.altKey && e.key.length === 1 && !overlay && !isEditable(document.activeElement) && s.engine === 'ready') ui.composerRef.current?.focus();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const engineDown = s.engine === 'failed' || (s.engine === 'starting' && retrying);
  return html`<div class="win">
    <${Strip} s=${s} sp=${sp} ui=${ui} bare=${!s.providerReady} />
    <div class="body">
      <main class="stage" aria-label=${sp ? sp.title : 'New space'}>
        <${SpaceHeader} s=${s} sp=${sp} ui=${ui} />
        <${Stream} s=${s} sp=${sp} ui=${ui} />
        <${Bottom} s=${s} sp=${sp} ui=${ui} />
        ${engineDown && html`<${EngineDown} s=${s} ui=${ui} />`}
      </main>
      ${shelfOpen && html`<${Shelf} s=${s} sp=${sp} ui=${ui} />`}
    </div>
    ${s.view === 'bot' && html`<${BotPanel} s=${s} ui=${ui} />`}
    ${s.view === 'pair' && html`<${Pair} s=${s} ui=${ui} />`}
    ${ui.allMenu != null && html`<${AllSpaces} s=${s} sp=${sp} ui=${ui} />`}
    ${pal && html`<${Palette} s=${s} sp=${sp} ui=${ui} />`}
    ${s.preview && html`<${Preview} s=${s} ui=${ui} />`}
    ${toastMsg && html`<div class="toast" role="status" key=${toastMsg.k}>${toastMsg.msg}</div>`}
  </div>`;
}

// ---------------------------------------------------------------------------
// Top strip: traffic lights, Space chips, and the few things that are not a conversation.

function Strip({ s, sp, ui, bare }) {
  const chips = chipOrder(s);
  if (sp?.archived) chips.push(sp);
  const scroller = useRef();
  useEffect(() => {
    const el = scroller.current?.querySelector('[aria-current="page"]');
    const box = scroller.current;
    if (!el || !box) return;
    const l = el.offsetLeft, r = l + el.offsetWidth;
    if (l < box.scrollLeft) box.scrollLeft = l - 8;
    else if (r > box.scrollLeft + box.clientWidth - 30) box.scrollLeft = r - box.clientWidth + 30;
  }, [s.selected, s.spaces.length]);
  const allRef = useRef();
  const name = s.bot.name;
  return html`<header class="strip">
    <${Lights} />
    <nav class="chips" aria-label="Spaces">
      <div class="chip-scroll" ref=${scroller}>
        ${chips.map((c, i) => html`<${Chip} key=${c.id} c=${c} s=${s} on=${sp?.id === c.id} i=${i} ui=${ui} />${i === 0 && !sp && s.providerReady && html`<div class="chip newchip" aria-current="page" key="new">
          <input value=${s.newSpace.name} placeholder="New space" aria-label="Name this space (optional)" size=${Math.max(9, s.newSpace.name.length + 1)}
            onInput=${(e) => act.setNewSpace({ name: e.target.value })}
            onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); ui.composerRef.current?.focus(); } }} />
          <span class="hint" aria-hidden="true">name</span>
        </div>`}`)}
      </div>
      ${!bare && html`
        <button class="allbtn" ref=${allRef} aria-expanded=${String(ui.allMenu != null)} aria-haspopup="dialog"
          onClick=${() => ui.setAllMenu(ui.allMenu != null ? null : allRef.current.getBoundingClientRect().left)}>
          <span class="lbl">All spaces</span><${Icon} name="chev" size=${14} />
        </button>
        <button class="ib" aria-label="New space (⌘N)" title="New space  ⌘N" onClick=${ui.newSpace}><${Icon} name="plus" /></button>`}
    </nav>
    ${!bare && html`<div class="strip-r">
      <button class="cmdk" onClick=${() => ui.setPal(true)} aria-label="Search spaces and files, or do anything (⌘K)">
        <${Icon} name="search" size=${14} /><span class="lbl">Search spaces and files</span><kbd>⌘K</kbd>
      </button>
      <button class="ib" aria-label="Files (⌘⇧F)" title="Files  ⌘⇧F" aria-pressed=${String(ui.shelfOpen)} onClick=${() => ui.setShelf((v) => !v)}><${Icon} name="shelf" /></button>
      <button class="ib" aria-label="Pair a phone" title="Pair a phone" onClick=${ui.openPair}><${Icon} name="phone" /></button>
      <button class="ib face" aria-label=${`Open ${name}’s page (⌘I)`} title=${`${name}  ⌘I`} onClick=${() => ui.openBot()}>
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${24} still />
      </button>
    </div>`}
  </header>`;
}

function Chip({ c, s, on, i, ui }) {
  const working = c.status === 'working';
  const need = c.needsYou;
  const label = [c.main ? `${c.title}, Main Space` : c.title, need && 'needs you', working && 'working', c.unread && !need && 'unread', c.archived && 'archived'].filter(Boolean).join(', ');
  return html`<button class=${['chip', c.main && 'main', need && 'need', c.archived && 'arch'].filter(Boolean).join(' ')}
      aria-current=${on ? 'page' : null} aria-label=${label} title=${i < 9 ? `${c.title}  ⌘${i + 1}` : c.title} onClick=${() => ui.openSpace(c.id)}>
    ${c.main && html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${20} still />`}
    <span>${c.title}</span>
    ${need ? html`<span class="q" aria-hidden="true">?</span>` : working ? html`<span class="work" aria-hidden="true"><i></i><i></i><i></i></span>` : c.unread && html`<span class="dot" aria-hidden="true"></span>`}
  </button>`;
}

// ---------------------------------------------------------------------------
// The stream.

// Mobile's chat header: bot face + Space title + an activity cue; it opens the bot's page.
// Under it, "While you were away" gets its own row so it never covers the conversation.
export function SpaceHeader({ s, sp, ui }) {
  if (!s.providerReady) return null;
  const n = s.bot.name;
  const busy = sp && sp.status === 'working' && !['idle', 'waiting'].includes(s.botStatus);
  const cue = !sp ? null : s.connection !== 'online' ? 'Offline' : sp.needsYou ? 'Needs you' : busy ? STATUS_WORDS[s.botStatus] : sp.status === 'working' ? 'Working…' : null;
  const quiet = !sp ? 'Just start typing' : sp.archived ? 'Archived' : sp.main ? 'Main Space' : sp.pinned ? 'Pinned' : null;
  const act2 = !sp ? 'idle' : sp.needsYou ? 'waiting' : busy ? s.botStatus : 'idle';
  const awayAll = sp && s.returning && s.step === 'return' && !ui.awayGone ? awayItems(s, sp) : [];
  const away = awayAll.slice(0, 3);
  return html`<div class=${'sp-bar' + (ui.bigTitle && sp ? ' big' : '')}>
    <div class="sp-row">
      <button class="sp-id" onClick=${() => ui.openBot()} aria-label=${`${sp ? sp.title : 'New space'}${cue ? ', ' + cue : ''}. Open ${n}’s page`}>
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${32} activity=${act2} still />
        <span class="t"><b>${sp ? sp.title : 'New space'}</b>${cue ? html`<small class="cue">${cue}</small>` : quiet && html`<small>${quiet}</small>`}</span>
      </button>
      ${sp?.archived && html`<button class="btn sm ghost" onClick=${() => act.archive(sp.id)}>Unarchive</button>`}
    </div>
    ${away.length > 0 && html`<div class="away" role="status">
      <b>While you were away</b>
      ${away.map((a, i) => html`${i > 0 && html`<span class="sep" aria-hidden="true">·</span>`}<button class="it" onClick=${() => ui.openSpace(a.id)}>${a.dot && html`<span class="dot" aria-hidden="true"></span>`}${a.text}</button>`)}
      ${awayAll.length > 3 && html`<button class="it" onClick=${() => ui.setAllMenu(innerWidth / 2)}>+${awayAll.length - 3} more</button>`}
      <button class="x" aria-label="Dismiss" onClick=${() => ui.setAwayGone(true)}><${Icon} name="x" size=${14} /></button>
    </div>`}
  </div>`;
}

export function Stream({ s, sp, ui }) {
  const ref = useRef();
  const msgs = sp ? (s.conversations[sp.id] || []) : [];
  const last = msgs[msgs.length - 1];
  const openIds = msgs.filter((m) => m.role === 'request' && !m.request.answered).map((m) => m.id).join(',');
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.scrollTop = el.scrollHeight;
    // On the approval step, stop where the last open card sits just below the fold: the dock then
    // carries it, and a card is never in the dock while any of it is on screen.
    if (s.step === 'approval') {
      const cards = el.querySelectorAll('[data-req]');
      const card = cards[cards.length - 1];
      if (card && cards.length > 1) el.scrollTop = Math.max(0, card.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - el.clientHeight + 2);
      settled.current = false;
    }
  }, [sp?.id, msgs.length, last?.text?.length, s.providerReady, s.step]);
  // Once the dock has taken the hidden card, finish the scroll so the card above it is whole.
  const settled = useRef(true);
  useEffect(() => {
    if (settled.current || !ui.visibleReqs) return;
    settled.current = true;
    requestAnimationFrame(() => {
      const el = ref.current; if (!el) return;
      const box = el.getBoundingClientRect();
      const cut = [...el.querySelectorAll('[data-req]')].find((c) => { const r = c.getBoundingClientRect(); return r.top < box.bottom && r.bottom > box.bottom - 10; });
      if (cut) el.scrollTop += cut.getBoundingClientRect().bottom - box.bottom + 12;
    });
  }, [ui.visibleReqs]);
  // Like a large title: while the Space's big serif title is on screen, the header shows only face + cue.
  const headRef = useRef();
  useEffect(() => {
    const root = ref.current, head = headRef.current;
    if (!root || !head || !ui.setBigTitle) return;
    const io = new IntersectionObserver(([e]) => ui.setBigTitle(e.isIntersecting && e.intersectionRatio > 0.4), { root, threshold: [0, 0.4, 1] });
    io.observe(head.querySelector('h1'));
    return () => { io.disconnect(); ui.setBigTitle(false); };
  }, [sp?.id, s.providerReady]);
  // The action dock only appears while an open request's inline card is scrolled out of view.
  useEffect(() => {
    const root = ref.current;
    ui.setVisibleReqs(null);
    if (!root || !openIds) return;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target.dataset.req, e.isIntersecting && e.intersectionRatio > 0.02));
      ui.setVisibleReqs(new Set([...seen].filter(([, v]) => v).map(([k]) => k)));
    }, { root, threshold: [0, 0.25, 0.5, 0.75, 0.85, 0.95, 1] });
    root.querySelectorAll('[data-req]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sp?.id, openIds]);

  if (!sp) {
    return html`<div class="stream" ref=${ref}><div class="stream-in"><div class="msgs">
      <div class="newp"><h1>What’s this space for?</h1><p>Just start typing — ${s.bot.name} names it from your first message. A name is an option, not a step: add one in the strip if you like.</p></div>
    </div></div></div>`;
  }

  const onboarding = sp.main && !s.providerReady;
  const justMet = sp.main && s.providerReady && ['provider', 'first'].includes(s.step);
  const files = spaceFiles(s, sp.id);
  return html`<div class="stream" ref=${ref}><div class="stream-in">
    ${!onboarding && html`<header class="sp-head" ref=${headRef}>
      <h1>${sp.title}</h1>
      <div class="sp-meta">
        ${sp.main && html`<span><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${16} still /> Main Space</span>`}
        ${sp.pinned && html`<span><${Icon} name="pin" size=${13} /> Pinned</span>`}
        ${files.length > 0 && ui.setShelf && html`<button onClick=${() => { ui.setShelfTab('space'); ui.setShelf(true); }}><${Icon} name="shelf" size=${13} /> ${files.length} ${files.length === 1 ? 'file' : 'files'}</button>`}
        ${sp.archived && html`<span>Archived</span>`}
        <span>Updated ${sp.updated === 'Now' ? 'just now' : sp.updated}</span>
      </div>
    </header>`}
    <div class="msgs">
      ${onboarding && html`<${Prelude} s=${s} toast=${ui.toast} />`}
      ${justMet && html`<div class="event"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${20} still /> ${s.bot.name} joined <span aria-hidden="true">·</span> <span class="ok">Claude connected</span></div>`}
      ${justMet && !msgs.length && html`<div class="m-bot"><p class="say">I’m awake! Say hi.</p><p class="lede">This is our Main Space — ask me anything, or tell me what’s on your mind.</p></div>`}
      ${msgs.map((m) => html`<${Message} key=${m.id} m=${m} s=${s} sp=${sp} ui=${ui} />`)}
    </div>
  </div></div>`;
}

export function awayItems(s, sp) {
  const out = [];
  for (const x of s.spaces) {
    if (x.archived || x.id === sp.id) continue;
    if (x.needsYou) out.push({ id: x.id, text: `${x.main ? 'Main Space' : x.title} needs you`, dot: true });
    else if (x.unread) {
      const conv = s.conversations[x.id] || [];
      let n = 0; for (let i = conv.length - 1; i >= 0 && conv[i].role !== 'user'; i--) if (conv[i].role === 'bot') n++;
      out.push({ id: x.id, text: x.main ? 'Main Space has news' : `${x.title} has ${n || 1} ${n > 1 ? 'replies' : 'reply'}`, dot: true });
    } else if (x.status === 'working') out.push({ id: x.id, text: `${x.title} is working` });
  }
  return out;
}

export function Message({ m, s, sp, ui }) {
  const [open, setOpen] = useState(false);
  if (m.role === 'user') {
    const unsure = m.status === 'uncertain';
    return html`<div class=${'m-user' + (unsure ? ' uncertain' : '')} title=${m.at}>
      ${m.text && html`<div class="bubble">${m.text}</div>`}
      ${(m.files || []).map((f) => FILES[f] && html`<button class="ufile" onClick=${() => act.preview(f)}><${Mini} f=${FILES[f]} /> ${FILES[f].name}</button>`)}
      ${unsure && html`<span class="tag"><i aria-hidden="true"></i>Not confirmed</span>`}
    </div>`;
  }
  if (m.role === 'tool') {
    return html`<button class="tool" aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>
        <${Icon} name="term" size=${15} /> ${m.text} <${Icon} name="chevR" size=${13} className="ic chv" />
      </button>
      ${open && html`<div class="tool-d">${m.at} · finished · nothing changed outside ${s.bot.name}’s folder</div>`}`;
  }
  if (m.role === 'request') {
    const r = m.request;
    if (r.answered) return html`<div class="req-done"><${Icon} name="check" size=${15} /> <b>${r.answered}</b> · ${r.title}</div>`;
    return html`<section class="req" id=${'req-' + m.id} data-req=${m.id} aria-label=${`Needs you: ${r.title}`}>
      <div class="req-l"><${Icon} name="qbubble" size=${15} w=${2} /> Needs you</div>
      <h3>${r.title}</h3>
      ${r.detail && html`<p>${r.detail}</p>`}
      ${r.command && html`<code class="cmd">${r.command}</code>`}
      <${Options} r=${r} onPick=${(o) => answer(s, sp, m, o, ui)} blocked=${ui.blocked === m.id} s=${s} />
    </section>`;
  }
  return html`<div class=${'m-bot' + (m.streaming ? ' streaming' : '')} title=${m.at}>
    <${Markdown} text=${m.text || ' '} />
    ${m.files?.length > 0 && html`<div class="fshelf" role="list" aria-label="Files from this reply">
      ${m.files.map((id) => FILES[id] && html`<button role="listitem" class="fcard" onClick=${() => act.preview(id)} aria-label=${`Open ${FILES[id].name}`}>
        <div class="fthumb"><${Thumb} f=${FILES[id]} /></div>
        <div class="fname">${FILES[id].name}</div>
        <div class="fmeta">${KIND[FILES[id].kind]} · ${FILES[id].size}</div>
      </button>`)}
    </div>`}
  </div>`;
}

export function answer(s, sp, m, o, ui) {
  if (s.connection !== 'online') { act.answer(sp.id, m.id, o); ui.attemptOffline(m.id); return; }
  act.answer(sp.id, m.id, o);
}

export function Options({ r, onPick, blocked, s, small }) {
  // Mobile anatomy: the first choice is the go-ahead. Desktop lays the choices in a row (wide window).
  const cls = (i) => 'btn' + (small ? ' sm' : '') + (i === 0 ? ' primary' : r.kind === 'approval' && i === r.options.length - 1 ? ' ghost' : ' quiet');
  return html`<div class="opts">
    ${r.options.map((o, i) => html`<button class=${cls(i)} onClick=${() => onPick(o)}>${o}</button>`)}
    ${blocked && html`<span class="beside" role="status">${s.connection === 'reconnecting' ? html`<span class="spin"></span> Reconnecting…` : 'Offline — not sent'}</span>`}
  </div>`;
}

// Files are drawn as tiny pages: their real first lines, or the picture itself.
export function Thumb({ f }) {
  switch (f.kind) {
    case 'image': return html`<img class="th-img" src=${f.src} alt="" />`;
    case 'markdown': return html`<div class="th-paper"><b>${firstLine(f)}</b><i></i><i></i><i></i><i></i><i></i></div>`;
    case 'text': {
      const rows = f.body.split('\n').slice(0, 6).map((r) => r.split(','));
      return html`<div class="th-paper th-csv"><table><tbody>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`;
    }
    // Untrusted HTML is never run for a thumbnail: read its title and colour swatches as text.
    case 'html': {
      const sw = [...f.body.matchAll(/class="sw" style="background:(#[0-9a-f]{3,6})"/gi)].map((m) => m[1]).slice(0, 6);
      return html`<div class="th-paper th-web2"><b>${firstLine(f)}</b><span class="sws">${sw.map((c) => html`<i style=${`background:${c}`}></i>`)}</span></div>`;
    }
    case 'pdf': return html`<div class="th-paper"><b>${f.pages[0]}</b><i></i><i></i><i></i><i></i></div>`;
    default: return null;
  }
}
export function Mini({ f }) {
  if (f.kind === 'image') return html`<span class="mini" aria-hidden="true"><img src=${f.src} alt="" /></span>`;
  return html`<span class="mini page" aria-hidden="true"><b>${firstLine(f)}</b><i></i><i></i><i></i></span>`;
}

// ---------------------------------------------------------------------------
// Bottom: the action dock, the bot's presence, its status line, and the composer.

function Bottom({ s, sp, ui }) {
  const name = s.bot.name;
  const msgs = sp ? (s.conversations[sp.id] || []) : [];
  const open = msgs.filter((m) => m.role === 'request' && !m.request.answered);
  const draft = sp ? (s.drafts[sp.id] || '') : s.newSpace.text;
  const setDraft = (t) => (sp ? act.setDraft(sp.id, t) : act.setNewSpace({ text: t }));
  const busy = sp && ['thinking', 'tools', 'replying'].includes(s.botStatus) && sp.status === 'working';
  const asleep = !s.providerReady;
  const [att, setAtt] = useState([]);
  useEffect(() => setAtt([]), [sp?.id]);
  const model = (sp && ui.models[sp.id]) || s.brain.defaultModel;

  const submit = () => {
    if (asleep) return;
    const t = draft.trim();
    if (!t && !att.length) return;
    if (s.connection !== 'online') { if (sp) act.send(sp.id, t, att); else act.startSpace(t, s.newSpace.name); ui.attemptOffline('send'); return; }
    if (!sp) { act.startSpace(t, s.newSpace.name); return; }
    act.send(sp.id, t, att); setAtt([]);
  };
  const docked = ui.visibleReqs ? open.find((m) => !ui.visibleReqs.has(m.id)) : null;
  const activity = activityOf(s);
  const working = ['thinking', 'tools', 'replying', 'waiting'].includes(activity);
  return html`<div class="bottom">
    ${docked && html`<${Dock} s=${s} sp=${sp} m=${docked} n=${open.length} i=${open.indexOf(docked)} ui=${ui} />`}
    <button class=${'presence' + (working ? ' live' : '')} onClick=${() => ui.openBot()} aria-label=${`Open ${name}’s page`}>
      <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${60} activity=${activity} reaction=${s.reaction} reactionKey=${s.reactionKey} />
    </button>
    <${Status} s=${s} sp=${sp} ui=${ui} />
    <${Composer} inputRef=${ui.composerRef} value=${draft} onInput=${setDraft} onSubmit=${submit}
      placeholder=${asleep ? `${name} can reply once it has a brain` : `Message ${name}`}
      disabled=${asleep} busy=${busy} onStop=${() => act.stop(sp.id)}
      notice=${ui.blocked === 'send' && (s.connection === 'reconnecting' ? html`<span class="spin"></span> Reconnecting…` : s.connection === 'lost' ? 'Offline — not sent' : null)}
      model=${model} onModel=${(m) => sp && ui.setModels({ ...ui.models, [sp.id]: m })}
      att=${att} onAttach=${() => setAtt(att.length ? [] : ['samples'])} />
  </div>`;
}

// The same request card, pinned above the composer while its inline copy is out of view.
export function Dock({ s, sp, m, n, i, ui }) {
  const r = m.request;
  const jump = () => document.getElementById('req-' + m.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return html`<section class="req dock" aria-label=${`Needs you: ${r.title}`}>
    <div class="req-l"><${Icon} name="qbubble" size=${15} w=${2} /> Needs you${n > 1 && html`<span class="n">${i + 1} of ${n}</span>`}
      <button class="link" onClick=${jump}>Show in conversation</button></div>
    <h3>${r.title}</h3>
    <${Options} r=${r} small onPick=${(o) => answer(s, sp, m, o, ui)} blocked=${ui.blocked === m.id} s=${s} />
  </section>`;
}

export function Status({ s, sp, ui }) {
  const n = s.bot.name;
  const line = (w, tone = '', extra = null) => html`<div class="status" role="status" aria-live="polite"><span class=${'w ' + tone}>${w}</span>${extra}</div>`;
  // Problems use mobile's InlineNotice: an attention mark, one sentence, one fix.
  const notice = (w, extra = null) => html`<div class="status" role="status" aria-live="polite"><div class="notice"><${Icon} name="excl" size=${16} w=${2} /><span>${w}</span>${extra}</div></div>`;
  if (s.engine === 'failed') return notice(`${n} couldn’t start.`);
  if (s.engine === 'starting') return line('Starting…', 'busy');
  if (s.connection === 'lost') return notice('Offline — your draft is kept.', html`<button class="btn sm primary" onClick=${() => act.reconnect()}>Reconnect</button>`);
  if (s.connection === 'reconnecting') return ui.blocked ? notice('Offline — nothing was sent. Your draft is kept.') : line(html`<span class="beside"><span class="spin"></span> Reconnecting…</span>`, '');
  if (s.checkingUncertain) return line(html`<span class="beside"><span class="spin"></span> Checking whether it arrived…</span>`);
  if (s.uncertain && sp && s.uncertain.spaceId === sp.id) return notice(`${n} may not have received that.`, html`
    <button class="btn sm primary" onClick=${() => act.resolveUncertain('check')}>Check</button>
    <button class="btn sm ghost" onClick=${() => { act.resolveUncertain('again'); ui.focusComposer(); }}>Send again</button>`);
  if (!s.providerReady) return line(s.checkingProviders ? 'Looking for a brain…' : `Asleep — ${n} needs a brain`, '');
  if (sp && sp.status === 'working' && s.botStatus !== 'idle' && s.botStatus !== 'waiting') return line(STATUS_WORDS[s.botStatus], 'busy');
  if (sp?.needsYou) return line(html`<${Icon} name="qbubble" size=${14} w=${2} /> Waiting on your answer`, 'busy');
  if (sp?.status === 'working') return line('Working on it…', 'busy');
  const other = shelf(s).needsYou.find((x) => x.id !== sp?.id);
  if (other) return line(html`<${Icon} name="qbubble" size=${14} w=${2} /> Waiting on you in ${other.title}`, 'busy', html`<button class="link" onClick=${() => ui.openSpace(other.id)}>Go there</button>`);
  return html`<div class="status"><span class="hint"><kbd>⏎</kbd> send · <kbd>⇧⏎</kbd> new line · <kbd>⌘K</kbd> anything</span></div>`;
}

export function Composer({ inputRef, value, onInput, onSubmit, placeholder, disabled, busy, onStop, notice, model, onModel, att, onAttach }) {
  const [menu, setMenu] = useState(false);
  useLayoutEffect(() => {
    const el = inputRef.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 168) + 'px';
  }, [value]);
  const canSend = !disabled && (value.trim() || att.length);
  return html`<div class=${'composer' + (disabled ? ' off' : '')}>
    ${att.length > 0 && html`<div class="c-att">${att.map((f) => html`<span class="ufile"><${Mini} f=${FILES[f]} /> ${FILES[f].name}<button class="x" aria-label="Remove attachment" onClick=${onAttach}><${Icon} name="x" size=${12} /></button></span>`)}</div>`}
    <textarea ref=${inputRef} rows="1" value=${value} placeholder=${placeholder} aria-label="Message" disabled=${disabled}
      onInput=${(e) => onInput(e.target.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); onSubmit(); } }}></textarea>
    <div class="c-row">
      <button class="c-ib" aria-label="Attach a file" title="Attach" aria-pressed=${String(att.length > 0)} disabled=${disabled} onClick=${onAttach}><${Icon} name="plus" w=${2} /></button>
      <div class="model">
        <button aria-haspopup="menu" aria-expanded=${String(menu)} disabled=${disabled} onClick=${() => setMenu(!menu)} aria-label=${`Model: ${model}`}>${model === 'Automatic' ? 'Model' : model}<${Icon} name="chev" size=${13} /></button>
        ${menu && html`<div class="menu" role="menu" onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(false); } }}>
          <h4>Model for this space</h4>
          ${MODELS.map((m) => html`<button role="menuitemradio" aria-checked=${String(m === model)} onClick=${() => { onModel(m); setMenu(false); inputRef.current?.focus(); }}><${Icon} name="check" size=${14} />${m}</button>`)}
        </div>`}
      </div>
      <span class="grow"></span>
      ${notice && html`<span class="c-note beside" role="status">${notice}</span>`}
      ${busy
        ? html`<button class="send" aria-label="Stop" title="Stop" onClick=${onStop}><${Icon} name="stop" /></button>`
        : html`<button class="send" aria-label="Send" title="Send  ⏎" disabled=${!canSend} onClick=${onSubmit}><${Icon} name="up" w=${2.4} /></button>`}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// When the bot cannot start, it says so where it lives.

function EngineDown({ s, ui }) {
  const [details, setDetails] = useState(false);
  const starting = s.engine === 'starting';
  return html`<div class="eng" role="alertdialog" aria-labelledby="eng-h" aria-describedby="eng-p">
    <div class="eng-in">
      <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${96} activity=${starting ? 'thinking' : 'error'} reaction=${starting ? null : 'surprised'} reactionKey=${1} />
      <h2 id="eng-h">${starting ? `Waking ${s.bot.name}…` : `${s.bot.name} couldn’t start.`}</h2>
      <p id="eng-p">${starting ? 'This takes a moment.' : s.engineReason || 'Something went wrong while starting.'}</p>
      <div class="row">
        <button class="btn primary lg" disabled=${starting} onClick=${() => { ui.setRetrying(true); act.retryEngine(); }}>${starting ? html`<span class="beside"><span class="spin"></span></span> Trying again…` : html`<${Icon} name="refresh" /> Try again`}</button>
        ${!starting && html`<button class="btn ghost lg" aria-expanded=${String(details)} onClick=${() => setDetails(!details)}>Details</button>`}
      </div>
      ${details && !starting && html`<pre>${`Botto’s local engine could not listen on 127.0.0.1:3774.
Another app is already using that port.

Quit the other app, or change the port in ${s.bot.name}’s page › Advanced.
Log: ~/Library/Logs/Botto/engine.log`}</pre>`}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Shelf: this Space's files, or all of them.

function Shelf({ s, sp, ui }) {
  const tab = sp ? ui.shelfTab : 'all';
  const files = tab === 'space' && sp ? spaceFiles(s, sp.id) : allFiles(s);
  const made = files.filter((f) => f.role === 'output');
  const refs = files.filter((f) => f.role !== 'output');
  const spaceTitle = (id) => s.spaces.find((x) => x.id === id)?.title || '';
  const row = (f) => html`<button class="frow" onClick=${() => act.preview(f.id)}>
    <${Mini} f=${f} /><span class="t"><b>${f.name}</b><small>${f.size} · ${tab === 'all' ? spaceTitle(f.space) : f.made.split(' · ')[1] || f.made}</small></span>
  </button>`;
  return html`<aside class="shelf" aria-label="Files">
    <div class="shelf-c">
      <div class="shelf-h"><h2>Files</h2>
        <button class="ib" aria-label="Close files" onClick=${() => ui.setShelf(false)}><${Icon} name="x" /></button>
      </div>
      <div class="seg" role="tablist" aria-label="Which files">
        ${sp && html`<button role="tab" aria-selected=${String(tab === 'space')} onClick=${() => ui.setShelfTab('space')}>${sp.title}</button>`}
        <button role="tab" aria-selected=${String(tab === 'all')} onClick=${() => ui.setShelfTab('all')}>All files</button>
      </div>
      <div class="shelf-l" role="tabpanel">
        ${!files.length && html`<p class="empty">Nothing here yet. Files ${s.bot.name} makes, and files you share, land here.</p>`}
        ${made.length > 0 && html`<div class="shelf-g">Made by ${s.bot.name}</div>${made.map(row)}`}
        ${refs.length > 0 && html`<div class="shelf-g">Shared by you</div>${refs.map(row)}`}
      </div>
    </div>
  </aside>`;
}

function Preview({ s, ui }) {
  const f = FILES[s.preview];
  const boxRef = useRef();
  useEffect(() => { boxRef.current?.focus(); }, [s.preview]);
  if (!f) return null;
  const by = f.made.replace('Pip', s.bot.name);
  const full = f.kind === 'html';
  return html`
    <div class="scrim blur" onClick=${() => act.closePreview()}></div>
    <div class="center"><div class="pv" role="dialog" aria-modal="true" aria-labelledby="pv-t" tabindex="-1" ref=${boxRef}>
      <div class="pv-h">
        <${Mini} f=${f} />
        <div class="t"><h2 id="pv-t">${f.name}</h2><p>${KIND[f.kind]} · <span class="mono">${f.size}</span> · ${by}</p></div>
        <div class="pv-act">
          <button class="btn sm ghost" onClick=${() => ui.toast('Shown in Finder')}><${Icon} name="folder" size=${15} /> Show in Finder</button>
          <button class="btn sm ghost" onClick=${() => ui.toast('Share sheet would open')}><${Icon} name="share" size=${15} /> Share</button>
          <button class="btn sm primary" title="Close  esc" onClick=${() => act.closePreview()}>Done</button>
        </div>
      </div>
      ${full && html`<div class="iso"><${Icon} name="shield" size=${15} /> Shown isolated and offline — this page can’t reach the internet or your Mac.</div>`}
      <div class=${'pv-b' + (full ? ' full' : '')}><${FileBody} file=${f} /></div>
    </div></div>`;
}

// ---------------------------------------------------------------------------
// The bot's page: a profile that slides over the stream.

// Mobile's order and names: hero, Personality, What <name> remembers, Routines, Skills, Made by <name>, Advanced.
function BotPanel({ s, ui }) {
  const b = s.brain, n = s.bot.name;
  const [look, setLook] = useState(false);
  const [memText, setMemText] = useState(false);
  const adv = ui.botOpts.advanced;
  const advRef = useRef();
  const boxRef = useRef();
  useEffect(() => { if (adv) advRef.current?.scrollIntoView({ block: 'start' }); boxRef.current?.focus(); }, []);
  const save = b.saveState === 'saving' ? html`<span class="st">Saving…</span>` : b.saveState === 'saved' ? html`<span class="st ok">Saved</span>` : null;
  const memories = b.memory.split('\n').filter((l) => l.trim());
  const forget = (i) => { act.editBrain('memory', memories.filter((_, j) => j !== i).join('\n')); ui.toast('Forgotten'); };
  const made = allFiles(s).filter((f) => f.role === 'output');
  const Sec = (title, extra, body) => html`<section class="bp-sec"><div class="bp-h"><h3>${title}</h3>${extra}</div>${body}</section>`;
  return html`
    <div class="scrim" onClick=${ui.closeView}></div>
    <aside class="panel" role="dialog" aria-modal="true" aria-label=${`${n}’s page`} tabindex="-1" ref=${boxRef}>
      <div class="panel-top">
        <button class="btn sm ghost" onClick=${ui.openPair}><${Icon} name="phone" size=${15} /> Pair a phone</button>
        <button class="ib" aria-label="Close (Esc)" onClick=${ui.closeView}><${Icon} name="x" /></button>
      </div>
      <div class="panel-scroll">
        <div class="bp-face">
          <button aria-label="Change look" onClick=${() => setLook(!look)} style="border-radius:28px">
            <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${96} activity=${activityOf(s) === 'waiting' ? 'idle' : activityOf(s)} reaction=${s.reaction} reactionKey=${s.reactionKey} />
          </button>
          <input class="bp-name" value=${n} aria-label="Name" maxlength="24" onInput=${(e) => act.rename_bot(e.target.value)} />
          <button class="link" aria-expanded=${String(look)} onClick=${() => setLook(!look)}>${look ? 'Done' : 'Change look'}</button>
        </div>
        ${look && html`<div class="bp-look">
          <${FaceShapes} value=${s.bot.shape} color=${s.bot.color} size=${34} className="pick-shapes" onPick=${(sh) => act.setLook(sh, s.bot.color)} />
          <${FaceColors} value=${s.bot.color} className="pick-colors" onPick=${(c) => act.setLook(s.bot.shape, c)} />
          <${FaceMaterials} value=${s.bot.material} className="pick-mats" onPick=${(m) => act.setLook(s.bot.shape, s.bot.color, m)} />
        </div>`}

        ${Sec('Personality', save, html`<textarea class="bp-text" aria-label="Personality" value=${b.personality} onInput=${(e) => act.editBrain('personality', e.target.value)}></textarea>`)}

        ${Sec(`What ${n} remembers`, html`<button class="link" onClick=${() => setMemText(!memText)}>${memText ? 'Show as list' : 'Edit as text'}</button>`,
          memText
            ? html`<textarea class="bp-text" aria-label=${`What ${n} remembers`} value=${b.memory} onInput=${(e) => act.editBrain('memory', e.target.value)}></textarea>`
            : html`<ul class="mem">${memories.map((l, i) => html`<li><span>${l.replace(/^- /, '')}</span><button class="forget" onClick=${() => forget(i)} aria-label=${`Forget: ${l.replace(/^- /, '')}`}>Forget</button></li>`)}
                ${!memories.length && html`<li class="none">Nothing yet. ${n} remembers things you tell it.</li>`}</ul>`)}

        ${Sec('Routines', null, html`<div class="bp-list">${b.routines.map((r) => html`<div class="bp-item"><span class="t"><b>${r.name}</b><small>${r.schedule} · in ${r.space}</small></span>
          <button class="switch" role="switch" aria-checked=${String(r.enabled)} aria-label=${r.name} onClick=${() => act.toggleRoutine(r.id)}></button></div>`)}</div>`)}

        ${Sec('Skills', null, html`<div class="bp-list">${b.skills.map((k) => html`<div class="bp-item"><span class="t"><b>${k.name}</b><small>${k.detail}</small></span></div>`)}</div>`)}

        ${Sec(`Made by ${n}`, made.length > 0 && html`<button class="link" onClick=${() => { ui.closeView(); ui.setShelfTab('all'); ui.setShelf(true); }}>See all</button>`,
          made.length ? html`<div class="made">${made.slice(0, 6).map((f) => html`<button class="made-c" onClick=${() => act.preview(f.id)} aria-label=${`Open ${f.name}`}><span class="fthumb"><${Thumb} f=${f} /></span><span class="nm">${f.name}</span></button>`)}</div>`
            : html`<p class="bp-empty">Files ${n} makes will show up here.</p>`)}

        <section class="bp-sec adv-sec" ref=${advRef}>
          <button class="adv-link" aria-expanded=${String(adv)} onClick=${() => ui.setBotOpts({ ...ui.botOpts, advanced: !adv })}>
            <span><b>Advanced</b><small>Model, files on this Mac, connection</small></span><${Icon} name="chev" size=${14} className="ic chv" />
          </button>
          ${adv && html`<div class="adv">
            <div class="adv-row col"><span class="t">Default model<small>For new messages; each space can pick its own</small></span>
              <div class="seg mini-seg" role="radiogroup" aria-label="Default model">${MODELS.map((m) => html`<button role="radio" aria-checked=${String(b.defaultModel === m)} aria-selected=${String(b.defaultModel === m)} onClick=${() => act.setDefaultModel(m)}>${m.replace('Claude ', '')}</button>`)}</div></div>
            <div class="adv-row"><span class="t">${n}’s folder<small>~/Botto/${n}</small></span><button class="btn sm ghost" onClick=${() => ui.toast('Shown in Finder')}>Show in Finder</button></div>
            <div class="adv-row"><span class="t">Local engine<small>127.0.0.1 · port 3774 · ${s.engine === 'ready' ? 'running' : s.engine}</small></span><button class="btn sm ghost" disabled=${s.engine === 'starting'} onClick=${() => act.retryEngine()}>${s.engine === 'starting' ? 'Restarting…' : 'Restart'}</button></div>
            <div class="adv-row"><span class="t">Server log<small>~/Library/Logs/Botto/engine.log</small></span><button class="btn sm ghost" onClick=${() => ui.toast('Log would open in Console')}>Open log</button></div>
            <div class="adv-row"><span class="t">Phones<small>${s.pairing.paired.length ? s.pairing.paired.map((p) => `${p.name} · ${p.since}`).join(', ') : 'None paired yet'}</small></span><button class="btn sm ghost" onClick=${ui.openPair}>Pair</button></div>
          </div>`}
        </section>
      </div>
    </aside>`;
}

// ---------------------------------------------------------------------------
// Pairing: one modal, out of the menus.

function Pair({ s, ui }) {
  const left = useCountdown(s.pairing.expiresAt);
  const expired = left === '0:00';
  const just = s.pairing.paired.some((p) => p.since === 'Paired just now');
  const n = s.bot.name;
  const [seed, setSeed] = useState(7);
  const boxRef = useRef();
  useEffect(() => { boxRef.current?.focus(); }, []);
  return html`
    <div class="scrim blur" onClick=${ui.closeView}></div>
    <div class="center"><div class="pair" role="dialog" aria-modal="true" aria-labelledby="pair-t" tabindex="-1" ref=${boxRef}>
      <button class="ib close" aria-label="Close (Esc)" onClick=${ui.closeView}><${Icon} name="x" /></button>
      ${just ? html`<div class="paired">
          <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${96} reaction="happy" reactionKey=${s.reactionKey} />
          <h2 id="pair-t">${n} is on your phone.</h2>
          <p>Say hi from your iPhone — your Spaces and files are there too. Turn on notifications in the app so ${n} can tell you when it needs you.</p>
          <button class="btn primary lg" onClick=${ui.closeView}>Done</button>
        </div>`
      : html`
        <div class=${'qr-card' + (expired ? ' expired' : '')}>
          <${FakeQR} size=${232} seed=${seed} />
          ${expired && html`<span class="exp">Code expired</span>`}
        </div>
        <div>
          <h2 id="pair-t">Take ${n} with you</h2>
          <p>Open Botto on your iPhone and scan this code. It works once.</p>
          <p class="sub2">Your phone talks straight to your Mac over Wi-Fi, Tailscale, or your own tunnel. No account needed.</p>
          <div class="count" role="timer" aria-live="off"><b>${left}</b> ${expired ? 'expired — make a new code' : 'until this code expires'}</div>
          <div class="opts" style="margin-top:0">
            <button class=${'btn' + (expired ? ' primary' : '')} onClick=${() => { act.freshLink(); setSeed(seed + 4); }}><${Icon} name="refresh" size=${15} /> New code</button>
            <button class="btn ghost" onClick=${() => ui.toast('Pairing link copied')}><${Icon} name="copy" size=${15} /> Copy link</button>
          </div>
          <div class="routes" aria-label="Ways your phone can reach ${n}">
            ${s.pairing.routes.map((r) => html`<span class=${'route' + (r.ok ? '' : ' no')} title=${r.ok ? r.origin : r.why}><${Icon} name=${r.ok ? 'check' : 'dash'} size=${14} w=${2.2} />${r.name}</span>`)}
          </div>
          <div class="note"><${Icon} name="bell" size=${15} /><span>Notifications are off on this phone. After pairing, turn them on in the app to hear when ${n} needs you.</span></div>
          <button class="sim" onClick=${() => act.phonePaired()}>Simulate scan (prototype)</button>
        </div>`}
    </div></div>`;
}

// ---------------------------------------------------------------------------
// All Spaces: the full list, in shelf order, with Archived last.

function AllSpaces({ s, sp, ui }) {
  const sh = shelf(s);
  const [arch, setArch] = useState(!!sp?.archived);
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('button')?.focus(); }, []);
  const left = Math.max(12, Math.min(ui.allMenu - 120, innerWidth - 372));
  const row = (x) => html`<button class="srow" aria-current=${sp?.id === x.id ? 'page' : null} onClick=${() => ui.openSpace(x.id)}>
    ${x.main ? html`<span class="pal-ico"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${22} still /></span>` : html`<span class="pal-ico">${x.title[0]}</span>`}
    <span class="t"><b class=${x.unread || x.needsYou ? 'unread' : ''}>${x.title}</b>${x.needsYou
      ? html`<small class="wait"><${Icon} name="qbubble" size=${13} w=${2} /> Waiting on you: ${x.preview}</small>`
      : html`<small>${x.preview || 'Nothing yet'}</small>`}</span>
    <span class="when">${x.status === 'working' ? html`<span class="work" aria-label="working"><i></i><i></i><i></i></span>` : x.unread ? html`<span class="dot" aria-label="unread"></span>` : x.updated === 'Now' ? 'now' : x.updated}</span>
  </button>`;
  return html`
    <div class="scrim clear" onClick=${() => ui.setAllMenu(null)}></div>
    <div class="allm" ref=${ref} role="dialog" aria-label="All spaces" style=${`left:${left}px`}
      onKeyDown=${(e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const bs = [...ref.current.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement);
        bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
      }}>
      <button class="srow newrow" onClick=${ui.newSpace}><span class="pal-ico"><${Icon} name="plus" /></span><span class="t"><b>New space</b></span><span class="when">⌘N</span></button>
      <hr />
      ${sh.main && row(sh.main)}
      ${sh.pinned.length > 0 && html`<h4>Pinned</h4>${sh.pinned.map(row)}`}
      ${sh.others.length > 0 && html`<h4>Spaces</h4>${sh.others.map(row)}`}
      ${sh.archived.length > 0 && html`<hr /><button class="arch-t" aria-expanded=${String(arch)} onClick=${() => setArch(!arch)}>Archived · ${sh.archived.length}<${Icon} name="chev" size=${13} className="ic chv" /></button>${arch && sh.archived.map(row)}`}
    </div>`;
}

// ---------------------------------------------------------------------------
// ⌘K: search Spaces and files, and do anything.

function Palette({ s, sp, ui }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [mode, setMode] = useState('list');
  const [rn, setRn] = useState(sp?.title || '');
  const inputRef = useRef();
  const listRef = useRef();
  const n = s.bot.name;
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, [mode]);
  const close = () => { ui.setPal(false); ui.focusComposer(); };
  const run = (it) => { if (it.keep) it.run(); else { ui.setPal(false); it.run(); } };

  const groups = useMemo(() => {
    const chips = chipOrder(s);
    const spaceItem = (x) => {
      const idx = chips.indexOf(x);
      return {
        id: 'sp-' + x.id, label: x.title, sub: x.archived ? 'Archived' : x.preview, run: () => ui.openSpace(x.id),
        icon: x.main ? html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${20} still />` : x.title[0],
        hint: html`${x.needsYou ? html`<span class="q">?</span>` : x.status === 'working' ? html`<span class="work"><i></i><i></i><i></i></span>` : null}${idx >= 0 && idx < 9 ? `⌘${idx + 1}` : ''}`,
      };
    };
    const acts = [
      { id: 'new', label: 'New space', icon: html`<${Icon} name="plus" />`, hint: '⌘N', run: ui.newSpace },
      { id: 'bot', label: `Open ${n}’s page`, sub: 'Personality, memory, routines', icon: html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${20} still />`, hint: '⌘I', run: () => ui.openBot() },
      { id: 'pair', label: 'Pair a phone', sub: `Take ${n} with you`, icon: html`<${Icon} name="phone" />`, run: ui.openPair },
      { id: 'files', label: ui.shelfOpen ? 'Hide files' : 'Files', sub: 'Everything made and shared', icon: html`<${Icon} name="shelf" />`, hint: '⌘⇧F', run: () => ui.setShelf(!ui.shelfOpen) },
      sp && { id: 'rename', label: `Rename “${sp.title}”`, icon: html`<${Icon} name="pencil" />`, keep: true, run: () => { setRn(sp.title); setMode('rename'); } },
      sp && !sp.main && { id: 'pin', label: `${sp.pinned ? 'Unpin' : 'Pin'} “${sp.title}”`, icon: html`<${Icon} name="pin" />`, run: () => { act.pin(sp.id); ui.toast(sp.pinned ? 'Unpinned' : 'Pinned — it stays near the front'); } },
      sp && !sp.main && { id: 'archive', label: `${sp.archived ? 'Unarchive' : 'Archive'} “${sp.title}”`, icon: html`<${Icon} name="archive" />`, run: () => { act.archive(sp.id); ui.toast(sp.archived ? 'Back in your Spaces' : 'Archived — find it under All Spaces'); } },
      { id: 'all', label: 'All spaces', sub: 'Including archived', icon: html`<${Icon} name="spaces" />`, run: () => ui.setAllMenu(innerWidth / 2) },
      { id: 'settings', label: 'Settings & Advanced', sub: 'Model, folder, port, log, restart', icon: html`<${Icon} name="sliders" />`, hint: '⌘,', run: () => ui.openBot(true) },
    ].filter(Boolean);
    const query = q.trim().toLowerCase();
    if (!query) {
      return [
        { label: 'Jump to', items: chips.filter((x) => x.id !== sp?.id).slice(0, 5).map(spaceItem) },
        { label: 'Do', items: acts },
      ];
    }
    const words = query.split(/\s+/);
    const hit = (t) => words.every((w) => t.toLowerCase().includes(w));
    const score = (t) => (t.toLowerCase().startsWith(words[0]) ? 0 : 1);
    const by = (a, b) => score(a.label) - score(b.label);
    const spaces = s.spaces.filter((x) => hit(x.title)).map(spaceItem).sort(by);
    const files = allFiles(s).filter((f) => hit(f.name)).map((f) => ({
      id: 'f-' + f.id, label: f.name, sub: `${s.spaces.find((x) => x.id === f.space)?.title || ''} · ${f.made.replace('Pip', n)}`,
      icon: html`<${Mini} f=${f} />`, hint: f.size, run: () => act.preview(f.id),
    }));
    const doing = acts.filter((a) => hit(a.label) || (a.sub && hit(a.sub))).sort(by);
    return [{ label: 'Spaces', items: spaces }, { label: 'Files', items: files }, { label: 'Do', items: doing }].filter((g) => g.items.length);
  }, [q, s, sp, ui.shelfOpen]);
  const flat = groups.flatMap((g) => g.items);
  useEffect(() => setI(0), [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [i]);

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (mode === 'rename') setMode('list'); else close(); return; }
    if (mode === 'rename') { if (e.key === 'Enter') { e.preventDefault(); act.rename(sp.id, rn); ui.setPal(false); ui.toast('Renamed'); ui.focusComposer(); } return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % Math.max(1, flat.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + flat.length) % Math.max(1, flat.length)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (flat[i]) run(flat[i]); }
  };
  const mark = (label) => {
    const w = q.trim().split(/\s+/)[0];
    if (!w) return label;
    const at = label.toLowerCase().indexOf(w.toLowerCase());
    return at < 0 ? label : html`${label.slice(0, at)}<mark>${label.slice(at, at + w.length)}</mark>${label.slice(at + w.length)}`;
  };
  let k = -1;
  return html`
    <div class="scrim" style="background:color-mix(in oklab,var(--scrim) 60%,transparent)" onClick=${close}></div>
    <div class="pal" role="dialog" aria-modal="true" aria-label="Search or do anything">
      <div class="pal-in">
        <${Icon} name=${mode === 'rename' ? 'pencil' : 'search'} size=${19} />
        ${mode === 'rename'
          ? html`<input ref=${inputRef} value=${rn} onInput=${(e) => setRn(e.target.value)} onKeyDown=${onKey} aria-label="New name for this Space" /><span class="pal-mode">Rename · ⏎ to save</span>`
          : html`<input ref=${inputRef} value=${q} placeholder="Search spaces and files" onInput=${(e) => setQ(e.target.value)} onKeyDown=${onKey}
              role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" aria-activedescendant=${flat[i] ? 'pal-' + flat[i].id : null} aria-label="Search or do anything" />`}
        <kbd>esc</kbd>
      </div>
      ${mode === 'list' && html`<div class="pal-list" id="pal-list" role="listbox" ref=${listRef} aria-label="Results">
        ${!flat.length && html`<div class="pal-none">Nothing matches “${q}”. Try a Space, a file, or “new”.</div>`}
        ${groups.map((g) => html`<div role="group" aria-label=${g.label}><div class="pal-g" aria-hidden="true">${g.label}</div>
          ${g.items.map((it) => { k++; const me = k; return html`<div class="pal-row" role="option" id=${'pal-' + it.id} aria-selected=${String(me === i)}
              onMouseMove=${() => me !== i && setI(me)} onClick=${() => run(it)}>
            <span class="pal-ico">${it.icon}</span>
            <span class="pal-l"><b>${mark(it.label)}</b>${it.sub && html`<small>${it.sub}</small>`}</span>
            ${it.hint && html`<span class="pal-k">${it.hint}</span>`}
          </div>`; })}
        </div>`)}
      </div>
      <div class="pal-foot"><span><kbd>↑↓</kbd> move</span><span><kbd>⏎</kbd> open</span><span><kbd>esc</kbd> close</span></div>`}
    </div>`;
}

