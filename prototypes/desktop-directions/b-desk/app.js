// PROTOTYPE ONLY. Direction B — "Desk": mobile's Spaces drawer kept open as a sidebar; every place is a row in it.
import { html, useState, useEffect, useStore, selectedSpace, act as coreAct } from '../shared/core.js';
import { Icon } from './icons.js';
import { useUI, setUI, getUI, Menu, Toast, Strip } from './ui.js';
import { Sidebar } from './sidebar.js';
import { ChatHeader, PageHeader, SpaceView, Details, spaceFiles, detailsOpen, cueOf } from './space.js';
import { BotPage, PhonePage, FilesPage, FilesFilter, Recovery, QuickLook, LogSheet } from './pages.js';
import { FirstRun } from './firstrun.js';

// The launch step starts the engine on its own (it is not a user concept).
let launching = false;
addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-go') launching = false; });

function useNarrow() {
  const [n, setN] = useState(innerWidth < 1080);
  useEffect(() => { const f = () => setN(innerWidth < 1080); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return n;
}

function strip(s, act, view) {
  if (s.engine === 'failed') return html`<${Strip} tone="red" text=${`${s.bot.name} couldn’t start. ${s.engineReason || ''}`}
    primary=${{ label: 'Try Again', onClick: () => act.retryEngine() }} secondary=${{ label: 'Show Log', onClick: () => setUI({ log: true }) }} />`;
  if (s.engine === 'starting') return html`<${Strip} tone="amber" busy text=${`Starting ${s.bot.name}…`} />`;
  if (s.connection === 'reconnecting') return html`<${Strip} tone="amber" busy text="Reconnecting… your spaces and draft are kept." primary=${{ label: 'Reconnect', onClick: () => {} }} />`;
  if (s.connection === 'lost') return html`<${Strip} tone="amber" text="Connection lost — your spaces and draft are kept."
    primary=${{ label: 'Reconnect', onClick: () => act.reconnect() }} />`;
  if (s.uncertain && view === 'space' && s.selected === s.uncertain.spaceId) {
    if (s.checkingUncertain) return html`<${Strip} tone="amber" busy text=${`Checking whether ${s.bot.name} got your last message…`} primary=${{ label: 'Check', onClick: () => {} }} />`;
    return html`<${Strip} tone="amber" text=${`${s.bot.name} may not have received your last message.`}
      primary=${{ label: 'Check', onClick: () => act.resolveUncertain('check') }}
      secondary=${{ label: 'Send Again', onClick: () => { act.resolveUncertain('again'); setUI((u) => ({ composerTick: u.composerTick + 1 })); } }} />`;
  }
  return null;
}

export function App() {
  const [s, act] = useStore();
  const u = useUI();
  const narrow = useNarrow();
  const [filesFilter, setFilesFilter] = useState('all');

  // Engine starts with the app; launch moves on by itself.
  useEffect(() => {
    if (s.step === 'launch' && s.engine === 'starting' && !s.bot.setUp && !launching) { launching = true; act.startEngine(); }
    if (s.step !== 'launch') launching = false;
  });
  // Remember where to return when a New Space draft is abandoned.
  useEffect(() => { if (s.selected) setUI({ prevSelected: s.selected }); }, [s.selected]);
  // Close the new-space row if the user leaves without sending.
  useEffect(() => { if (u.blocked && s.connection === 'online') setUI({ blocked: null }); }, [s.connection]);

  const firstRun = !s.bot.setUp || !s.providerReady;
  const failed = s.engine === 'failed' || (s.engine === 'starting' && s.bot.setUp);
  const view = s.view === 'setup' ? 'space' : s.view;
  const sp = selectedSpace(s);

  // Keyboard: modifier shortcuts work anywhere; Esc closes the top-most thing.
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const st = getUI();
      if (firstRun) return;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); act.newSpacePage(); setUI((x) => ({ composerTick: x.composerTick + 1 })); return; }
      if (mod && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); dispatchEvent(new Event('desk-search')); return; }
      if (mod && e.key === ',') { e.preventDefault(); act.show('bot'); return; }
      if (mod && e.altKey && (e.code === 'Digit0' || e.key === '0')) { e.preventDefault(); toggleDetails(); return; }
      if (mod && e.key === '1') { e.preventDefault(); act.open('main'); return; }
      if (e.key === 'Escape') {
        if (st.menu || st.log || s.preview) return; // handled by the overlay itself
        if (s.view === 'new') { e.preventDefault(); act.open(st.prevSelected || 'main'); }
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  if (firstRun) return html`<div class="win"><${FirstRun} s=${s} act=${act} /><${Toast} /><${Menu} /></div>`;

  const showDetails = view === 'space' && sp && !failed && detailsOpen(s, u, sp.id, narrow);
  function toggleDetails() {
    const cur = getSelected();
    if (!cur) return;
    setUI((x) => ({ details: { ...x.details, [cur.id]: !detailsOpen(s, x, cur.id, narrow) } }));
  }
  function getSelected() { return view === 'space' ? selectedSpace(s) : null; }

  let toolbar, body;
  if (failed) {
    toolbar = html`<${ChatHeader} s=${s} act=${act} title=${sp?.title || s.bot.name} cue=${{ text: s.engine === 'failed' ? 'Couldn’t start' : 'Starting…', quiet: s.engine !== 'failed', tone: s.engine === 'failed' ? 'red' : '', activity: s.engine === 'failed' ? 'error' : 'thinking' }} />`;
    body = html`<${Recovery} s=${s} act=${act} />`;
  } else if (view === 'new') {
    toolbar = html`<${ChatHeader} s=${s} act=${act} title=${s.newSpace.name.trim() || 'New space'} meta="Starts with your first message" />`;
    body = html`<${SpaceView} s=${s} act=${act} isNew />`;
  } else if (view === 'bot') {
    toolbar = html`<${PageHeader} title=${`${s.bot.name}’s page`} meta="Personality, memory, routines" />`;
    body = html`<${BotPage} s=${s} act=${act} />`;
  } else if (view === 'pair') {
    toolbar = html`<${PageHeader} title="Phone" meta=${s.pairing.paired.length ? `Paired with ${s.pairing.paired.length} iPhone` : 'Not paired'} />`;
    body = html`<${PhonePage} s=${s} act=${act} />`;
  } else if (view === 'files') {
    toolbar = html`<${PageHeader} title="Files" meta="From every space"><${FilesFilter} filter=${filesFilter} setFilter=${setFilesFilter} botName=${s.bot.name} /></${PageHeader}>`;
    body = html`<${FilesPage} s=${s} act=${act} filter=${filesFilter} />`;
  } else if (sp) {
    const n = spaceFiles(s, sp.id).length;
    const meta = [sp.main ? 'Main space' : null, sp.pinned ? 'Pinned' : null, n ? `${n} file${n > 1 ? 's' : ''}` : null, sp.archived ? 'Archived' : null].filter(Boolean).join(' · ');
    toolbar = html`<${ChatHeader} s=${s} act=${act} title=${sp.title} cue=${cueOf(s, sp)} meta=${meta || 'Space'}>
      <button type="button" class=${`icon-btn tb ${showDetails ? 'on' : ''}`} aria-pressed=${String(!!showDetails)} aria-label="Details (⌥⌘0)" title="Show Details  ⌥⌘0" onClick=${toggleDetails}><${Icon} name="sidebarRight" size=${17} /></button>
    </${ChatHeader}>`;
    body = html`<${SpaceView} s=${s} act=${act} />`;
  } else {
    toolbar = html`<${PageHeader} title="" />`;
    body = null;
  }

  return html`<div class=${`win app ${showDetails ? 'with-details' : ''} ${narrow ? 'narrow' : ''}`}>
    <${Sidebar} s=${s} act=${act} view=${view} />
    <main class="main" aria-label="Content">
      ${toolbar}
      ${strip(s, act, view)}
      <div class="body">${body}</div>
    </main>
    ${showDetails && html`<${Details} s=${s} act=${act} sp=${sp} overlay=${narrow} />`}
    <${QuickLook} s=${s} act=${act} />
    ${u.log && html`<${LogSheet} s=${s} />`}
    <${Menu} />
    <${Toast} />
  </div>`;
}
