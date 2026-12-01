// PROTOTYPE ONLY. Direction B ("Desk") on iPhone: the same language as the Mac page — the sidebar becomes
// the root of a large-title navigation stack (like Mail and Notes), the Space and the bot page are pushed
// onto it. Conversation pieces, request card, file pages, composer and menus are shared with b-desk.
import { html, useState, useEffect, useRef, useLayoutEffect, useStore, act as coreAct, Face, FaceShapes, FaceColors, FaceMaterials, FileBody, PARAMS, MODELS, shelf, allFiles, activityOf, selectedSpace, FILES } from '../shared/core.js';
import { Icon } from './icons.js';
import { useUI, setUI, openMenu, Menu, Toast, toast, Switch, Spinner, Thumb, PageMini, kindName } from './ui.js';
import { botStatusLine, compactTime, Working } from './sidebar.js';
import { Messages, Fresh, EmptyMain, Composer, FileCards, cueOf, spaceFiles } from './space.js';

const SEED = { spaces: 'return', space: 'approval', bot: 'bot' };
const screenParam = () => new URLSearchParams(location.search + '&' + location.hash.slice(1)).get('screen') || PARAMS.get('screen') || 'spaces';
// Seed the screen's state before the first render.
coreAct.go(SEED[screenParam()] || 'return');

// ---------------------------------------------------------------------------
// iOS chrome

function StatusBar() {
  return html`<div class="ph-status" aria-hidden="true">
    <span class="ph-time">9:41</span>
    <span class="ph-sys">
      <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
      <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.1-1.1A10.3 10.3 0 0 0 8 .6 10.3 10.3 0 0 0 .7 3.6l1.1 1.1A8.7 8.7 0 0 1 8 2.2Zm0 3.2c1.5 0 2.9.6 3.9 1.6L13 5.9A7 7 0 0 0 8 3.8a7 7 0 0 0-5 2.1L4.1 7c1-1 2.4-1.6 3.9-1.6Zm0 3.2c.7 0 1.3.3 1.8.7L8 11.1 6.2 9.3c.5-.4 1.1-.7 1.8-.7Z"/></svg>
      <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" opacity=".45"/></svg>
    </span>
  </div>`;
}
const HomeIndicator = () => html`<div class="ph-home" aria-hidden="true"><i></i></div>`;

function BackButton({ onBack, label = 'Spaces' }) {
  return html`<button type="button" class="ph-back" onClick=${onBack}><${Icon} name="chevLeft" size=${20} /><span>${label}</span></button>`;
}

/** Long-press (touch) or right-click (pointer) opens the row's menu. */
function usePress(onMenu) {
  const timer = useRef(0);
  return {
    onContextMenu: (e) => { e.preventDefault(); onMenu(e.currentTarget, { x: e.clientX, y: e.clientY }); },
    onTouchStart: (e) => { const t = e.currentTarget, p = e.touches[0]; timer.current = setTimeout(() => onMenu(t, { x: p.clientX, y: p.clientY }), 500); },
    onTouchEnd: () => clearTimeout(timer.current),
    onTouchMove: () => clearTimeout(timer.current),
  };
}

// ---------------------------------------------------------------------------
// Spaces (root of the stack)

function SpaceRow({ s, act, sp, onOpen }) {
  const working = sp.status === 'working';
  const pv = (sp.preview || '').replace(/\*\*|`/g, '');
  const press = usePress((el, at) => openMenu(el, [
    ...(sp.main ? [] : [{ label: sp.pinned ? 'Unpin' : 'Pin', onPick: () => act.pin(sp.id) }]),
    { label: 'Rename…', onPick: () => toast('Rename opens a field here') },
    { label: 'Mark as Read', disabled: !sp.unread, onPick: () => act.markRead(sp.id) },
    ...(sp.main ? [] : [{ sep: true }, { label: 'Archive', onPick: () => act.archive(sp.id) }]),
  ], at));
  return html`<button type="button" class=${`ph-row space ${sp.unread ? 'unread' : ''}`} onClick=${() => onOpen(sp.id)} ...${press}
    aria-label=${`${sp.title}${sp.needsYou ? ', needs you' : sp.unread ? ', unread' : ''}`}>
    ${sp.main && html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${38} still activity=${sp.needsYou ? 'waiting' : 'idle'} />`}
    <span class="ph-main">
      <span class="ph-top"><b>${sp.title}</b>${sp.pinned && html`<${Icon} name="pin" size=${11} className="ph-pin" />`}
        <span class="ph-trail">${sp.unread && !sp.needsYou ? html`<i class="dot-unread"></i>` : working ? '' : compactTime(sp.updated)}</span></span>
      ${sp.needsYou ? html`<span class="ph-sub need"><${Icon} name="qbubble" size=${14} /><span>Waiting on you: ${pv}</span></span>`
        : working ? html`<span class="ph-sub"><${Working} /></span>` : html`<span class="ph-sub">${pv}</span>`}
    </span>
    <${Icon} name="chevRight" size=${13} className="ph-chev" />
  </button>`;
}

function SpacesScreen({ s, act, push }) {
  const u = useUI();
  const sh = shelf(s);
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const status = botStatusLine(s);
  const open = (id) => { act.open(id); push('space'); };
  const n = q.trim().toLowerCase();
  const hits = n ? s.spaces.filter((sp) => sp.title.toLowerCase().includes(n) || (sp.preview || '').toLowerCase().includes(n)) : null;
  const fileHits = n ? allFiles(s).filter((f) => f.name.toLowerCase().includes(n)) : [];
  const sec = (title, list) => list.length > 0 && html`<section class="ph-sec">
    ${title && html`<h2 class="ph-h">${title}</h2>`}
    <div class="ph-card">${list.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} onOpen=${open} />`)}</div>
  </section>`;
  return html`<div class="ph-screen">
    <div class="ph-nav"><span></span><span></span>
      <button type="button" class="ph-icon" aria-label="Select" onClick=${() => toast('Select several spaces to pin or archive')}><${Icon} name="ellipsisCircle" size=${24} /></button>
    </div>
    <div class="ph-scroll">
      <h1 class="ph-large">Spaces</h1>
      <label class="ph-search"><${Icon} name="search" size=${16} /><input type="search" placeholder="Search spaces and files" aria-label="Search spaces and files" value=${q} onInput=${(e) => setQ(e.target.value)} /></label>
      ${hits ? html`${sec(hits.length ? 'Spaces' : `Nothing matches “${q}”.`, hits)}
          ${fileHits.length > 0 && html`<section class="ph-sec"><h2 class="ph-h">Files</h2><div class="ph-card">${fileHits.map((f) => html`<button type="button" class="ph-row" onClick=${() => { act.open(f.space); act.preview(f.id); push('space'); }}>
            <${Thumb} file=${f} size=${30} /><span class="ph-main"><b>${f.name}</b><span class="ph-sub">${s.spaces.find((x) => x.id === f.space)?.title}</span></span></button>`)}</div></section>`}`
        : html`
        ${sec(null, [sh.main].filter(Boolean))}
        ${sec('Pinned', sh.pinned)}
        ${sec('Spaces', sh.others)}
        ${sh.archived.length > 0 && html`<section class="ph-sec"><div class="ph-card">
          <button type="button" class="ph-row compact" aria-expanded=${String(archived)} onClick=${() => setArchived(!archived)}>
            <${Icon} name="archive" size=${20} className="ph-lead" /><span class="ph-main"><span class="ph-top"><span>Archived</span><span class="ph-trail">${sh.archived.length}</span></span></span>
            <${Icon} name=${archived ? 'chevDown' : 'chevRight'} size=${13} className="ph-chev" /></button>
          ${archived && sh.archived.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} onOpen=${open} />`)}
        </div></section>`}
        <section class="ph-sec"><div class="ph-card">
          <button type="button" class="ph-row compact" onClick=${() => toast('Files from every space open here')}>
            <${Icon} name="folder" size=${20} className="ph-lead" /><span class="ph-main"><span class="ph-top"><span>Files</span><span class="ph-trail">${allFiles(s).length}</span></span></span><${Icon} name="chevRight" size=${13} className="ph-chev" /></button>
          <button type="button" class="ph-row compact" onClick=${() => toast('This iPhone is paired with your Mac')}>
            <${Icon} name="iphone" size=${20} className="ph-lead" /><span class="ph-main"><span class="ph-top"><span>Phone</span><span class="ph-trail">Paired</span></span></span><${Icon} name="chevRight" size=${13} className="ph-chev" /></button>
        </div></section>
        <section class="ph-sec"><div class="ph-card">
          <button type="button" class="ph-row bot" onClick=${() => push('bot')}>
            <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${44} activity=${activityOf(s)} reaction=${s.reaction} reactionKey=${s.reactionKey} />
            <span class="ph-main"><b>${s.bot.name}</b><span class=${`ph-sub ${status?.tone === 'action' ? 'need-text' : ''}`}>${status ? status.text : 'Personality, memory, routines'}</span></span>
            <${Icon} name="chevRight" size=${13} className="ph-chev" /></button>
        </div></section>`}
    </div>
    <div class="ph-toolbar">
      <span></span>
      <span class="ph-tb-status">${status ? status.text : 'Updated just now'}</span>
      <button type="button" class="ph-icon" aria-label="New space" onClick=${() => { act.newSpacePage(); push('new'); }}><${Icon} name="compose" size=${23} /></button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// A Space (pushed)

function DetailsSheet({ s, act, sp, onClose }) {
  const files = spaceFiles(s, sp.id);
  return html`<div class="ph-sheet-scrim" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="ph-sheet" role="dialog" aria-label="In this space">
      <div class="ph-grabber"></div>
      <div class="ph-sheet-bar"><span></span><b>In this space</b><button type="button" class="ph-text-btn strong" onClick=${onClose}>Done</button></div>
      <div class="ph-scroll pad">
        <section class="ph-sec"><h3 class="ph-h small">Files</h3><div class="ph-card">${files.map((f) => html`<button type="button" class="ph-row" onClick=${() => { onClose(); act.preview(f.id); }}>
          <${Thumb} file=${f} size=${30} /><span class="ph-main"><b>${f.name}</b><span class="ph-sub">${f.made}</span></span><${Icon} name="chevRight" size=${13} className="ph-chev" /></button>`)}</div></section>
        <section class="ph-sec"><h3 class="ph-h small">Space info</h3><div class="ph-card">
          <div class="ph-row compact"><span class="ph-main"><span class="ph-top"><span>Model</span><span class="ph-trail">${s.brain.defaultModel}</span></span></span></div>
          <div class="ph-row compact"><span class="ph-main"><span class="ph-top"><span>Kind</span><span class="ph-trail">${sp.main ? 'Main space' : sp.pinned ? 'Pinned space' : 'Space'}</span></span></span></div>
        </div></section>
      </div>
    </div>
  </div>`;
}

function Preview({ s, act }) {
  const f = FILES[s.preview];
  if (!f) return null;
  return html`<div class="ph-preview" role="dialog" aria-label=${f.name}>
    <div class="ph-nav solid"><button type="button" class="ph-text-btn strong" onClick=${() => act.closePreview()}>Done</button>
      <span class="ph-nav-title"><b>${f.name}</b><small>${kindName(f)} · ${f.size}</small></span>
      <button type="button" class="ph-icon" aria-label="Share" onClick=${() => toast('Share sheet')}><${Icon} name="share" size=${21} /></button></div>
    <div class=${`ph-preview-body k-${f.kind}`}><${FileBody} file=${f} /></div>
    ${f.kind === 'html' && html`<div class="ph-iso"><${Icon} name="shield" size=${13} /> Runs isolated and offline</div>`}
  </div>`;
}

function SpaceScreen({ s, act, pop, push, isNew }) {
  const sp = isNew ? null : selectedSpace(s);
  const [details, setDetails] = useState(false);
  const scroller = useRef();
  const msgs = sp ? s.conversations[sp.id] || [] : [];
  const last = msgs.at(-1)?.text?.length || 0;
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [sp?.id, msgs.length, last]);
  const cue = cueOf(s, sp);
  if (!sp && !isNew) return html`<div class="ph-screen"></div>`;
  const title = isNew ? (s.newSpace.name.trim() || 'New space') : sp.title;
  return html`<div class="ph-screen">
    <div class="ph-nav solid chat">
      <${BackButton} onBack=${() => { if (isNew) act.open('main'); pop(); }} />
      <button type="button" class="ph-who" onClick=${() => push('bot')} aria-label=${`${title}. Open ${s.bot.name}’s page`}>
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${30} activity=${cue?.activity || 'idle'} />
        <span><b>${title}</b>${cue ? html`<small class="cue">${cue.text}</small>` : html`<small>${isNew ? 'Starts with your first message' : sp?.main ? 'Main space' : 'Space'}</small>`}</span>
      </button>
      ${!isNew ? html`<button type="button" class="ph-icon" aria-label="In this space" onClick=${() => setDetails(true)}><${Icon} name="info" size=${23} /></button>` : html`<span class="ph-icon"></span>`}
    </div>
    <div class="ph-scroll conv-ph" ref=${scroller}>
      <div class="conv-inner">${isNew ? html`<${Fresh} s=${s} act=${act} />` : !msgs.length ? html`<${EmptyMain} s=${s} />` : html`<${Messages} s=${s} act=${act} sp=${sp} />`}</div>
    </div>
    <div class="ph-composer"><${Composer} s=${s} act=${act} spaceId=${isNew ? 'new' : sp.id} isNew=${isNew} autoFocus=${false} /></div>
    ${details && sp && html`<${DetailsSheet} s=${s} act=${act} sp=${sp} onClose=${() => setDetails(false)} />`}
    <${Preview} s=${s} act=${act} />
  </div>`;
}

// ---------------------------------------------------------------------------
// The bot's page (pushed): an inset-grouped settings page

function LookSheet({ s, act, onClose }) {
  return html`<div class="ph-sheet-scrim" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="ph-sheet short" role="dialog" aria-label="Change look">
      <div class="ph-grabber"></div>
      <div class="ph-sheet-bar"><span></span><b>Change look</b><button type="button" class="ph-text-btn strong" onClick=${onClose}>Done</button></div>
      <div class="ph-look">
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${72} reaction=${s.reaction} reactionKey=${s.reactionKey} />
        <div class="ph-card pad"><${FaceShapes} value=${s.bot.shape} color=${s.bot.color} size=${30} className="face-shapes ph-shapes" onPick=${(sh) => act.setLook(sh, s.bot.color)} /></div>
        <div class="ph-card pad"><${FaceColors} value=${s.bot.color} className="face-colors ph-colors" onPick=${(c) => act.setLook(s.bot.shape, c)} /></div>
        <${FaceMaterials} value=${s.bot.material} className="face-materials ph-mats" onPick=${(m) => act.setLook(s.bot.shape, s.bot.color, m)} />
      </div>
    </div>
  </div>`;
}

function BotScreen({ s, act, pop }) {
  const b = s.brain;
  const n = s.bot.name;
  const [look, setLook] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asText, setAsText] = useState(false);
  const memories = b.memory.split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
  const forget = (i) => act.editBrain('memory', memories.filter((_, j) => j !== i).map((m) => `- ${m}`).join('\n'));
  const made = allFiles(s).filter((f) => f.role === 'output');
  const status = botStatusLine(s);
  const saved = b.saveState === 'saving' ? 'Saving…' : b.saveState === 'saved' ? 'Saved' : '';
  return html`<div class="ph-screen">
    <div class="ph-nav solid"><${BackButton} onBack=${pop} /><span class="ph-nav-title"><b>${n}</b></span><span class="ph-icon"></span></div>
    <div class="ph-scroll">
      <div class="ph-hero">
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${96} activity=${activityOf(s)} reaction=${s.reaction} reactionKey=${s.reactionKey} label=${`${n}’s face`} />
        <input class="ph-name" aria-label="Name" value=${n} onInput=${(e) => act.rename_bot(e.target.value)} onBlur=${(e) => { if (!e.target.value.trim()) act.rename_bot('Pip'); }} />
        <span class=${`ph-hero-sub ${status?.tone === 'action' ? 'need-text' : ''}`}>${status ? status.text : 'Ready on your Mac'}</span>
        <button type="button" class="ph-tinted" onClick=${() => setLook(true)}>Change look</button>
      </div>

      <section class="ph-sec"><h3 class="ph-h small">Personality</h3>
        <div class="ph-card"><textarea class="ph-area" rows=${Math.ceil(b.personality.length / 34) + 1} aria-label="Personality" value=${b.personality} onInput=${(e) => act.editBrain('personality', e.target.value)}></textarea></div>
        <p class="ph-foot">How ${n} talks and what it cares about.${saved ? ` ${saved}.` : ''}</p></section>

      <section class="ph-sec"><h3 class="ph-h small with-btn">What ${n} remembers <button type="button" class="ph-text-btn" onClick=${() => { setEditing(!editing); setAsText(false); }}>${editing ? 'Done' : 'Edit'}</button></h3>
        <div class="ph-card">
          ${asText ? html`<textarea class="ph-area" rows="5" aria-label=${`What ${n} remembers`} value=${b.memory} onInput=${(e) => act.editBrain('memory', e.target.value)}></textarea>`
            : memories.map((m, i) => html`<div class="ph-row mem" key=${m}>
              ${editing && html`<button type="button" class="ph-del" aria-label=${`Forget: ${m}`} onClick=${() => forget(i)}><${Icon} name="minusCircle" size=${22} /></button>`}
              <span class="ph-main"><span class="ph-body">${m}</span></span></div>`)}
          <button type="button" class="ph-row compact action" onClick=${() => setAsText(!asText)}>${asText ? 'Show as List' : 'Edit as Text'}</button>
        </div></section>

      <section class="ph-sec"><h3 class="ph-h small">Routines</h3><div class="ph-card">
        ${b.routines.map((r) => html`<div class="ph-row"><span class="ph-main"><b class="reg">${r.name}</b><span class="ph-sub">${r.schedule} · ${r.space}</span></span>
          <${Switch} on=${r.enabled} label=${`${r.name} on`} onToggle=${() => act.toggleRoutine(r.id)} /></div>`)}
      </div></section>

      <section class="ph-sec"><h3 class="ph-h small">Skills</h3><div class="ph-card">
        ${b.skills.map((k) => html`<div class="ph-row"><${Icon} name="sparkle" size=${18} className="ph-lead" /><span class="ph-main"><b class="reg">${k.name}</b><span class="ph-sub">${k.detail}</span></span></div>`)}
      </div></section>

      <section class="ph-sec"><h3 class="ph-h small with-btn">Made by ${n} <button type="button" class="ph-text-btn" onClick=${() => toast('All files open here')}>See All</button></h3>
        <div class="ph-shelf">${made.map((f) => html`<button type="button" class="file-card" onClick=${() => toast(`Opens ${f.name}`)}><span class="fc-page"><${PageMini} file=${f} /></span><span class="fc-text"><span class="fc-name">${f.name}</span><span class="fc-meta">${f.made.split(' · ')[1]}</span></span></button>`)}</div>
      </section>

      <section class="ph-sec"><h3 class="ph-h small">Advanced</h3><div class="ph-card">
        <button type="button" class="ph-row compact" onClick=${(e) => openMenu(e.currentTarget, MODELS.map((m) => ({ label: m, checked: m === b.defaultModel, onPick: () => act.setDefaultModel(m) })))}>
          <span class="ph-main"><span class="ph-top"><span>Default Model</span><span class="ph-trail">${b.defaultModel}</span></span></span><${Icon} name="chevUpDown" size=${13} className="ph-chev" /></button>
        <div class="ph-row compact"><span class="ph-main"><span class="ph-top"><span>Connection</span><span class="ph-trail">your Mac · Home network</span></span></span></div>
        <button type="button" class="ph-row compact" onClick=${() => toast('Server log opens here')}><span class="ph-main"><span class="ph-top"><span>Server Log</span></span></span><${Icon} name="chevRight" size=${13} className="ph-chev" /></button>
        <button type="button" class="ph-row compact action" onClick=${() => { act.retryEngine(); toast(`Restarting ${n} on your Mac…`); }}>Restart ${n}</button>
      </div><p class="ph-foot">${n}’s folder, port and executable live on your Mac, in Advanced.</p></section>
    </div>
    ${look && html`<${LookSheet} s=${s} act=${act} onClose=${() => setLook(false)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------

export function PhoneApp() {
  const [s, act] = useStore();
  const [stack, setStack] = useState(() => [screenParam()]);
  const [anim, setAnim] = useState('');
  useEffect(() => {
    const seed = () => { const sc = screenParam(); act.go(SEED[sc] || 'return'); setAnim(''); setStack([sc]); setUI({ menu: null }); };
    addEventListener('hashchange', seed);
    return () => removeEventListener('hashchange', seed);
  }, []);
  const push = (id) => { setAnim('push'); setStack((st) => [...st, id]); };
  const pop = () => { setAnim('pop'); setStack((st) => (st.length > 1 ? st.slice(0, -1) : ['spaces'])); };
  const top = stack.at(-1);
  let screen;
  if (top === 'space') screen = html`<${SpaceScreen} s=${s} act=${act} pop=${pop} push=${push} />`;
  else if (top === 'new') screen = html`<${SpaceScreen} s=${s} act=${act} pop=${pop} push=${push} isNew />`;
  else if (top === 'bot') screen = html`<${BotScreen} s=${s} act=${act} pop=${pop} />`;
  else screen = html`<${SpacesScreen} s=${s} act=${act} push=${push} />`;
  return html`<div class="phone">
    <${StatusBar} />
    <div class=${`ph-stage ${anim}`} key=${stack.length + top}>${screen}</div>
    <${HomeIndicator} />
    <${Menu} /><${Toast} />
  </div>`;
}

export const PHONE_CSS = `
html,body{background:var(--ios-bg)}
body{font:17px/1.3 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;-webkit-tap-highlight-color:transparent}
.phone{height:100vh;width:100vw;display:flex;flex-direction:column;background:var(--ios-bg);color:var(--ink);position:relative;overflow:hidden;--paper:var(--ios-card)}
.ph-status{height:54px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:6px 26px 0 40px;font-weight:600;font-size:17px}
.ph-sys{display:flex;gap:6px;align-items:center}.ph-sys svg{fill:currentColor}
.ph-home{height:34px;flex:none;display:grid;place-items:center}.ph-home i{width:134px;height:5px;border-radius:3px;background:var(--ink)}
.ph-stage{flex:1;min-height:0;display:flex;flex-direction:column}
.ph-stage.push{animation:phpush .32s cubic-bezier(.2,.8,.2,1)}.ph-stage.pop{animation:phpop .3s cubic-bezier(.2,.8,.2,1)}
@keyframes phpush{from{transform:translateX(30%);opacity:.4}to{transform:none;opacity:1}}
@keyframes phpop{from{transform:translateX(-20%);opacity:.5}to{transform:none;opacity:1}}
@media (prefers-reduced-motion: reduce){.ph-stage{animation:none!important}}
.ph-screen{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}
.ph-nav{height:44px;flex:none;display:grid;grid-template-columns:auto 1fr auto;align-items:center;padding:0 8px 0 8px;gap:6px}
.ph-nav.solid{background:var(--ios-bar);-webkit-backdrop-filter:saturate(1.8) blur(20px);backdrop-filter:saturate(1.8) blur(20px);box-shadow:0 .5px 0 var(--ios-sep)}
.ph-nav.chat{height:52px}
.ph-icon{width:40px;height:40px;display:grid;place-items:center;color:var(--accent);border-radius:50%}
.ph-back{display:flex;align-items:center;gap:0;color:var(--accent);font-size:17px;height:40px;padding:0 6px 0 0}
.ph-back .ic{stroke-width:2.2}
.ph-nav-title{text-align:center;display:grid;line-height:1.2;min-width:0}
.ph-nav-title b{font-size:17px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-nav-title small{font-size:12px;color:var(--ios-label2)}
.ph-who{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0}
.ph-who>span{display:grid;text-align:left;line-height:1.2;min-width:0}
.ph-who b{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-who small{font-size:12px;color:var(--ios-label2)}.ph-who small.cue{color:var(--accent);font-weight:500}
.ph-text-btn{color:var(--accent);font-size:17px;padding:6px 4px}.ph-text-btn.strong{font-weight:600}
.ph-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding-bottom:12px}
.ph-scroll.pad{padding-top:8px}
.ph-large{font-size:34px;font-weight:700;letter-spacing:.01em;margin:2px 20px 8px;line-height:1.15}
.ph-search{display:flex;align-items:center;gap:6px;margin:0 16px 18px;height:36px;padding:0 8px;border-radius:10px;background:var(--ios-fill);color:var(--ios-label2)}
.ph-search input{flex:1;border:0;background:transparent;font-size:17px;color:var(--ink);min-width:0}
.ph-search input::placeholder{color:var(--ios-label2)}
.ph-search:focus-within{box-shadow:0 0 0 2px var(--focus)}
.ph-search input:focus-visible{outline:none}
.ph-sec{margin:0 16px 24px}
.ph-h{font-size:20px;font-weight:700;margin:0 4px 8px;display:flex;align-items:center;justify-content:space-between}
.ph-h.small{font-size:13px;font-weight:400;color:var(--ios-label2);margin:0 16px 6px;text-transform:none}
.ph-h.with-btn .ph-text-btn{font-size:15px;padding:0}
.ph-card{background:var(--ios-card);border-radius:10px;overflow:hidden}
.ph-card.pad{padding:10px 12px}
.ph-row{display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:10px 16px;text-align:left;position:relative;font-size:17px;color:var(--ink)}
.ph-row+.ph-row::before,.ph-card>*+.ph-row::before{content:'';position:absolute;top:0;right:0;left:var(--inset,16px);height:.5px;background:var(--ios-sep)}
.ph-row.space{--inset:16px;align-items:center;padding:10px 12px 10px 16px}
.ph-row:active{background:var(--ios-fill)}
.ph-row.compact{min-height:44px;padding:11px 16px}
.ph-row.action{color:var(--accent);justify-content:flex-start}
.ph-row.bot{padding:12px 12px 12px 14px}
.ph-main{flex:1;min-width:0;display:grid;gap:1px}
.ph-main b{font-weight:600;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ph-main b.reg{font-weight:400}
.ph-row.space:not(.unread) .ph-main b{font-weight:500}
.ph-top{display:flex;align-items:baseline;gap:6px;min-width:0}
.ph-top>span:first-child{flex:1}
.ph-pin{color:var(--ios-label3);flex:none}
.ph-trail{margin-left:auto;color:var(--ios-label2);font-size:15px;flex:none;display:flex;align-items:center}
.ph-trail .dot-unread{width:10px;height:10px;margin:0}
.ph-sub{font-size:15px;color:var(--ios-label2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.ph-sub.need{display:flex;align-items:center;gap:5px;color:var(--accent);font-weight:500}
.ph-sub.need span{overflow:hidden;text-overflow:ellipsis}
.ph-sub.need .ic{--qb-ink:var(--ios-card)}
.need-text{color:var(--accent)!important}
.ph-chev{color:var(--ios-label3);flex:none;stroke-width:2.2}
.ph-lead{color:var(--accent);flex:none}
.ph-toolbar{height:44px;flex:none;display:grid;grid-template-columns:40px 1fr 40px;align-items:center;padding:0 10px;background:var(--ios-bar);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:0 -.5px 0 var(--ios-sep)}
.ph-tb-status{text-align:center;font-size:12px;color:var(--ios-label2)}
.ph-foot{margin:6px 16px 0;font-size:13px;color:var(--ios-label2)}
/* conversation on the phone: shared pieces, phone metrics */
.conv-ph{padding:12px 16px 10px}
.conv-ph .conv-inner{max-width:none;min-height:100%;gap:4px}
.conv-ph .md{font-size:17px;line-height:1.4}
.conv-ph .bubble{font-size:17px;line-height:1.3;border-radius:18px;padding:8px 13px}
.conv-ph .msg.user{max-width:82%}
.conv-ph .tool-row{font-size:14px}
.conv-ph .grp-time{font-size:12px}
.conv-ph .answered{font-size:14px}
.conv-ph .card.req{background:var(--ios-card);border:0;border-radius:14px;padding:14px 14px 12px;box-shadow:none}
.conv-ph .req-label{font-size:13px}.conv-ph .req-label .ic{--qb-ink:var(--ios-card)}
.conv-ph .card.req h3{font-size:17px}.conv-ph .card.req p{font-size:15px;color:var(--ios-label2)}
.conv-ph .card.req .req-cmd{background:var(--ios-card2);box-shadow:none;font-size:13px}
.conv-ph .req-acts{flex-direction:column;align-items:stretch;gap:8px}
.conv-ph .choice{height:44px;border-radius:12px;font-size:17px;box-shadow:none;background:var(--ios-card2);color:var(--accent);font-weight:500}
.conv-ph .choice.go{background:var(--accent);color:var(--on-accent);font-weight:600}
.conv-ph .req-free input{height:40px;border-radius:12px;font-size:17px;background:var(--ios-card2);box-shadow:none}
.conv-ph .req-free .send-round{width:34px;height:34px}
.conv-ph .file-cards{display:flex;overflow-x:auto;gap:10px;margin:10px -16px 4px;padding:0 16px 4px;scroll-snap-type:x mandatory}
.conv-ph .file-cards .file-card{flex:0 0 140px;scroll-snap-align:start}
.conv-ph .file-cards.end{margin:0;padding:0;justify-content:flex-end}
.conv-ph .file-card,.ph-shelf .file-card{background:var(--ios-card);border:0;border-radius:12px}
.conv-ph .fc-text,.ph-shelf .fc-text{background:var(--ios-card);border-top:.5px solid var(--ios-sep)}
.conv-ph .fc-page,.ph-shelf .fc-page{background:var(--ios-card2)}
.conv-ph .working-line{font-size:15px}
.conv-ph .fresh h2{font-size:30px}.conv-ph .away{margin-top:20px}.conv-ph .away-note{background:var(--ios-card);box-shadow:none;border-radius:14px}
.ph-composer{flex:none;background:var(--ios-bar);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:0 -.5px 0 var(--ios-sep);padding:8px 10px 6px}
.ph-composer .composer-wrap{padding:0;gap:8px}
.ph-composer .composer{border-radius:20px;background:var(--ios-card);border:.5px solid var(--ios-sep);box-shadow:none}
.ph-composer .composer:focus-within{box-shadow:none;border-color:var(--ios-sep)}
.ph-composer textarea{font-size:17px;padding:10px 14px 2px}
.ph-composer .cmp-bar{padding:2px 6px 6px}
.ph-composer .send-round{width:32px;height:32px}
.ph-composer .model-chip{font-size:15px;height:30px}
.ph-composer .name-field{height:40px;border-radius:12px;font-size:17px;background:var(--ios-card);box-shadow:none}
/* sheets */
.ph-sheet-scrim{position:absolute;inset:0;z-index:30;background:rgba(0,0,0,.32);display:flex;align-items:flex-end;animation:phfade .2s}
.ph-sheet{width:100%;height:82%;background:var(--ios-bg);border-radius:12px 12px 0 0;display:flex;flex-direction:column;animation:phup .3s cubic-bezier(.2,.8,.2,1)}
.ph-sheet.short{height:auto;padding-bottom:30px}
@keyframes phup{from{transform:translateY(40%)}to{transform:none}}@keyframes phfade{from{opacity:0}}
.ph-grabber{width:36px;height:5px;border-radius:3px;background:var(--ios-label3);margin:6px auto 0}
.ph-sheet-bar{display:grid;grid-template-columns:60px 1fr 60px;align-items:center;height:48px;padding:0 12px;text-align:center}
.ph-sheet-bar b{font-size:17px;font-weight:600}
.ph-look{display:grid;justify-items:center;gap:12px;padding:6px 16px 0}
.ph-look .ph-card{width:100%}
.face-shapes.ph-shapes{grid-template-columns:repeat(7,1fr)}
.face-materials.ph-mats{width:100%}
.face-colors.ph-colors{display:grid;grid-template-columns:repeat(6,1fr);justify-items:center;gap:12px}.face-colors.ph-colors button{width:30px;height:30px}
.ph-preview{position:absolute;inset:0;z-index:35;background:var(--ios-bg);display:flex;flex-direction:column;animation:phup .3s cubic-bezier(.2,.8,.2,1)}
.ph-preview .ph-nav{grid-template-columns:60px 1fr 60px}
.ph-preview-body{flex:1;min-height:0;overflow:auto;padding:16px;background:var(--ios-card)}
.ph-preview-body.k-html{padding:0;background:#fff}.ph-preview-body.k-html .pv-html{height:100%;border-radius:0}
.ph-preview-body .md-doc{font-size:16px}.ph-preview-body .md-doc table{font-size:12px}
.ph-iso{display:flex;gap:6px;align-items:center;justify-content:center;padding:8px;font-size:13px;color:var(--ios-label2);background:var(--ios-bar)}
.ph-iso .ic{color:var(--green)}
/* bot page */
.ph-hero{display:grid;justify-items:center;gap:4px;padding:10px 16px 24px}
.ph-name{border:0;background:transparent;text-align:center;font-size:28px;font-weight:700;letter-spacing:-.01em;width:80%;margin-top:8px;padding:2px 8px;border-radius:8px}
.ph-name:focus{background:var(--ios-card)}
.ph-hero-sub{font-size:15px;color:var(--ios-label2)}
.ph-tinted{margin-top:10px;height:34px;padding:0 16px;border-radius:999px;background:var(--sel);color:var(--accent);font-size:15px;font-weight:600}
.ph-area{display:block;width:100%;border:0;background:transparent;font-size:17px;line-height:1.35;padding:11px 16px;resize:none}
.ph-area:focus-visible{outline:none}
.ph-row.mem{align-items:center}
.ph-body{font-size:17px;line-height:1.3;white-space:normal}
.ph-del{color:var(--red);flex:none;display:grid;place-items:center}
.ph-shelf{display:flex;gap:10px;overflow-x:auto;margin:0 -16px;padding:0 16px 4px}
.ph-shelf .file-card{flex:0 0 132px}
.phone .switch{width:51px;height:31px;border-radius:16px}.phone .switch i{width:27px;height:27px;top:2px;left:2px}.phone .switch.on i{transform:translateX(20px)}
.phone .switch.on{background:var(--green)}
.phone .menu{min-width:230px;border-radius:13px;padding:0;overflow:hidden}
.phone .menu-item{height:44px;font-size:17px;padding:0 16px 0 6px;border-radius:0}
.phone .menu-item+.menu-item{box-shadow:inset 0 .5px 0 var(--ios-sep)}
.phone .menu-item:hover:not([aria-disabled]),.phone .menu-item:focus:not([aria-disabled]){background:var(--ios-fill);color:var(--ink)}
.phone .menu-sep{height:8px;margin:0;background:var(--ios-sep);opacity:.3}
.phone .toast{bottom:110px;font-size:14px;border-radius:12px}
`;
