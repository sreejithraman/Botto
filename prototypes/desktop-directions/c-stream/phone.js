// PROTOTYPE ONLY. Direction C — Stream on iPhone. Same language as the Mac page: one conversation,
// a chip strip of Spaces, the bot's live face beside the composer, and a search sheet in place of ⌘K.
import {
  html, useStore, useState, useEffect, useRef, useLayoutEffect,
  act, shelf, selectedSpace, allFiles, activityOf, STATUS_WORDS, FILES,
  Face, FaceShapes, FaceColors, FaceMaterials, FileBody,
} from '../shared/core.js';
import { Icon } from './icons.js';
import { useAccent, Message, Dock, Composer, Mini, Prelude, chipOrder, spaceFiles, KIND } from './app.js';

const STEP_FOR = { setup: 'setup', space: 'approval', switch: 'return' };
const readScreen = () => {
  const p = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  const id = p.get('screen');
  return STEP_FOR[id] ? id : 'space';
};

export function PhoneApp() {
  const [s] = useStore();
  const [screen, setScreen] = useState(readScreen);
  const [pick, setPick] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => { act.go(STEP_FOR[screen]); setPick(null); }, [screen]);
  useEffect(() => { const h = () => setScreen(readScreen()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2000); return () => clearTimeout(t); }, [toast]);
  useAccent(!s.bot.setUp && pick ? pick.color : s.bot.color);
  const say = (msg) => setToast({ msg, k: Date.now() });

  return html`<div class="ph">
    <${StatusBar} />
    ${!s.bot.setUp
      ? html`<${PhoneSetup} s=${s} pick=${pick} setPick=${setPick} />`
      : html`<${PhoneSpace} s=${s} startSheet=${screen === 'switch'} key=${screen} say=${say} />`}
    ${s.preview && FILES[s.preview] && html`<${PhonePreview} s=${s} f=${FILES[s.preview]} say=${say} />`}
    <div class="ph-home" aria-hidden="true"><i></i></div>
    ${toast && html`<div class="toast ph-toast" role="status" key=${toast.k}>${toast.msg}</div>`}
  </div>`;
}

function StatusBar() {
  return html`<div class="ph-status" aria-hidden="true">
    <b>9:41</b>
    <span class="ph-island"></span>
    <span class="ph-sys">
      <svg width="18" height="11" viewBox="0 0 18 11"><rect x="0" y="7" width="3" height="4" rx="1"/><rect x="5" y="5" width="3" height="6" rx="1"/><rect x="10" y="2.5" width="3" height="8.5" rx="1"/><rect x="15" y="0" width="3" height="11" rx="1"/></svg>
      <svg width="16" height="11" viewBox="0 0 16 11"><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.2-1.3A10.3 10.3 0 0 0 8 .4 10.3 10.3 0 0 0 .8 3.3L2 4.6a8.5 8.5 0 0 1 6-2.4Zm0 3.4c1.4 0 2.6.5 3.6 1.4l1.2-1.3A7 7 0 0 0 8 3.8a7 7 0 0 0-4.8 1.9L4.4 7c1-.9 2.2-1.4 3.6-1.4Zm0 3.3c-.6 0-1.1.2-1.5.6L8 11l1.5-1.5c-.4-.4-.9-.6-1.5-.6Z"/></svg>
      <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.2"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" opacity=".45"/></svg>
    </span>
  </div>`;
}

// ---------------------------------------------------------------------------
// First run, in the conversation (same flow as the Mac).

function PhoneSetup({ s, pick, setPick }) {
  const p = pick || { name: '', shape: s.bot.shape, color: s.bot.color, material: s.bot.material || 'fluffy' };
  const [rk, setRk] = useState(0);
  const update = (patch) => { setPick({ ...p, ...patch }); if (!('name' in patch)) setRk((k) => k + 1); };
  const name = p.name.trim();
  const done = () => act.setUpBot(p.name, p.shape, p.color, p.material);
  return html`<main class="ph-main">
    <div class="ph-stream setup"><div class="ph-col">
      <p class="say ph-say">Hi! I’m new here. What would you like to call me?</p>
      <div class="attach ph-attach" aria-label="Pick my look">
        <${FaceShapes} value=${p.shape} color=${p.color} size=${40} className="pick-shapes" onPick=${(shape) => update({ shape })} />
        <${FaceColors} value=${p.color} className="pick-colors" onPick=${(color) => update({ color })} />
        <${FaceMaterials} value=${p.material} className="pick-mats" onPick=${(material) => update({ material })} />
      </div>
      <p class="small-note">Give it a name and a face. You can change both whenever you like.</p>
    </div></div>
    <div class="ph-bottom">
      <div class="ph-status-line">${name ? html`<span class="w busy">“${name}”. I like it.</span>` : html`<span class="w">Listening…</span><span class="hint2">Its main space gets this name too.</span>`}</div>
      <div class="ph-compose-row">
        <span class="ph-presence"><${Face} shape=${p.shape} color=${p.color} material=${p.material} size=${52} reaction=${rk ? 'happy' : null} reactionKey=${rk} label=${name ? `${name}’s face` : 'Your bot’s face'} /></span>
        <form class="composer" onSubmit=${(e) => { e.preventDefault(); done(); }}>
          <input class="field ph-field" value=${p.name} maxlength="24" placeholder="Name your bot" aria-label="Name your bot" enterkeyhint="done"
            onInput=${(e) => update({ name: e.target.value })} />
          <div class="c-row"><span class="grow"></span><button class="send go" type="submit">Say hello to ${name || 'Botto'} <${Icon} name="arrowR" /></button></div>
        </form>
      </div>
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------
// A Space: chip strip, header, the stream, the dock, presence + composer, and the search sheet.

function PhoneSpace({ s, startSheet, say }) {
  const sp = selectedSpace(s);
  const [sheet, setSheet] = useState(startSheet);
  const [visible, setVisible] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [bigTitle, setBigTitle] = useState(false);
  const composerRef = useRef();
  const ui = {
    blocked, toast: say, setVisibleReqs: setVisible, setBigTitle,
    attemptOffline: (w) => { setBlocked(w); if (s.connection === 'lost') act.reconnect(); },
    openSpace: (id) => { act.open(id); setSheet(false); },
  };
  const msgs = sp ? (s.conversations[sp.id] || []) : [];
  const open = msgs.filter((m) => m.role === 'request' && !m.request.answered);
  const docked = visible ? open.find((m) => !visible.has(m.id)) : null;
  const n = s.bot.name;
  const activity = activityOf(s);
  const busy = sp && ['thinking', 'tools', 'replying'].includes(s.botStatus) && sp.status === 'working';
  const cue = !sp ? null : sp.needsYou ? 'Needs you' : busy ? STATUS_WORDS[s.botStatus] : sp.status === 'working' ? 'Working…' : null;
  const draft = sp ? (s.drafts[sp.id] || '') : s.newSpace.text;
  const submit = () => {
    const t = draft.trim(); if (!t) return;
    if (!sp) { act.startSpace(t, s.newSpace.name); return; }
    act.send(sp.id, t);
  };

  return html`<main class="ph-main">
    <${Chips} s=${s} sp=${sp} ui=${ui} />
    <button class=${'ph-head' + (bigTitle && sp ? ' big' : '')} onClick=${() => setSheet(true)} aria-label=${`${sp ? sp.title : 'New space'}${cue ? ', ' + cue : ''}. Switch spaces`}>
      <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${30} activity=${sp?.needsYou ? 'waiting' : busy ? s.botStatus : 'idle'} still />
      <span class="t"><b>${sp ? sp.title : 'New space'}</b>${cue ? html`<small class="cue">${cue}</small>` : html`<small>${sp?.main ? 'Main Space' : sp?.pinned ? 'Pinned' : 'Just start typing'}</small>`}</span>
      <${Icon} name="chev" size=${16} />
    </button>
    <${PhoneStream} s=${s} sp=${sp} msgs=${msgs} ui=${ui} openIds=${open.map((m) => m.id).join(',')} onPull=${() => setSheet(true)} />
    <div class="ph-bottom">
      ${docked && html`<${Dock} s=${s} sp=${sp} m=${docked} n=${open.length} i=${open.indexOf(docked)} ui=${ui} />`}
      <div class="ph-status-line" role="status">
        ${s.connection !== 'online' ? html`<span class="w warn">Offline — your draft is kept.</span>`
          : busy ? html`<span class="w busy">${STATUS_WORDS[s.botStatus]}</span>`
          : sp?.needsYou ? html`<span class="w busy"><${Icon} name="qbubble" size=${13} w=${2} /> Waiting on your answer</span>`
          : html`<span class="hint2">Pull down or tap the title to switch spaces</span>`}
      </div>
      <div class="ph-compose-row">
        <button class="ph-presence" onClick=${() => say(`${n}’s page opens here`)} aria-label=${`Open ${n}’s page`}>
          <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${52} activity=${activity} reaction=${s.reaction} reactionKey=${s.reactionKey} />
        </button>
        <${Composer} inputRef=${composerRef} value=${draft} onInput=${(t) => (sp ? act.setDraft(sp.id, t) : act.setNewSpace({ text: t }))} onSubmit=${submit}
          placeholder=${`Message ${n}`} disabled=${!s.providerReady} busy=${busy} onStop=${() => act.stop(sp.id)}
          model=${s.brain.defaultModel} onModel=${() => {}} att=${[]} onAttach=${() => say('Photos, Files or Camera')} />
      </div>
    </div>
    ${sheet && html`<${SearchSheet} s=${s} sp=${sp} close=${() => setSheet(false)} ui=${ui} say=${say} />`}
  </main>`;
}

function Chips({ s, sp, ui }) {
  const chips = chipOrder(s);
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('[aria-current="page"]'); const box = ref.current;
    if (el && box && el.offsetLeft + el.offsetWidth > box.clientWidth - 30) box.scrollLeft = el.offsetLeft - 16;
  }, [s.selected]);
  return html`<nav class="ph-chips" aria-label="Spaces" ref=${ref}>
    ${chips.map((c) => {
      const need = c.needsYou, working = c.status === 'working';
      return html`<button key=${c.id} class=${['chip', c.main && 'main', need && 'need'].filter(Boolean).join(' ')} aria-current=${sp?.id === c.id ? 'page' : null} onClick=${() => ui.openSpace(c.id)}>
        ${c.main && html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${20} still />`}
        <span>${c.title}</span>
        ${need ? html`<span class="q" aria-label="needs you">?</span>` : working ? html`<span class="work" aria-label="working"><i></i><i></i><i></i></span>` : c.unread && html`<span class="dot" aria-label="unread"></span>`}
      </button>`;
    })}
    ${!sp && html`<span class="chip newchip" aria-current="page"><input value=${s.newSpace.name} placeholder="New space" aria-label="Name this space (optional)" size=${Math.max(9, s.newSpace.name.length + 1)} onInput=${(e) => act.setNewSpace({ name: e.target.value })} /></span>`}
    <button class="chip ph-plus" aria-label="New space" onClick=${() => act.newSpacePage()}><${Icon} name="plus" /></button>
  </nav>`;
}

function PhoneStream({ s, sp, msgs, ui, openIds, onPull }) {
  const ref = useRef();
  const last = msgs[msgs.length - 1];
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.scrollTop = el.scrollHeight;
    // On the approval step, start at the top of the conversation: the open cards sit below the fold,
    // so the dock carries the first one and the shared file page stays in view.
    if (s.step === 'approval') el.scrollTop = 0;
  }, [sp?.id, msgs.length, last?.text?.length, s.step]);
  useEffect(() => {
    const root = ref.current; ui.setVisibleReqs(null);
    if (!root || !openIds) return;
    const seen = new Map();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => seen.set(e.target.dataset.req, e.isIntersecting && e.intersectionRatio > 0.02));
      ui.setVisibleReqs(new Set([...seen].filter(([, v]) => v).map(([k]) => k)));
    }, { root, threshold: [0, 0.02, 0.5, 1] });
    root.querySelectorAll('[data-req]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sp?.id, openIds]);
  const headRef = useRef();
  useEffect(() => {
    const root = ref.current, h = headRef.current?.querySelector('h1');
    if (!root || !h) { ui.setBigTitle(false); return; }
    const io = new IntersectionObserver(([e]) => ui.setBigTitle(e.isIntersecting && e.intersectionRatio > 0.4), { root, threshold: [0, 0.4, 1] });
    io.observe(h);
    return () => io.disconnect();
  }, [sp?.id, s.providerReady]);
  // Pull down at the top of the conversation to open the search sheet.
  const pull = useRef(null);
  const [pulled, setPulled] = useState(0);
  const touch = {
    onTouchStart: (e) => { pull.current = ref.current.scrollTop <= 0 ? e.touches[0].clientY : null; },
    onTouchMove: (e) => { if (pull.current != null) setPulled(Math.max(0, Math.min(90, e.touches[0].clientY - pull.current))); },
    onTouchEnd: () => { if (pulled > 64) onPull(); pull.current = null; setPulled(0); },
  };
  if (!sp) {
    return html`<div class="ph-stream" ref=${ref}><div class="ph-col ph-new"><h1>What’s this space for?</h1><p>Just start typing — ${s.bot.name} names it from your first message.</p></div></div>`;
  }
  const files = spaceFiles(s, sp.id);
  return html`<div class="ph-stream" ref=${ref} ...${touch}>
    ${pulled > 0 && html`<div class="ph-pull" style=${`height:${pulled}px`}>${pulled > 64 ? 'Release to search' : 'Pull to search spaces and files'}</div>`}
    <div class="ph-col">
      ${s.providerReady && html`<header class="sp-head ph-sp-head" ref=${headRef}><h1>${sp.title}</h1>
        <div class="sp-meta">${sp.pinned && html`<span><${Icon} name="pin" size=${13} /> Pinned</span>`}${files.length > 0 && html`<span>${files.length} ${files.length === 1 ? 'file' : 'files'}</span>`}<span>Updated ${sp.updated === 'Now' ? 'just now' : sp.updated}</span></div>
      </header>`}
      <div class="msgs">
        ${!s.providerReady && sp.main && html`<${Prelude} s=${s} toast=${ui.toast} />`}
        ${msgs.map((m) => html`<${Message} key=${m.id} m=${m} s=${s} sp=${sp} ui=${ui} />`)}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// The phone's ⌘K: a search sheet of Spaces and files, with the few actions.

function SearchSheet({ s, sp, close, ui, say }) {
  const [q, setQ] = useState('');
  const [arch, setArch] = useState(false);
  const n = s.bot.name;
  const sh = shelf(s);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (t) => words.every((w) => t.toLowerCase().includes(w));
  const spaces = [sh.main, ...sh.pinned, ...sh.others].filter((x) => x && hit(x.title));
  const files = allFiles(s).filter((f) => hit(f.name));
  const drag = useRef(null);
  const [dy, setDy] = useState(0);
  const row = (x) => html`<button class="srow" key=${x.id} aria-current=${sp?.id === x.id ? 'page' : null} onClick=${() => ui.openSpace(x.id)}>
    ${x.main ? html`<span class="pal-ico"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${24} still /></span>` : html`<span class="pal-ico">${x.title[0]}</span>`}
    <span class="t"><b class=${x.unread || x.needsYou ? 'unread' : ''}>${x.title}</b>${x.needsYou
      ? html`<small class="wait"><${Icon} name="qbubble" size=${13} w=${2} /> Waiting on you: ${x.preview}</small>`
      : html`<small>${x.preview || 'Nothing yet'}</small>`}</span>
    <span class="when">${x.status === 'working' ? html`<span class="work" aria-label="working"><i></i><i></i><i></i></span>` : x.unread ? html`<span class="dot" aria-label="unread"></span>` : x.updated === 'Now' ? 'now' : x.updated}</span>
  </button>`;
  return html`
    <div class="scrim ph-scrim" onClick=${close}></div>
    <section class="ph-sheet" role="dialog" aria-modal="true" aria-label="Search spaces and files" style=${dy ? `transform:translateY(${dy}px)` : ''}>
      <div class="ph-grab" onTouchStart=${(e) => { drag.current = e.touches[0].clientY; }} onTouchMove=${(e) => drag.current != null && setDy(Math.max(0, e.touches[0].clientY - drag.current))}
        onTouchEnd=${() => { if (dy > 90) close(); drag.current = null; setDy(0); }}><i></i></div>
      <div class="ph-sheet-top">
        <label class="ph-search"><${Icon} name="search" size=${17} /><input value=${q} placeholder="Search spaces and files" aria-label="Search spaces and files" onInput=${(e) => setQ(e.target.value)} />${q && html`<button aria-label="Clear" onClick=${() => setQ('')}><${Icon} name="x" size=${14} /></button>`}</label>
        <button class="link ph-done" onClick=${close}>Done</button>
      </div>
      <div class="ph-actions">
        <button class="btn primary sm" onClick=${() => { act.newSpacePage(); close(); }}><${Icon} name="plus" size=${15} w=${2.2} /> New space</button>
        <button class="btn sm" onClick=${() => say(`${n}’s page opens here`)}><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${18} still /> ${n}’s page</button>
        <button class="btn sm" onClick=${() => say('Opens the camera to scan your Mac’s code')}><${Icon} name="phone" size=${15} /> Pair</button>
      </div>
      <div class="ph-sheet-list">
        ${spaces.length > 0 && html`<h4>Spaces</h4>${spaces.map(row)}`}
        ${!q && sh.archived.length > 0 && html`<button class="arch-t" aria-expanded=${String(arch)} onClick=${() => setArch(!arch)}>Archived · ${sh.archived.length}<${Icon} name="chev" size=${13} className="ic chv" /></button>${arch && sh.archived.map(row)}`}
        ${files.length > 0 && html`<h4>Files</h4>${files.slice(0, q ? 20 : 5).map((f) => html`<button class="frow" key=${f.id} onClick=${() => say(`${f.name} opens full-screen`)}>
          <${Mini} f=${f} /><span class="t"><b>${f.name}</b><small>${s.spaces.find((x) => x.id === f.space)?.title || ''} · ${f.size}</small></span></button>`)}`}
        ${!spaces.length && !files.length && html`<p class="empty">Nothing matches “${q}”.</p>`}
      </div>
    </section>`;
}

// Files open full-screen with Done and Share; HTML stays isolated and offline.
function PhonePreview({ s, f, say }) {
  return html`<section class="ph-pv" role="dialog" aria-modal="true" aria-labelledby="ph-pv-t">
    <div class="ph-pv-bar">
      <button class="link" onClick=${() => say('Share sheet')}><${Icon} name="share" size=${18} /></button>
      <div class="t"><b id="ph-pv-t">${f.name}</b><small>${KIND[f.kind]} · ${f.made.replace('Pip', s.bot.name)}</small></div>
      <button class="link ph-done" onClick=${() => act.closePreview()}>Done</button>
    </div>
    ${f.kind === 'html' && html`<div class="iso"><${Icon} name="shield" size=${15} /> Isolated and offline — it can’t reach the internet.</div>`}
    <div class=${'pv-b' + (f.kind === 'html' ? ' full' : '')}><${FileBody} file=${f} /></div>
  </section>`;
}
