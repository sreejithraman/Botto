// PROTOTYPE ONLY. Direction B sidebar: mobile's Spaces drawer, kept open as a source list, with Files
// and Phone promoted into it and the bot in the footer (as on the phone).
import { html, useRef, useEffect, Face, shelf, allFiles, activityOf } from '../shared/core.js';
import { Icon } from './icons.js';
import { useUI, setUI, openMenu, Thumb } from './ui.js';

/** Mobile's compact time: "now", a clock time, "Yesterday", a date. */
export const compactTime = (t) => (t === 'Now' ? 'now' : t);

/** One live line about the bot, or null when there is nothing to say. */
export function botStatusLine(s) {
  if (s.engine === 'failed') return { tone: 'red', text: 'Couldn’t start' };
  if (s.engine === 'starting') return { tone: 'quiet', text: 'Starting…' };
  if (s.connection === 'reconnecting') return { tone: 'quiet', text: 'Reconnecting…' };
  if (s.connection === 'lost') return { tone: 'quiet', text: 'Connection lost' };
  const n = shelf(s).needsYou.length;
  if (n) return { tone: 'action', text: `Needs you in ${n} space${n > 1 ? 's' : ''}` };
  return null;
}

function spaceMenu(s, act, sp) {
  if (sp.archived) return [
    { label: 'Open', onPick: () => act.open(sp.id) },
    { sep: true },
    { label: 'Unarchive', onPick: () => act.archive(sp.id) },
  ];
  return [
    ...(sp.main ? [] : [{ label: sp.pinned ? 'Unpin' : 'Pin', onPick: () => act.pin(sp.id) }]),
    { label: 'Rename…', onPick: () => setUI({ renaming: sp.id }) },
    { label: 'Mark as Read', disabled: !sp.unread, onPick: () => act.markRead(sp.id) },
    ...(sp.main ? [] : [{ sep: true }, { label: 'Archive', onPick: () => act.archive(sp.id) }]),
  ];
}

export function Working({ label = 'Working' }) {
  return html`<span class="working">${label}<span class="wdots" aria-hidden="true"><i></i><i></i><i></i></span></span>`;
}

function RowRename({ sp, act }) {
  const ref = useRef();
  const finished = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const done = (commit) => {
    if (finished.current) return;
    finished.current = true;
    if (commit && ref.current) act.rename(sp.id, ref.current.value);
    setUI({ renaming: null });
  };
  return html`<input class="row-rename" ref=${ref} aria-label="Space name" value=${sp.title}
    onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } }}
    onBlur=${() => done(true)} />`;
}

function SpaceRow({ s, act, sp, selected }) {
  const u = useUI();
  const working = sp.status === 'working';
  const pv = (sp.preview || '').replace(/\*\*|`/g, '');
  const main = sp.main && !sp.archived;
  const detail = sp.needsYou ? html`<span class="row-sub need"><${Icon} name="qbubble" size=${12} /><span>Waiting on you: ${pv}</span></span>`
    : working ? html`<span class="row-sub"><${Working} /></span>`
    : html`<span class="row-sub">${pv || 'No messages yet'}</span>`;
  const trailing = sp.unread && !sp.needsYou && !selected ? html`<span class="dot-unread" aria-label="Unread"></span>`
    : working ? null : html`<span class="row-time">${compactTime(sp.updated)}</span>`;
  const ctx = (e) => { e.preventDefault(); openMenu(e.currentTarget, spaceMenu(s, act, sp), { x: e.clientX, y: e.clientY }); };
  const keyCtx = (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(e.currentTarget, spaceMenu(s, act, sp)); }
  };
  const face = html`<span class="row-face"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${26} still activity=${sp.needsYou ? 'waiting' : 'idle'} /></span>`;
  if (u.renaming === sp.id) {
    return html`<li class="row space sel editing">${main && face}<span class="row-main"><${RowRename} sp=${sp} act=${act} /></span></li>`;
  }
  return html`<li class="row-li">
    <button type="button" class=${`row space ${main ? 'is-main' : ''} ${selected ? 'sel' : ''} ${sp.needsYou ? 'need' : ''} ${sp.unread ? 'unread' : ''} ${sp.archived ? 'archived' : ''}`} data-row
      aria-current=${selected ? 'page' : null} onClick=${() => act.open(sp.id)} onContextMenu=${ctx} onKeyDown=${keyCtx}
      aria-label=${`${sp.title}${sp.needsYou ? ', needs you' : sp.unread ? ', unread' : ''}${working ? ', working' : ''}`}>
      ${main && face}
      <span class="row-main">
        <span class="row-top"><span class="row-title">${sp.title}</span>${sp.pinned && !sp.archived && html`<${Icon} name="pin" size=${10} className="row-pin" label="Pinned" />`}${trailing}</span>
        <span class="row-bot">${detail}</span>
      </span>
    </button>
  </li>`;
}

function Section({ title, children }) {
  return html`<div class="sb-sec">
    ${title && html`<div class="sb-head"><h2>${title}</h2></div>`}
    <ul class="sb-list" role="list">${children}</ul>
  </div>`;
}

function matches(s, q) {
  const n = q.toLowerCase();
  const spaces = s.spaces.filter((sp) => sp.title.toLowerCase().includes(n) || (sp.preview || '').toLowerCase().includes(n)
    || (s.conversations[sp.id] || []).some((m) => (m.text || '').toLowerCase().includes(n)));
  const files = allFiles(s).filter((f) => f.name.toLowerCase().includes(n));
  return { spaces, files };
}

export function Sidebar({ s, act, view }) {
  const u = useUI();
  const sh = shelf(s);
  const searchRef = useRef();
  const listRef = useRef();
  const dim = s.engine === 'failed';
  const sel = (id) => view === 'space' && s.selected === id;
  const files = allFiles(s);
  const paired = s.pairing.paired[0];
  const status = botStatusLine(s);
  const activity = activityOf(s);

  useEffect(() => {
    const f = () => { searchRef.current?.focus(); searchRef.current?.select(); };
    addEventListener('desk-search', f); return () => removeEventListener('desk-search', f);
  }, []);

  // ↑/↓ move between rows like a source list.
  const onListKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.target.tagName === 'INPUT') return;
    const rows = [...listRef.current.querySelectorAll('[data-row]')];
    const i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1)];
    next.focus(); next.click();
  };

  const q = u.search.trim();
  const found = q ? matches(s, q) : null;

  return html`<nav class=${`sidebar ${dim ? 'dim' : ''}`} aria-label="Spaces">
    <div class="sb-top"><div class="lights" aria-hidden="true"><i></i><i></i><i></i></div></div>
    <label class="search">
      <${Icon} name="search" size=${13} />
      <input ref=${searchRef} type="search" placeholder="Search spaces and files" aria-label="Search spaces and files" value=${u.search}
        onInput=${(e) => setUI({ search: e.target.value })}
        onKeyDown=${(e) => { if (e.key === 'Escape') { e.stopPropagation(); setUI({ search: '' }); e.target.blur(); } }} />
      ${!u.search && html`<kbd>⌘F</kbd>`}
    </label>
    <button type="button" class=${`new-space ${view === 'new' ? 'sel' : ''}`} onClick=${() => { act.newSpacePage(); setUI((x) => ({ composerTick: x.composerTick + 1 })); }} inert=${dim ? true : null}>
      <${Icon} name="compose" size=${15} /><span>New space</span><kbd>⌘N</kbd>
    </button>

    <div class="sb-scroll" ref=${listRef} onKeyDown=${onListKey} inert=${dim ? true : null}>
      ${found ? html`
        <${Section} title=${found.spaces.length ? 'Spaces' : `Nothing matches “${q}”.`}>
          ${found.spaces.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} selected=${sel(sp.id)} />`)}
        </${Section}>
        ${found.files.length > 0 && html`<${Section} title="Files">
          ${found.files.map((f) => html`<li class="row-li" key=${f.id}><button type="button" class="row file" data-row onClick=${() => { act.open(f.space); act.preview(f.id); }}>
            <span class="row-lead"><${Thumb} file=${f} size=${20} /></span>
            <span class="row-main"><span class="row-top"><span class="row-title">${f.name}</span></span>
            <span class="row-bot"><span class="row-sub">${s.spaces.find((x) => x.id === f.space)?.title} · ${f.made.split(' · ')[0]}</span></span></span>
          </button></li>`)}
        </${Section}>`}
      ` : html`
        <${Section}>
          ${view === 'new' && html`<li class="row-li"><div class="row space sel new-row"><span class="row-main">
            <span class="row-top"><span class="row-title">${s.newSpace.name.trim() || 'New space'}</span></span>
            <span class="row-bot"><span class="row-sub">Starts with your first message</span></span></span></div></li>`}
          ${sh.main && html`<${SpaceRow} s=${s} act=${act} sp=${sh.main} selected=${sel(sh.main.id)} />`}
        </${Section}>
        ${sh.pinned.length > 0 && html`<${Section} title="Pinned">
          ${sh.pinned.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} selected=${sel(sp.id)} />`)}
        </${Section}>`}
        ${sh.others.length > 0 && html`<${Section} title="Spaces">
          ${sh.others.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} selected=${sel(sp.id)} />`)}
        </${Section}>`}
        ${!sh.others.length && !sh.pinned.length && html`<p class="sb-empty">Start a space for a trip, a project, anything that deserves its own place.</p>`}
        ${sh.archived.length > 0 && html`<div class="sb-sec archived-sec">
          <button type="button" class="disclose" aria-expanded=${String(u.archivedOpen)} onClick=${() => setUI({ archivedOpen: !u.archivedOpen })}>
            ${u.archivedOpen ? 'Hide archived' : 'Archived'} <span class="count">${sh.archived.length}</span><${Icon} name=${u.archivedOpen ? 'chevUp' : 'chevDown'} size=${9} />
          </button>
          ${u.archivedOpen && html`<ul class="sb-list" role="list">${sh.archived.map((sp) => html`<${SpaceRow} key=${sp.id} s=${s} act=${act} sp=${sp} selected=${sel(sp.id)} />`)}</ul>`}
        </div>`}
      `}
    </div>

    <div class="sb-bottom">
      <button type="button" class=${`row place ${view === 'files' ? 'sel' : ''}`} onClick=${() => act.show('files')} inert=${dim ? true : null}>
        <span class="row-lead"><${Icon} name="folder" /></span><span class="row-title">Files</span><span class="row-trail">${files.length}</span>
      </button>
      <button type="button" class=${`row place ${view === 'pair' ? 'sel' : ''}`} onClick=${() => act.show('pair')} inert=${dim ? true : null}>
        <span class="row-lead"><${Icon} name="iphone" /></span><span class="row-title">Phone</span><span class="row-trail">${paired ? 'iPhone' : 'Not paired'}</span>
      </button>
      <div class="bot-foot">
        <button type="button" class=${`bot-row ${view === 'bot' ? 'sel' : ''}`} onClick=${() => act.show('bot')}
          aria-label=${`${s.bot.name}’s page. ${status ? status.text : 'Personality, memory, routines'}`}>
          <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${32} activity=${activity} reaction=${s.reaction} reactionKey=${s.reactionKey} />
          <span class="bot-text"><b>${s.bot.name}</b>
            <span class=${`bot-sub ${status ? status.tone : ''}`}>${status ? status.text : 'Personality, memory, routines'}</span></span>
        </button>
        <button type="button" class="icon-btn" aria-label="Settings (⌘,)" title="Settings  ⌘," onClick=${() => { act.show('bot'); setUI((x) => ({ scrollAdvanced: x.scrollAdvanced + 1 })); }}><${Icon} name="gear" /></button>
      </div>
    </div>
  </nav>`;
}
