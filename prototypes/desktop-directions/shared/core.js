// PROTOTYPE ONLY. Shared fake BottoService, seeded scenes and helpers for every design direction.
// Nothing here talks to a network, an engine, or the file system.
import { html, render, useState, useEffect, useRef, useMemo, useLayoutEffect } from './vendor/preact-htm.js';
export { html, render, useState, useEffect, useRef, useMemo, useLayoutEffect };
import { FACE_CSS, setDefaultMaterial } from './face.js';
export { Face, FaceShapes, FaceColors, FaceMaterials, FACE_CSS, SHAPES, COLORS, MATERIALS, STILL, shapeName } from './face.js';

// ---------------------------------------------------------------------------
// The steps every direction must show, in journey order.

import { STEPS } from './core-steps.js';
export { STEPS };

// Query string or hash (#step=…&theme=…): artifact hosts may strip query strings.
const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
export const PARAMS = params;

/** Sets data-theme from ?theme=light|dark (default follows the system). */
export function applyTheme() {
  const t = params.get('theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'botto-proto-theme') {
      const v = e.data.theme;
      if (v === 'light' || v === 'dark') document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme;
    }
  });
}

// ---------------------------------------------------------------------------
// Seeded content

export const MODELS = ['Automatic', 'Claude Sonnet 5.5', 'Claude Opus 5.5', 'Codex'];

const QUOTE_MD = `# Kitchen quotes, side by side

Three contractors quoted the same layout. **Hollis & Daughter** is the best value if you can wait until March.

| Contractor | Price | Start | Notes |
| --- | --- | --- | --- |
| Hollis & Daughter | $18,400 | March 3 | Includes permit, quartz counters |
| Northline Builds | $21,900 | Feb 10 | Fastest, cabinets extra |
| Casa Remodel | $16,750 | April 21 | Laminate counters only |

## What I'd ask before choosing

- Does Hollis's price hold if the sink moves to the window?
- Can Northline bundle the cabinets?
- Casa's laminate saves $1,600 — is it worth the look?
`;

const CSV = `item,low,high\nCabinets,6200,8400\nCounters,2900,4100\nAppliances,3800,5200\nLabor,4300,5600\nPermit,450,600`;

const MOOD_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>
body{margin:0;font:15px/1.4 Georgia,serif;background:#f4efe6;color:#2d2a26;padding:28px}
h1{font-weight:normal;font-size:28px;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.sw{height:120px;border-radius:6px}.sw+p{margin:6px 0 0;font-size:13px;color:#6b645b}</style></head><body>
<h1>Warm oak &amp; soft white</h1><div class="grid">
<div><div class="sw" style="background:#c89b6d"></div><p>White oak, matte</p></div>
<div><div class="sw" style="background:#efe9df"></div><p>Quartz, “Snowdrift”</p></div>
<div><div class="sw" style="background:#4a5a4f"></div><p>Sage tile backsplash</p></div>
<div><div class="sw" style="background:#2f2d2b"></div><p>Black hardware</p></div>
<div><div class="sw" style="background:#d9c7a7"></div><p>Linen shades</p></div>
<div><div class="sw" style="background:#b5683f"></div><p>Terracotta accents</p></div></div>
<img src="https://tracker.example.com/pixel.png" alt="" width="1" height="1">
<script>fetch('https://example.com/steal')</script></body></html>`;

const LAYOUT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420"><rect width="640" height="420" fill="#fbf8f2"/>
<g fill="none" stroke="#3b342c" stroke-width="6"><rect x="40" y="40" width="560" height="340"/></g>
<g fill="#e7dccb" stroke="#3b342c" stroke-width="2"><rect x="40" y="40" width="560" height="70"/><rect x="40" y="110" width="70" height="200"/><rect x="250" y="200" width="180" height="80" rx="4"/></g>
<rect x="300" y="44" width="120" height="16" fill="#8fb3c9"/><circle cx="360" cy="76" r="18" fill="#fff" stroke="#3b342c" stroke-width="2"/>
<g font-family="Helvetica,Arial" font-size="15" fill="#3b342c"><text x="58" y="82">Counters</text><text x="296" y="246">Island</text><text x="332" y="104">Sink at window</text><text x="50" y="216" transform="rotate(-90 70 216)">Pantry</text></g>
<g stroke="#c2410c" stroke-width="2" stroke-dasharray="6 5"><path d="M110 340 H600"/></g><text x="520" y="362" font-family="Helvetica" font-size="13" fill="#c2410c">14 ft</text></svg>`;

export const FILES = {
  quote: { id: 'quote', name: 'Kitchen quotes.md', kind: 'markdown', size: '2 KB', role: 'output', space: 'kitchen', made: 'Made by Pip · today 9:12', body: QUOTE_MD },
  layout: { id: 'layout', name: 'Layout with island.png', kind: 'image', size: '184 KB', role: 'output', space: 'kitchen', made: 'Made by Pip · today 9:12', src: 'data:image/svg+xml;utf8,' + encodeURIComponent(LAYOUT_SVG) },
  budget: { id: 'budget', name: 'Budget ranges.csv', kind: 'text', size: '1 KB', role: 'output', space: 'kitchen', made: 'Made by Pip · today 9:12', body: CSV },
  mood: { id: 'mood', name: 'Mood board.html', kind: 'html', size: '3 KB', role: 'output', space: 'kitchen', made: 'Made by Pip · today 9:13', body: MOOD_HTML },
  samples: { id: 'samples', name: 'Countertop samples.pdf', kind: 'pdf', size: '1.2 MB', role: 'reference', space: 'kitchen', made: 'You shared · yesterday', pages: ['Snowdrift quartz — $78/sq ft', 'Calacatta laminate — $31/sq ft', 'Butcher block oak — $54/sq ft'] },
  itinerary: { id: 'itinerary', name: 'Kyoto itinerary.md', kind: 'markdown', size: '3 KB', role: 'output', space: 'japan', made: 'Made by Pip · Tuesday', body: '# Kyoto, four days\n\n- **Day 1** — Arrive, Gion at dusk\n- **Day 2** — Fushimi Inari early, Nishiki market\n- **Day 3** — Arashiyama, ryokan night\n- **Day 4** — Philosopher’s Path, depart\n' },
  w2: { id: 'w2', name: 'W-2 2026.pdf', kind: 'pdf', size: '240 KB', role: 'reference', space: 'taxes', made: 'You shared · Nov 18', pages: ['Wages, tips: $—', 'Federal tax withheld: $—'] },
};

const SOUL = `Pip is warm, direct and a little playful. It keeps answers short unless you ask for depth, says when it isn’t sure, and always offers one next step.

Pip cares about your time: it batches questions, and it won’t start anything costly without asking first.`;

const MEMORY = `- Lives in Portland; works from home on Tuesdays and Thursdays.
- Kitchen renovation budget is around $20k; prefers warm wood and matte finishes.
- Trip to Japan in April with Sam. Likes small ryokan over big hotels.
- Runs three times a week, training for a 10K in March.`;

export function seedWorld(botName = 'Pip', face = { shape: 'mug', color: '#f97316', material: 'fluffy' }) {
  const world = seedWorldPip(face);
  return botName === 'Pip' ? world : JSON.parse(JSON.stringify(world).replaceAll('Pip', botName));
}

function seedWorldPip(face) {
  const name = 'Pip';
  return {
    step: 'return',
    view: 'space', // space | new | bot | pair | home | files (directions interpret what they need)
    engine: 'ready', // starting | ready | failed
    engineReason: '',
    connection: 'online', // online | lost | reconnecting
    bot: { name, shape: face.shape, color: face.color, material: face.material ?? 'flat', setUp: true },
    botStatus: 'idle', // idle | thinking | tools | replying | waiting
    reaction: null, reactionKey: 0,
    providers: [
      { id: 'claude', name: 'Claude', state: 'needsSignIn', command: 'claude auth login', status: 'Installed. Just needs you to sign in.' },
      { id: 'codex', name: 'Codex', state: 'notInstalled', command: 'codex login', status: 'Not on this Mac yet.' },
    ],
    providerReady: true,
    checkingProviders: false,
    spaces: [
      { id: 'main', title: name, main: true, unread: true, needsYou: false, status: 'idle', preview: 'Morning! Your week is planned — three things need a decision.', updated: '8:02 AM' },
      { id: 'kitchen', title: 'Kitchen renovation', pinned: true, needsYou: true, unread: true, status: 'waiting', preview: 'Can I run the quote comparison?', updated: '9:10 AM' },
      { id: 'japan', title: 'Japan trip', unread: true, status: 'idle', preview: 'Found three ryokan under ¥30k a night.', updated: 'Yesterday' },
      { id: 'running', title: 'Running plan', status: 'working', preview: 'Rebuilding next week around your race…', updated: 'Now' },
      { id: 'taxes', title: 'Taxes 2026', pinned: true, status: 'idle', preview: 'Filed your W-2 under income.', updated: 'Nov 18' },
      { id: 'books', title: 'Book club', status: 'idle', preview: 'Next pick: “The Overstory”.', updated: 'Nov 12' },
      { id: 'moving', title: 'Moving boxes', archived: true, status: 'idle', preview: 'All 42 boxes labeled.', updated: 'Oct 2' },
    ],
    selected: 'kitchen',
    conversations: {
      main: [
        { id: 'm1', role: 'user', text: 'Can you plan my week? Busy Tuesday, gym three times.', at: 'Sun 7:40 PM' },
        { id: 'm2', role: 'bot', text: 'Done. Gym is Monday, Wednesday and Saturday mornings so Tuesday stays clear. I moved the dentist to Thursday at 4.\n\nThree things need a decision:\n- **Kitchen**: pick a contractor by Friday\n- **Japan**: book the Kyoto ryokan before prices rise\n- **Taxes**: nothing until January', at: '8:02 AM' },
      ],
      kitchen: [
        { id: 'k1', role: 'user', text: 'Here are the countertop samples. Compare the three contractor quotes too?', files: ['samples'], at: 'Yesterday 6:15 PM' },
        { id: 'k2', role: 'bot', text: 'Got them. I’ll put the quotes side by side with the sample prices.', at: '9:09 AM' },
        { id: 'k3', role: 'tool', text: 'Read 3 quotes from Kitchen folder', at: '9:09 AM' },
        { id: 'k4', role: 'request', at: '9:10 AM', request: { kind: 'approval', title: 'Run a script to compare the quotes?', detail: 'Pip wants to run a command in its workspace.', command: 'python3 compare_quotes.py quotes/*.pdf', options: ['Allow once', 'Always allow in this Space', 'Don’t allow'], answered: null } },
        { id: 'k5', role: 'request', at: '9:10 AM', request: { kind: 'question', title: 'Which budget should I plan around?', options: ['Under $18k', '$18–22k', 'Whatever looks best'], answered: null } },
      ],
      japan: [
        { id: 'j1', role: 'user', text: 'Find small ryokan in Kyoto for April 8–11.', at: 'Tue' },
        { id: 'j2', role: 'bot', text: 'Found three ryokan under ¥30k a night, all walkable to Gion. My pick is **Yoshida-sanso** for the garden bath.', files: ['itinerary'], at: 'Yesterday' },
      ],
      running: [
        { id: 'r1', role: 'user', text: 'My race moved to March 22. Adjust the plan?', at: '7:55 AM' },
        { id: 'r2', role: 'tool', text: 'Reading your last 6 weeks of runs', at: 'Now' },
      ],
      taxes: [
        { id: 't1', role: 'user', text: 'Here’s my W-2.', files: ['w2'], at: 'Nov 18' },
        { id: 't2', role: 'bot', text: 'Filed your W-2 under income. Nothing else to do until January.', at: 'Nov 18' },
      ],
      books: [{ id: 'b1', role: 'bot', text: 'Next pick: “The Overstory”. Meeting is the 14th.', at: 'Nov 12' }],
      moving: [{ id: 'mv1', role: 'bot', text: 'All 42 boxes labeled.', at: 'Oct 2' }],
    },
    drafts: {},
    newSpace: { name: '', text: '' },
    preview: null,
    uncertain: null, // { spaceId, messageId }
    connectionNotice: null, // set when a blocked action was attempted while offline
    brain: {
      personality: SOUL,
      memory: MEMORY,
      saveState: 'idle', // idle | saving | saved | failed
      skills: [
        { id: 'trip', name: 'Trip planning', detail: 'Builds day-by-day itineraries with travel times.' },
        { id: 'receipts', name: 'Receipt filing', detail: 'Sorts receipts into the right tax folder.' },
        { id: 'compare', name: 'Quote comparison', detail: 'Lines up quotes and flags what’s missing.' },
      ],
      routines: [
        { id: 'brief', name: 'Morning brief', schedule: 'Weekdays at 8:00 AM', space: name, enabled: true },
        { id: 'week', name: 'Plan my week', schedule: 'Sundays at 7:00 PM', space: name, enabled: true },
        { id: 'run', name: 'Long-run reminder', schedule: 'Saturdays at 6:30 AM', space: 'Running plan', enabled: false },
      ],
      defaultModel: 'Automatic',
    },
    pairing: {
      paired: [{ name: 'iPhone', since: 'Paired Nov 2' }],
      routes: [
        { name: 'Home network', origin: 'http://192.168.1.24:3774', ok: true },
        { name: 'Tailscale', origin: 'http://100.101.4.7:3774', ok: true },
        { name: 'HTTPS tunnel', origin: null, ok: false, why: 'No tunnel saved.' },
      ],
      expiresAt: Date.now() + 5 * 60 * 1000,
      notifications: 'off', // off | ready
    },
  };
}

/** Each step's starting state. Directions may read `state.step` to pick their own layout. */
export function scene(step, prior) {
  const name = prior?.bot?.setUp ? prior.bot.name : 'Pip';
  const face = prior?.bot?.setUp ? { shape: prior.bot.shape, color: prior.bot.color, material: prior.bot.material } : { shape: 'mug', color: '#f97316', material: 'fluffy' };
  const s = seedWorld(name, face);
  s.step = step;
  const fresh = (st) => {
    st.bot = { name: 'Botto', shape: 'mug', color: '#f97316', material: 'fluffy', setUp: false };
    st.spaces = [];
    st.conversations = {};
    st.selected = null;
    st.pairing.paired = [];
  };
  switch (step) {
    case 'launch': fresh(s); s.engine = 'starting'; s.view = 'setup'; break;
    case 'setup': fresh(s); s.view = 'setup'; break;
    case 'provider':
      s.providerReady = false;
      s.spaces = [{ id: 'main', title: name, main: true, status: 'idle', preview: '', updated: 'Now' }];
      s.conversations = { main: [] }; s.selected = 'main'; s.view = 'space'; s.pairing.paired = [];
      break;
    case 'first':
      s.spaces = [{ id: 'main', title: name, main: true, status: 'idle', preview: 'Hi! I’m Pip.', updated: 'Now' }];
      s.conversations = { main: [
        { id: 'f1', role: 'user', text: 'Hi Pip! What can you help me with?', at: 'Now' },
        { id: 'f2', role: 'bot', text: `Hi! I’m ${name}. I can plan, research, write, keep track of things, and make files for you.\n\nThis is our **Main Space** — where we catch up and where I keep the big picture. When something deserves its own place, like a trip or a project, start a new Space and I’ll remember it there.`, at: 'Now' },
      ] };
      s.selected = 'main'; s.view = 'space'; s.reaction = 'happy'; s.reactionKey = 1; s.pairing.paired = [];
      break;
    case 'return': s.view = 'space'; s.selected = 'kitchen'; s.returning = true; break;
    case 'new': s.view = 'new'; s.selected = null; break;
    case 'approval': s.view = 'space'; s.selected = 'kitchen'; s.botStatus = 'waiting'; break;
    case 'files':
    case 'preview': {
      s.view = 'space'; s.selected = 'kitchen';
      const k = s.conversations.kitchen;
      k[3].request.answered = 'Allow once';
      k[4].request.answered = '$18–22k';
      k.push({ id: 'k6', role: 'tool', text: 'Ran compare_quotes.py', at: '9:11 AM' });
      k.push({ id: 'k7', role: 'bot', text: 'Here’s the comparison. **Hollis & Daughter** fits $18–22k and includes quartz. I also sketched the island layout, a budget range and a mood board.', files: ['quote', 'layout', 'budget', 'mood'], at: '9:12 AM' });
      Object.assign(s.spaces.find((x) => x.id === 'kitchen'), { needsYou: false, unread: false, status: 'idle', preview: 'Here’s the comparison.' });
      if (step === 'preview') s.preview = 'quote';
      break;
    }
    case 'bot': s.view = 'bot'; break;
    case 'pair': s.view = 'pair'; s.pairing.paired = []; break;
    case 'err-engine': s.engine = 'failed'; s.engineReason = 'Another app is using port 3774.'; s.selected = 'main'; break;
    case 'err-conn': s.connection = 'lost'; s.selected = 'main'; s.drafts.main = 'Also move the dentist to Friday?'; break;
    case 'err-send': {
      s.selected = 'main';
      s.conversations.main.push({ id: 'u1', role: 'user', text: 'Book the Kyoto ryokan for April 8–11, please.', at: '9:20 AM', status: 'uncertain' });
      s.uncertain = { spaceId: 'main', messageId: 'u1' };
      break;
    }
  }
  return s;
}

// ---------------------------------------------------------------------------
// Store: one state object, plain actions, re-render on change.

let state = scene(params.get('step') || 'launch');
setDefaultMaterial(state.bot.material);
const listeners = new Set();
let timers = [];
const later = (ms, fn) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
function set(patch) {
  state = typeof patch === 'function' ? patch(structuredClone(state)) : { ...state, ...patch };
  setDefaultMaterial(state.bot.material);
  listeners.forEach((l) => l(state));
}
const notifyStep = () => { try { parent.postMessage({ type: 'botto-proto-step', step: state.step }, '*'); } catch {} };

export function useStore() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => listeners.delete(l); }, []);
  return [state, act];
}
export const getState = () => state;

const space = (s, id) => s.spaces.find((x) => x.id === id);
let seq = 100;
const nid = () => `x${++seq}`;
const titleFrom = (text) => text.replace(/[^\p{L}\p{N}\s']/gu, '').split(/\s+/).filter((w) => w.length > 2).slice(0, 3)
  .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ') || 'New space';

function reply(spaceId, text, files = []) {
  // Work phases: thinking → tools → replying, then a completion reaction.
  set((s) => { s.botStatus = 'thinking'; space(s, spaceId).status = 'working'; return s; });
  later(900, () => set((s) => { s.botStatus = 'tools'; s.conversations[spaceId].push({ id: nid(), role: 'tool', text: 'Looked through your notes', at: 'Now' }); return s; }));
  later(1900, () => set((s) => { s.botStatus = 'replying'; s.conversations[spaceId].push({ id: 'live', role: 'bot', text: '', at: 'Now', streaming: true }); return s; }));
  const words = text.split(' ');
  words.forEach((_, i) => later(1950 + i * 28, () => set((s) => { const m = s.conversations[spaceId].find((x) => x.id === 'live'); if (m) m.text = words.slice(0, i + 1).join(' '); return s; })));
  later(2000 + words.length * 28, () => set((s) => {
    const m = s.conversations[spaceId].find((x) => x.id === 'live');
    if (m) { m.id = nid(); m.streaming = false; m.files = files; }
    s.botStatus = 'idle'; s.reaction = 'happy'; s.reactionKey++;
    const sp = space(s, spaceId); sp.status = 'idle'; sp.preview = text.split('\n')[0].slice(0, 80); sp.updated = 'Now';
    if (sp.untitled) { sp.title = sp.seedTitle; sp.untitled = false; }
    return s;
  }));
}

export const act = {
  /** Jump to a step's seeded state (the prototype switcher uses this). */
  go(step) { timers.forEach(clearTimeout); timers = []; state = scene(step, state); setDefaultMaterial(state.bot.material); listeners.forEach((l) => l(state)); notifyStep(); },
  setStep(step) { set({ step }); notifyStep(); },
  show(view) { set({ view }); },
  startEngine() {
    set({ engine: 'starting', engineReason: '' });
    later(1800, () => set((s) => { s.engine = 'ready'; if (!s.bot.setUp) { s.step = 'setup'; s.view = 'setup'; } return s; }));
    later(1810, notifyStep);
  },
  retryEngine() { set({ engine: 'starting', engineReason: '' }); later(1600, () => set({ engine: 'ready' })); },
  setUpBot(name, shape, color, material = state.bot.material) {
    const n = name.trim() || 'Botto';
    set((s) => {
      s.bot = { name: n, shape, color, material, setUp: true };
      s.spaces = [{ id: 'main', title: n, main: true, status: 'idle', preview: '', updated: 'Now' }];
      s.conversations = { main: [] }; s.selected = 'main'; s.view = 'space';
      s.brain.routines.forEach((r) => { if (r.space === 'Pip') r.space = n; });
      s.providerReady = false; s.step = 'provider'; s.reaction = 'happy'; s.reactionKey++;
      return s;
    });
    notifyStep();
  },
  checkProviders() {
    set({ checkingProviders: true });
    later(1200, () => { set((s) => { s.checkingProviders = false; s.providerReady = true; s.providers[0].state = 'ready'; s.providers[0].status = 'Ready'; s.step = 'first'; s.reaction = 'happy'; s.reactionKey++; return s; }); notifyStep(); });
  },
  setDraft(spaceId, text) { set((s) => { s.drafts[spaceId] = text; return s; }); },
  open(spaceId) { set((s) => { s.selected = spaceId; s.view = 'space'; s.preview = null; const sp = space(s, spaceId); if (sp) sp.unread = false; return s; }); },
  newSpacePage() { set((s) => { s.view = 'new'; s.selected = null; s.newSpace = { name: '', text: '' }; return s; }); },
  setNewSpace(patch) { set((s) => { Object.assign(s.newSpace, patch); return s; }); },
  /** Creates a Space from a first message (and an optional name), then replies in it. */
  startSpace(text, name = '') {
    const id = nid();
    const t = text.trim(), n = name.trim();
    if (state.connection !== 'online') { set({ connectionNotice: 'new' }); return null; }
    set((s) => {
      s.spaces.splice(1, 0, { id, title: n || 'New space', untitled: !n, seedTitle: n || titleFrom(t), status: 'working', preview: t, updated: 'Now' });
      s.conversations[id] = t ? [{ id: nid(), role: 'user', text: t, at: 'Now' }] : [];
      s.selected = id; s.view = 'space'; s.newSpace = { name: '', text: '' };
      return s;
    });
    if (t) reply(id, `On it. I’ll keep everything about this here, so you can come back any time and pick up where we left off.`);
    else set((s) => { space(s, id).status = 'idle'; return s; });
    return id;
  },
  send(spaceId, text, files = []) {
    const t = text.trim();
    if (!t && !files.length) return;
    if (state.connection !== 'online') { set({ connectionNotice: spaceId }); return; }
    set((s) => { s.conversations[spaceId] = s.conversations[spaceId] || []; s.conversations[spaceId].push({ id: nid(), role: 'user', text: t, files, at: 'Now' }); s.drafts[spaceId] = ''; return s; });
    const first = (state.conversations[spaceId] || []).filter((m) => m.role === 'user').length === 1 && spaceId === 'main';
    reply(spaceId, first
      ? `Hi! I’m ${state.bot.name}. I can plan, research, write, keep track of things, and make files for you.\n\nThis is our **Main Space** — where we catch up and where I keep the big picture. When something deserves its own place, start a new Space and I’ll remember it there.`
      : 'Got it. I’ll take care of that and let you know here when it’s done.');
  },
  stop(spaceId) { timers.forEach(clearTimeout); timers = []; set((s) => { s.botStatus = 'idle'; const m = s.conversations[spaceId]?.find((x) => x.id === 'live'); if (m) { m.id = nid(); m.streaming = false; m.text += ' — stopped.'; } space(s, spaceId).status = 'idle'; return s; }); },
  answer(spaceId, messageId, choice) {
    if (state.connection !== 'online') { set({ connectionNotice: spaceId }); return; }
    set((s) => {
      const m = s.conversations[spaceId].find((x) => x.id === messageId);
      m.request.answered = choice;
      const open = s.conversations[spaceId].some((x) => x.role === 'request' && !x.request.answered);
      const sp = space(s, spaceId);
      sp.needsYou = open; if (!open) { sp.status = 'idle'; s.botStatus = 'idle'; }
      return s;
    });
    const open = state.conversations[spaceId].some((x) => x.role === 'request' && !x.request.answered);
    if (!open && spaceId === 'kitchen') {
      later(300, () => set((s) => { s.conversations.kitchen.push({ id: nid(), role: 'tool', text: 'Ran compare_quotes.py', at: 'Now' }); return s; }));
      reply('kitchen', 'Here’s the comparison. **Hollis & Daughter** fits your budget and includes quartz. I also sketched the island layout, a budget range and a mood board.', ['quote', 'layout', 'budget', 'mood']);
      later(3400, () => { set({ step: 'files' }); notifyStep(); });
    }
  },
  preview(fileId) { set({ preview: fileId }); },
  closePreview() { set({ preview: null }); },
  rename(spaceId, title) { set((s) => { const sp = space(s, spaceId); sp.title = title.trim() || sp.title; sp.untitled = false; return s; }); },
  pin(spaceId) { set((s) => { const sp = space(s, spaceId); sp.pinned = !sp.pinned; return s; }); },
  archive(spaceId) { set((s) => { const sp = space(s, spaceId); if (sp.main) return s; sp.archived = !sp.archived; if (s.selected === spaceId && sp.archived) s.selected = 'main'; return s; }); },
  markRead(spaceId) { set((s) => { space(s, spaceId).unread = false; return s; }); },
  editBrain(field, text) {
    set((s) => { s.brain[field] = text; s.brain.saveState = 'saving'; return s; });
    clearTimeout(act._save); act._save = later(700, () => set((s) => { s.brain.saveState = 'saved'; return s; }));
  },
  rename_bot(name) { set((s) => { s.bot.name = name; return s; }); },
  setLook(shape, color, material = state.bot.material) { set((s) => { s.bot.shape = shape; s.bot.color = color; s.bot.material = material; s.reaction = 'happy'; s.reactionKey++; return s; }); },
  toggleRoutine(id) { set((s) => { const r = s.brain.routines.find((x) => x.id === id); r.enabled = !r.enabled; return s; }); },
  setDefaultModel(m) { set((s) => { s.brain.defaultModel = m; return s; }); },
  freshLink() { set((s) => { s.pairing.expiresAt = Date.now() + 5 * 60 * 1000; return s; }); },
  phonePaired() { set((s) => { s.pairing.paired = [{ name: 'iPhone', since: 'Paired just now' }]; s.reaction = 'happy'; s.reactionKey++; return s; }); },
  reconnect() { set({ connection: 'reconnecting' }); later(1500, () => set({ connection: 'online', connectionNotice: null })); },
  loseConnection() { set({ connection: 'lost' }); },
  /** ADR 0005: never replay. "It arrived" keeps the message; "Send again" is a deliberate new send. */
  resolveUncertain(choice) {
    const u = state.uncertain; if (!u) return;
    if (choice === 'arrived') set((s) => { s.conversations[u.spaceId].find((m) => m.id === u.messageId).status = 'sent'; s.uncertain = null; return s; });
    if (choice === 'check') {
      set((s) => { s.checkingUncertain = true; return s; });
      later(1100, () => set((s) => { s.checkingUncertain = false; s.conversations[u.spaceId].find((m) => m.id === u.messageId).status = 'sent'; s.uncertain = null; s.uncertainResult = 'arrived'; return s; }));
      later(1150, () => reply(u.spaceId, 'Booked! Yoshida-sanso, April 8–11, garden-view room. The confirmation is in the Japan trip Space.'));
    }
    if (choice === 'again') {
      const m = state.conversations[u.spaceId].find((x) => x.id === u.messageId);
      set((s) => { s.conversations[u.spaceId] = s.conversations[u.spaceId].filter((x) => x.id !== u.messageId); s.uncertain = null; s.drafts[u.spaceId] = m.text; return s; });
    }
  },
  dismissNotice() { set({ connectionNotice: null }); },
};

// ---------------------------------------------------------------------------
// Derived views

/** ADR 0014 shelf: main, pinned, others by activity, archived last. */
export function shelf(s) {
  const live = s.spaces.filter((x) => !x.archived);
  return {
    main: live.find((x) => x.main),
    pinned: live.filter((x) => x.pinned && !x.main),
    others: live.filter((x) => !x.pinned && !x.main),
    archived: s.spaces.filter((x) => x.archived),
    needsYou: live.filter((x) => x.needsYou),
    away: live.filter((x) => x.needsYou || x.unread),
  };
}
export const selectedSpace = (s) => s.spaces.find((x) => x.id === s.selected);
export const allFiles = (s) => {
  const ids = new Set();
  Object.values(s.conversations).flat().forEach((m) => (m.files || []).forEach((f) => ids.add(f)));
  return [...ids].map((id) => FILES[id]).filter(Boolean);
};
export const activityOf = (s) => {
  if (s.engine === 'failed') return 'error';
  if (s.engine === 'starting') return 'thinking';
  if (s.connection !== 'online') return 'offline';
  if (!s.providerReady && s.bot.setUp) return 'sleeping';
  if (s.botStatus !== 'idle') return s.botStatus;
  return shelf(s).needsYou.length ? 'waiting' : 'idle';
};
export const STATUS_WORDS = { idle: 'Ready', thinking: 'Thinking…', tools: 'Using tools…', replying: 'Replying…', working: 'Working…', waiting: 'Needs you', sleeping: 'Needs a brain', offline: 'Offline', error: 'Couldn’t start' };

// ---------------------------------------------------------------------------
// Small renderers shared by every direction

function inline(text) {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
/** A tiny Markdown subset: headings, paragraphs, bullets, tables, bold and code. Seeded text only. */
export function Markdown({ text, className = 'md' }) {
  const lines = text.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*$/.test(l)) { i++; continue; }
    if (l.startsWith('# ')) { out.push(`<h1>${inline(l.slice(2))}</h1>`); i++; continue; }
    if (l.startsWith('## ')) { out.push(`<h2>${inline(l.slice(3))}</h2>`); i++; continue; }
    if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) { rows.push(lines[i]); i++; }
      const cells = (r) => r.split('|').slice(1, -1).map((c) => c.trim());
      const [head, , ...body] = rows;
      out.push(`<table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^- /.test(l)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) { items.push(`<li>${inline(lines[i].slice(2))}</li>`); i++; }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|- |\|)/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return html`<div class=${className} dangerouslySetInnerHTML=${{ __html: out.join('') }}></div>`;
}

/** File body for a preview pane. HTML runs in a sandboxed frame with no scripts and no network (ADR 0004). */
export function FileBody({ file }) {
  switch (file.kind) {
    case 'markdown': return html`<${Markdown} text=${file.body} className="md md-doc" />`;
    case 'image': return html`<img class="pv-img" src=${file.src} alt=${file.name} />`;
    case 'text': {
      const rows = file.body.split('\n').map((r) => r.split(','));
      return html`<table class="pv-csv"><thead><tr>${rows[0].map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>${rows.slice(1).map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table>`;
    }
    case 'html': return html`<iframe class="pv-html" title=${file.name} sandbox="" referrerpolicy="no-referrer" srcdoc=${file.body}></iframe>`;
    case 'pdf': return html`<div class="pv-pdf">${file.pages.map((p, i) => html`<div class="pv-page"><div class="pv-page-n">Page ${i + 1}</div><h3>${p}</h3><div class="pv-lines">${[1, 2, 3, 4, 5, 6].map(() => html`<i></i>`)}</div></div>`)}</div>`;
    default: return html`<p>No preview for this kind of file.</p>`;
  }
}
export const FILE_BODY_CSS = `
.pv-img{display:block;max-width:100%;max-height:100%;margin:auto;border-radius:6px}
.pv-csv{border-collapse:collapse;font-variant-numeric:tabular-nums;margin:8px auto}
.pv-csv th,.pv-csv td{padding:6px 14px;border-bottom:1px solid var(--line,#ddd);text-align:left}
.pv-html{width:100%;height:100%;min-height:360px;border:0;border-radius:6px;background:#fff}
.pv-pdf{display:grid;gap:16px;justify-items:center}
.pv-page{width:min(440px,100%);aspect-ratio:8.5/11;background:#fff;color:#222;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,.2);padding:28px;box-sizing:border-box}
.pv-page h3{font:600 18px/1.3 Georgia,serif;margin:10px 0 18px}.pv-page-n{font:11px system-ui;color:#999}
.pv-lines{display:grid;gap:9px}.pv-lines i{display:block;height:7px;background:#eee;border-radius:3px}.pv-lines i:nth-child(3n){width:70%}
.md table{border-collapse:collapse;margin:10px 0;font-size:.92em}.md th,.md td{border-bottom:1px solid var(--line,#ddd);padding:6px 10px;text-align:left}
.md code{font:0.9em ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--code-bg,rgba(127,127,127,.12));padding:1px 5px;border-radius:5px}
`;

/** A drawn stand-in for a pairing QR code (not scannable; the prototype has no engine). */
export function FakeQR({ size = 180, seed = 7 }) {
  const n = 29, cells = [];
  let x = seed * 9301 + 49297;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const finder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!finder(r, c) && rnd() > 0.52) cells.push(html`<rect x=${c} y=${r} width="1" height="1" />`);
  const eye = (r, c) => html`<g transform=${`translate(${c} ${r})`}><rect width="7" height="7" /><rect x="1" y="1" width="5" height="5" fill="#fff" /><rect x="2" y="2" width="3" height="3" /></g>`;
  return html`<svg class="qr" width=${size} height=${size} viewBox=${`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="Pairing code (prototype stand-in)"><rect x="-2" y="-2" width=${n + 4} height=${n + 4} fill="#fff" /><g fill="#111">${cells}${eye(0, 0)}${eye(0, n - 7)}${eye(n - 7, 0)}</g></svg>`;
}

/** mm:ss until the pairing link expires. */
export function useCountdown(until) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round((until - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/** Mount a direction. `App` reads the store with useStore(). */
export function mount(App, css) {
  applyTheme();
  const style = document.createElement('style');
  style.textContent = FACE_CSS + FILE_BODY_CSS + css;
  document.head.append(style);
  render(html`<${App} />`, document.getElementById('app'));
  notifyStep();
  window.addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-go') act.go(e.data.step); });
}
