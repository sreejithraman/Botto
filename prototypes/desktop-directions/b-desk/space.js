// PROTOTYPE ONLY. Direction B main column for a Space: mobile's chat header, conversation, request
// card and composer, plus the Details column a wide window can keep open.
import { html, useState, useEffect, useRef, useLayoutEffect, Face, Markdown, FILES, MODELS, shelf, selectedSpace, STATUS_WORDS } from '../shared/core.js';
import { Icon } from './icons.js';
import { useUI, setUI, ModelChip, Spinner, Thumb, PageMini, kindName } from './ui.js';
import { Working } from './sidebar.js';

const CREATED = { main: 'Nov 2', kitchen: 'Nov 20', japan: 'Nov 9', running: 'Oct 28', taxes: 'Nov 18', books: 'Sep 30', moving: 'Sep 12' };

/** Files that belong to a Space, in the order they appeared. Dropped files the prototype never saw get a stand-in. */
export function spaceFiles(s, id) {
  const out = [], seen = new Set();
  for (const m of s.conversations[id] || []) for (const f of m.files || []) {
    if (seen.has(f)) continue; seen.add(f);
    out.push(FILES[f] || dropped(f));
  }
  return out;
}
const dropped = (id) => ({ id, name: id.replace(/^drop:/, ''), kind: 'other', size: '', role: 'reference', made: 'You shared · now', dropped: true });

export const modelOf = (s, u, id) => u.model[id] || s.brain.defaultModel;
export const detailsOpen = (s, u, id, narrow) => (u.details[id] ?? (!narrow && spaceFiles(s, id).length > 0));

/** The activity cue under the Space title, as on the phone's chat header. */
export function cueOf(s, sp) {
  if (!sp) return null;
  if (s.connection !== 'online') return { text: 'Offline', quiet: true };
  if (sp.needsYou) return { text: 'Needs you', activity: 'waiting' };
  if (sp.status === 'working') {
    const a = s.botStatus === 'idle' ? 'working' : s.botStatus;
    return { text: STATUS_WORDS[a] || 'Working…', activity: a };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Header: face + title (rounded bold) + cue line; opens the bot's page.

export function ChatHeader({ s, act, title, cue, meta, children, face = true }) {
  return html`<header class="toolbar">
    <button type="button" class="tb-who" onClick=${() => act.show('bot')} aria-label=${`${title}. Open ${s.bot.name}’s page`}>
      ${face && html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${28} activity=${cue?.activity || 'idle'} />`}
      <span class="tb-title">
        <h1>${title}</h1>
        ${cue ? html`<span class=${`tb-cue ${cue.quiet ? 'quiet' : ''} ${cue.tone || ''}`}>${cue.text}</span>` : meta && html`<span class="tb-sub">${meta}</span>`}
      </span>
    </button>
    <span class="grow"></span>
    <div class="tb-tools">${children}</div>
  </header>`;
}

/** A plain page title for Files and Phone (and the bot page). */
export function PageHeader({ title, meta, children }) {
  return html`<header class="toolbar">
    <span class="tb-title page-t"><h1>${title}</h1>${meta && html`<span class="tb-sub">${meta}</span>`}</span>
    <span class="grow"></span>
    <div class="tb-tools">${children}</div>
  </header>`;
}

// ---------------------------------------------------------------------------
// Messages

function ToolLine({ m, live }) {
  const [open, setOpen] = useState(false);
  return html`<div class="tool">
    <button type="button" class="tool-row" aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>
      <${Icon} name=${open ? 'chevDown' : 'chevRight'} size=${9} className="tool-chev" />
      <${Icon} name=${/^Ran /.test(m.text) ? 'terminal' : 'wrench'} size=${12} />
      <span>${m.text}</span>${live && html`<${Spinner} size=${10} />`}
    </button>
    ${open && html`<div class="tool-detail"><span>${/^Ran /.test(m.text) ? '$ ' + m.text.replace(/^Ran /, 'python3 ') : m.text}</span><span class="tool-meta">Finished · ${m.at}</span></div>`}
  </div>`;
}

function RequestCard({ s, act, spaceId, m }) {
  const u = useUI();
  const [text, setText] = useState('');
  const r = m.request;
  if (r.answered) {
    const said = r.kind === 'approval' ? (r.answered === 'Don’t allow' ? 'You didn’t allow this' : r.answered === 'Allow once' ? 'Allowed once' : 'Always allowed in this space') : `You answered “${r.answered}”`;
    return html`<div class="answered"><${Icon} name=${r.answered === 'Don’t allow' ? 'xCircle' : 'checkCircle'} size=${13} /><span><b>${r.title}</b> ${said}</span></div>`;
  }
  const blocked = u.blocked === m.id && s.connection !== 'online';
  const choose = (o) => {
    if (!o.trim()) return;
    if (s.connection !== 'online') { setUI({ blocked: m.id }); act.answer(spaceId, m.id, o); act.reconnect(); return; }
    act.answer(spaceId, m.id, o);
  };
  return html`<section class="card req" aria-label="Needs you">
    <span class="req-label"><${Icon} name="qbubble" size=${13} /> Needs you</span>
    <h3>${r.title}</h3>
    ${r.detail && html`<p>${r.detail}</p>`}
    ${r.command && html`<pre class="req-cmd"><code>${r.command}</code></pre>`}
    <div class="req-acts">
      ${r.options.map((o, i) => html`<button type="button" class=${`choice ${i === 0 && r.kind === 'approval' ? 'go' : ''}`} onClick=${() => choose(o)}>${o}</button>`)}
    </div>
    ${r.kind === 'question' && html`<form class="req-free" onSubmit=${(e) => { e.preventDefault(); choose(text); }}>
      <input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="Write your answer" aria-label="Write your answer" />
      <button type="submit" class="send-round small" aria-label="Send answer" disabled=${!text.trim()}><${Icon} name="arrowUp" size=${13} /></button>
    </form>`}
    ${blocked && html`<span class="blocked"><${Spinner} size=${11} /> Reconnecting… not sent</span>`}
  </section>`;
}

/** Files in the conversation: a row of tiny pages (mobile draws a fanned deck; a wide window lays them out). */
export function FileCards({ files, act, align }) {
  return html`<div class=${`file-cards ${align || ''}`}>${files.map((f) => html`<button type="button" class="file-card" onClick=${() => !f.dropped && act.preview(f.id)} aria-label=${`Open ${f.name}`}>
    <span class="fc-page"><${PageMini} file=${f} /></span>
    <span class="fc-text"><span class="fc-name">${f.name}</span><span class="fc-meta">${kindName(f)}${f.size ? ' · ' + f.size : ''}</span></span>
  </button>`)}</div>`;
}

export function Messages({ s, act, sp }) {
  const msgs = s.conversations[sp.id] || [];
  const list = [];
  let prevRole = null;
  msgs.forEach((m, i) => {
    const groupStart = m.role !== 'user' && (prevRole === null || prevRole === 'user');
    prevRole = m.role;
    if (m.role === 'user') {
      const files = (m.files || []).map((f) => FILES[f] || dropped(f));
      list.push(html`<div class="msg user" key=${m.id}>
        ${files.length > 0 && html`<${FileCards} files=${files} act=${act} align="end" />`}
        ${m.text && html`<div class="bubble-row">
          ${m.status === 'uncertain' && html`<span class="nc-badge" title=${`${s.bot.name} may not have received this`}><${Icon} name="excCircle" size=${12} /> Not confirmed</span>`}
          <div class="bubble" title=${m.at}>${m.text}</div>
        </div>`}
      </div>`);
      return;
    }
    let body;
    if (m.role === 'tool') body = html`<${ToolLine} m=${m} live=${i === msgs.length - 1 && sp.status === 'working'} />`;
    else if (m.role === 'request') body = html`<${RequestCard} s=${s} act=${act} spaceId=${sp.id} m=${m} />`;
    else body = html`<div class="prose">
      <${Markdown} text=${m.text || ' '} className=${`md ${m.streaming ? 'streaming' : ''}`} />
      ${(m.files || []).length > 0 && html`<${FileCards} files=${m.files.map((f) => FILES[f] || dropped(f))} act=${act} />`}
    </div>`;
    list.push(html`<div class=${`msg bot ${groupStart ? 'start' : ''}`} key=${m.id}>
      ${groupStart && html`<span class="grp-time">${m.at}</span>`}${body}</div>`);
  });
  const busy = sp.status === 'working' && !msgs.some((m) => m.streaming);
  return html`${list}
    ${busy && html`<div class="msg bot working-line" aria-live="polite"><${Working} label=${s.botStatus === 'thinking' ? 'Thinking' : s.botStatus === 'tools' ? 'Using tools' : 'Working'} /></div>`}`;
}

export function EmptyMain({ s }) {
  return html`<div class="empty-start">
    <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${64} reaction=${s.reaction} reactionKey=${s.reactionKey} />
    <h2>Say hello to ${s.bot.name}</h2>
    <p>This is your main space — where you two catch up and where ${s.bot.name} keeps the big picture.</p>
  </div>`;
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Morning.' : h < 18 ? 'Afternoon.' : 'Evening.'; };

/** New space: mobile's fresh page (face, greeting, up to two "While you were away" notes). */
export function Fresh({ s, act }) {
  const away = shelf(s).away.filter((x) => !x.main).slice(0, 2);
  return html`<div class="fresh">
    <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${72} activity=${s.connection === 'online' ? 'idle' : 'offline'} reaction=${s.reaction} reactionKey=${s.reactionKey} />
    <h2>${greeting()}</h2>
    <p>${s.connection === 'online' ? 'What are we getting into?' : 'Napping until the host connects.'}</p>
    ${away.length > 0 && html`<section class="away" aria-label="While you were away">
      <h3>While you were away</h3>
      ${away.map((sp) => html`<button type="button" class="away-note" onClick=${() => act.open(sp.id)}>
        ${sp.needsYou ? html`<span class="away-q">?</span>` : html`<span class="away-dot"><i></i></span>`}
        <span class="away-text"><b>${(sp.preview || '').replace(/\*\*/g, '') || (sp.needsYou ? `${s.bot.name} has a question` : 'Something new')}</b>
          <span>${sp.title}${sp.needsYou ? ' · waiting on you' : ''}</span></span>
      </button>`)}
    </section>`}
  </div>`;
}

// ---------------------------------------------------------------------------
// Composer: + · message · Model ⌄ · round Send/Stop

export function Composer({ s, act, spaceId, isNew, autoFocus = true }) {
  const u = useUI();
  const ref = useRef();
  const fileRef = useRef();
  const [files, setFiles] = useState([]);
  const [drag, setDrag] = useState(false);
  const text = isNew ? s.newSpace.text : (s.drafts[spaceId] || '');
  const sp = s.spaces.find((x) => x.id === spaceId);
  const working = !isNew && sp?.status === 'working' && s.botStatus !== 'idle';
  const blocked = u.blocked === 'composer' && s.connection !== 'online';
  const model = modelOf(s, u, isNew ? 'new' : spaceId);

  useEffect(() => { setFiles([]); }, [spaceId, isNew]);
  useEffect(() => { if (autoFocus || u.composerTick) ref.current?.focus(); }, [u.composerTick, spaceId, isNew]);
  useLayoutEffect(() => {
    const t = ref.current; if (!t) return;
    t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 180) + 'px';
  }, [text]);

  const setText = (v) => (isNew ? act.setNewSpace({ text: v }) : act.setDraft(spaceId, v));
  const send = () => {
    if (!text.trim() && !files.length) return;
    if (s.connection !== 'online') {
      setUI({ blocked: 'composer' });
      if (isNew) act.startSpace(text, s.newSpace.name); else act.send(spaceId, text);
      if (s.connection === 'lost') act.reconnect();
      return;
    }
    setUI({ blocked: null });
    if (isNew) {
      const id = act.startSpace(text, s.newSpace.name);
      if (id && u.model.new) setUI((x) => ({ model: { ...x.model, [id]: x.model.new, new: undefined } }));
    } else { act.send(spaceId, text, files.map((f) => 'drop:' + f)); setFiles([]); }
  };
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  };
  const addFiles = (list) => setFiles((f) => [...f, ...[...list].map((x) => x.name)].slice(0, 6));

  return html`<div class="composer-wrap">
    ${isNew && html`<input class="name-field" aria-label="Name this space (optional)" placeholder="Name this space (optional)" value=${s.newSpace.name}
      onInput=${(e) => act.setNewSpace({ name: e.target.value })}
      onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); ref.current?.focus(); } }} />`}
    <div class=${`composer ${drag ? 'drag' : ''}`}
      onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); if (!isNew) addFiles(e.dataTransfer.files); }}>
      ${drag && html`<div class="drop-hint"><${Icon} name="plus" /> Drop to share with ${s.bot.name}</div>`}
      ${files.length > 0 && html`<div class="chips pending">${files.map((f, i) => html`<span class="chip"><${Icon} name="doc" size=${12} /><span>${f}</span>
        <button type="button" class="chip-x" aria-label=${`Remove ${f}`} onClick=${() => setFiles(files.filter((_, j) => j !== i))}><${Icon} name="xmark" size=${9} /></button></span>`)}</div>`}
      <textarea ref=${ref} rows="1" value=${text} aria-label=${`Message ${s.bot.name}`} placeholder=${`Message ${s.bot.name}`}
        onInput=${(e) => setText(e.target.value)} onKeyDown=${onKey}></textarea>
      <div class="cmp-bar">
        <button type="button" class="icon-btn add" aria-label="Add attachment" title="Add attachment" disabled=${isNew} onClick=${() => fileRef.current.click()}><${Icon} name="plus" size=${15} /></button>
        <input ref=${fileRef} type="file" multiple hidden onChange=${(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <${ModelChip} value=${model} options=${MODELS} onPick=${(m) => setUI((x) => ({ model: { ...x.model, [isNew ? 'new' : spaceId]: m } }))} />
        <span class="grow"></span>
        ${blocked && html`<span class="blocked" role="status"><${Spinner} size=${11} /> Reconnecting… not sent</span>`}
        ${working ? html`<button type="button" class="send-round stop" aria-label="Stop" title="Stop" onClick=${() => act.stop(spaceId)}><${Icon} name="stop" size=${12} /></button>`
          : html`<button type="button" class="send-round" onClick=${send} disabled=${!text.trim() && !files.length} aria-label="Send (↩ or ⌘↩)" title="Send  ↩ / ⌘↩"><${Icon} name="arrowUp" size=${15} /></button>`}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// The Space view

export function SpaceView({ s, act, isNew }) {
  const sp = isNew ? null : selectedSpace(s);
  const scroller = useRef();
  const msgs = sp ? s.conversations[sp.id] || [] : [];
  const lastText = msgs.at(-1)?.text?.length || 0;
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [sp?.id, msgs.length, lastText, isNew]);
  if (!sp && !isNew) return null;
  return html`<div class="conv" ref=${scroller}>
    <div class="conv-inner">
      ${isNew ? html`<${Fresh} s=${s} act=${act} />` : !msgs.length ? html`<${EmptyMain} s=${s} />` : html`<${Messages} s=${s} act=${act} sp=${sp} />`}
    </div>
  </div>
  <${Composer} s=${s} act=${act} spaceId=${isNew ? 'new' : sp.id} isNew=${isNew} />`;
}

// ---------------------------------------------------------------------------
// Details column: "In this space" (a wide window keeps open what the phone hides)

export function Details({ s, act, sp, overlay }) {
  const u = useUI();
  const files = spaceFiles(s, sp.id);
  const made = files.filter((f) => f.role === 'output');
  const shared = files.filter((f) => f.role !== 'output');
  const routines = s.brain.routines.filter((r) => r.space === sp.title);
  const row = (f) => html`<li><button type="button" class="d-file" onClick=${() => !f.dropped && act.preview(f.id)} aria-label=${`Open ${f.name}`}>
    <${Thumb} file=${f} size=${30} />
    <span class="d-text"><span class="d-name">${f.name}</span><span class="d-meta">${f.made}</span></span>
  </button></li>`;
  return html`<aside class=${`details ${overlay ? 'overlay' : ''}`} aria-label="In this space">
    <div class="d-scroll">
      <h2 class="d-title">In this space</h2>
      <section class="d-sec">
        <h3>Files <span class="count">${files.length || ''}</span></h3>
        ${!files.length && html`<p class="d-empty">Files ${s.bot.name} makes here, and files you share, collect here.</p>`}
        ${made.length > 0 && html`<h4>Made by ${s.bot.name}</h4><ul>${made.map(row)}</ul>`}
        ${shared.length > 0 && html`<h4>You shared</h4><ul>${shared.map(row)}</ul>`}
      </section>
      <section class="d-sec">
        <h3>Routines that post here</h3>
        ${routines.length ? html`<ul>${routines.map((r) => html`<li><button type="button" class="d-routine" onClick=${() => act.show('bot')}>
            <${Icon} name="clock" size=${14} />
            <span class="d-text"><span class="d-name">${r.name}</span><span class="d-meta">${r.schedule}</span></span>
            ${!r.enabled && html`<span class="tag">Off</span>`}
          </button></li>`)}</ul>`
          : html`<p class="d-empty">None yet. Ask ${s.bot.name} to do something here on a schedule.</p>`}
      </section>
      <section class="d-sec info">
        <h3>Space info</h3>
        <dl>
          <dt>Created</dt><dd>${CREATED[sp.id] || 'Today'}</dd>
          <dt>Model</dt><dd>${modelOf(s, u, sp.id)}</dd>
          <dt>Kind</dt><dd>${sp.main ? 'Main space' : sp.pinned ? 'Pinned space' : 'Space'}</dd>
        </dl>
      </section>
    </div>
  </aside>`;
}
