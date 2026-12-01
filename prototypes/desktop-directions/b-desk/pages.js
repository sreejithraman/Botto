// PROTOTYPE ONLY. Direction B pages that open in the main column: the bot, Phone, Files, recovery,
// plus the Quick Look panel and the server-log sheet.
import { html, useState, useEffect, useLayoutEffect, useRef, Face, FaceShapes, FaceColors, FaceMaterials, FileBody, FakeQR, useCountdown, MODELS, allFiles, activityOf, FILES } from '../shared/core.js';
import { Icon } from './icons.js';
import { useUI, setUI, PopupButton, Switch, Spinner, Thumb, PageMini, kindName, toast } from './ui.js';
import { botStatusLine } from './sidebar.js';
import { spaceFiles } from './space.js';

function Group({ title, trailing, children, id }) {
  return html`<section class="grp" id=${id}>
    <div class="grp-h"><h2>${title}</h2>${trailing}</div>
    <div class="grp-box">${children}</div>
  </section>`;
}
const Row = ({ label, sub, children, icon, className = '' }) => html`<div class=${`f-row ${className}`}>
  ${icon && html`<span class="f-ic"><${Icon} name=${icon} size=${15} /></span>`}
  <div class="f-label"><span>${label}</span>${sub && html`<small>${sub}</small>`}</div>
  <div class="f-ctl">${children}</div>
</div>`;

// ---------------------------------------------------------------------------
// The bot's page (System Settings style)

function LookPopover({ s, act, onClose }) {
  const ref = useRef();
  useEffect(() => {
    ref.current?.querySelector('[aria-checked=true]')?.focus();
    const away = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest('.look-btn')) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', away); ref.current?.addEventListener('keydown', esc);
    return () => document.removeEventListener('mousedown', away);
  }, []);
  return html`<div class="popover look" ref=${ref} role="dialog" aria-label="Change look">
    <div class="pop-arrow"></div>
    <div class="look-prev"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${56} reaction=${s.reaction} reactionKey=${s.reactionKey} /></div>
    <h3>Shape</h3>
    <${FaceShapes} value=${s.bot.shape} color=${s.bot.color} size=${28} className="face-shapes compact" onPick=${(sh) => act.setLook(sh, s.bot.color)} />
    <h3>Color</h3>
    <${FaceColors} value=${s.bot.color} className="face-colors compact" onPick=${(c) => act.setLook(s.bot.shape, c)} />
    <h3>Finish</h3>
    <${FaceMaterials} value=${s.bot.material} className="face-materials" onPick=${(m) => act.setLook(s.bot.shape, s.bot.color, m)} />
  </div>`;
}

export function BotPage({ s, act }) {
  const u = useUI();
  const [look, setLook] = useState(false);
  const [override, setOverride] = useState('');
  const [memText, setMemText] = useState(false);
  const scroller = useRef();
  const b = s.brain;
  const n = s.bot.name;
  const save = b.saveState === 'saving' ? html`<span class="save"><${Spinner} size=${10} /> Saving…</span>` : b.saveState === 'saved' ? html`<span class="save"><${Icon} name="check" size=${11} /> Saved</span>` : null;
  useEffect(() => {
    if (!u.scrollAdvanced) return;
    scroller.current?.querySelector('#advanced')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [u.scrollAdvanced]);
  const memories = b.memory.split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
  const forget = (i) => act.editBrain('memory', memories.filter((_, j) => j !== i).map((m) => `- ${m}`).join('\n'));
  const made = allFiles(s).filter((f) => f.role === 'output');
  const status = botStatusLine(s);
  return html`<div class="page" ref=${scroller}>
    <div class="page-inner">
      <div class="bot-head">
        <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${76} activity=${activityOf(s)} reaction=${s.reaction} reactionKey=${s.reactionKey} label=${`${n}’s face`} />
        <div class="bot-id">
          <input class="bot-name" aria-label="Name" value=${n} onInput=${(e) => act.rename_bot(e.target.value)} onBlur=${(e) => { if (!e.target.value.trim()) act.rename_bot('Pip'); }} />
          <span class=${`bot-status ${status?.tone || ''}`}>${status ? status.text : 'Ready on this Mac'}</span>
          <div class="look-anchor">
            <button type="button" class="btn small look-btn" aria-expanded=${String(look)} onClick=${() => setLook(!look)}>Change look</button>
            ${look && html`<${LookPopover} s=${s} act=${act} onClose=${() => setLook(false)} />`}
          </div>
        </div>
      </div>

      <${Group} title="Personality" trailing=${save}>
        <textarea class="f-area" rows="4" aria-label="Personality" value=${b.personality} onInput=${(e) => act.editBrain('personality', e.target.value)}></textarea>
        <p class="f-note">How ${n} talks and what it cares about. Applies in every space.</p>
      </${Group}>

      <${Group} title=${`What ${n} remembers`} trailing=${html`<button type="button" class="link small" onClick=${() => setMemText(!memText)}>${memText ? 'Show as list' : 'Edit as text'}</button>`}>
        ${memText ? html`<textarea class="f-area" rows="5" aria-label=${`What ${n} remembers`} value=${b.memory} onInput=${(e) => act.editBrain('memory', e.target.value)}></textarea>`
          : memories.length ? memories.map((m, i) => html`<div class="f-row mem" key=${m}>
              <div class="f-label"><span>${m}</span></div>
              <button type="button" class="btn small quiet" onClick=${() => forget(i)} aria-label=${`Forget: ${m}`}>Forget</button>
            </div>`)
          : html`<p class="f-empty">Nothing yet. ${n} adds to this as you talk.</p>`}
      </${Group}>

      <${Group} title="Routines">
        <div class="rt-head" aria-hidden="true"><span>Routine</span><span>When</span><span>Posts in</span><span></span></div>
        ${b.routines.map((r) => html`<div class=${`rt-row ${r.enabled ? '' : 'off'}`}>
          <span class="rt-name">${r.name}</span><span>${r.schedule}</span>
          <button type="button" class="link" onClick=${() => { const sp = s.spaces.find((x) => x.title === r.space); if (sp) act.open(sp.id); }}>${r.space}</button>
          <${Switch} on=${r.enabled} label=${`${r.name} on`} onToggle=${() => act.toggleRoutine(r.id)} />
        </div>`)}
      </${Group}>

      <${Group} title="Skills" trailing=${html`<span class="count">${b.skills.length}</span>`}>
        ${b.skills.map((k) => html`<${Row} icon="sparkle" label=${k.name} sub=${k.detail}></${Row}>`)}
      </${Group}>

      <${Group} title=${`Made by ${n}`} trailing=${made.length > 0 && html`<button type="button" class="link small" onClick=${() => act.show('files')}>See all</button>`}>
        ${made.length ? html`<div class="shelf">${made.slice(0, 4).map((f) => html`<button type="button" class="file-card" onClick=${() => act.preview(f.id)} aria-label=${`Open ${f.name}`}>
            <span class="fc-page"><${PageMini} file=${f} /></span>
            <span class="fc-text"><span class="fc-name">${f.name}</span><span class="fc-meta">${f.made.split(' · ')[1] || kindName(f)}</span></span>
          </button>`)}</div>`
          : html`<p class="f-empty">Files ${n} makes show up here.</p>`}
      </${Group}>

      <${Group} title="Advanced" id="advanced">
        <${Row} icon="cpu" label="Default model" sub="New spaces start with this. Each space can pick its own.">
          <${PopupButton} value=${b.defaultModel} options=${MODELS} label="Default model" onPick=${(m) => act.setDefaultModel(m)} />
        </${Row}>
        <${Row} icon="folder" label=${`${n}’s folder`} sub=${`~/Library/Application Support/Botto/${n}`}>
          <button type="button" class="btn small" onClick=${() => toast('Prototype: would show the folder in Finder')}>Show in Finder</button>
        </${Row}>
        <${Row} icon="network" label="Engine" sub=${s.engine === 'ready' ? 'Running on this Mac · port 3774' : s.engine === 'starting' ? 'Starting…' : 'Not running · port 3774'}>
          <button type="button" class="btn small" onClick=${() => setUI({ log: true })}>Server Log…</button>
          <button type="button" class="btn small" disabled=${s.engine === 'starting'} onClick=${() => act.retryEngine()}>Restart</button>
        </${Row}>
        <${Row} icon="terminal" label="Executable override" sub="Leave empty to use the engine bundled with Botto.">
          <input class="f-field mono" aria-label="Executable override" placeholder="Bundled" value=${override} onInput=${(e) => setOverride(e.target.value)} />
        </${Row}>
      </${Group}>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Phone (pairing)

export function PhonePage({ s, act }) {
  const p = s.pairing;
  const left = useCountdown(p.expiresAt);
  const expired = left === '0:00';
  return html`<div class="page">
    <div class="page-inner wide">
      <p class="page-lede">Open Botto on your iPhone and scan this code. Your phone talks straight to your Mac over Wi-Fi, Tailscale, or your own tunnel. No account needed.</p>
      <div class="pair">
        <section class="pair-code" aria-label="Pairing code">
          <div class=${`qr-wrap ${expired ? 'expired' : ''}`}><${FakeQR} size=${176} seed=${Math.floor(p.expiresAt / 1000) % 97} />${expired && html`<span class="qr-x">Expired</span>`}</div>
          <p class="qr-cap">Scan in Botto on your iPhone</p>
          <p class="qr-sub">${expired ? 'This code expired.' : html`Expires in <span class="tnum">${left}</span> · works once`}</p>
          <div class="btn-row">
            <button type="button" class=${`btn ${expired ? 'primary' : ''}`} onClick=${() => act.freshLink()}>New Code</button>
            <button type="button" class="btn" onClick=${() => toast('Pairing link copied')} disabled=${expired}><${Icon} name="copy" size=${12} /> Copy Link</button>
          </div>
          <button type="button" class="proto-btn" onClick=${() => act.phonePaired()}>Simulate scan (prototype)</button>
        </section>
        <div class="pair-side">
          <${Group} title="Routes in the code">
            ${p.routes.map((r) => html`<${Row} icon=${r.name === 'Home network' ? 'wifi' : r.name === 'Tailscale' ? 'network' : 'lock'} label=${r.name} sub=${r.origin || r.why}>
              ${r.ok ? html`<span class="ok"><${Icon} name="check" size=${12} /> In the code</span>`
                : html`<span class="muted">Not set up</span><button type="button" class="btn small" onClick=${() => toast('Prototype: would open tunnel setup')}>Add…</button>`}
            </${Row}>`)}
          </${Group}>
          <${Group} title="Notifications">
            <${Row} icon="bell" label="Notification code" sub="Lets your iPhone get alerts when ${s.bot.name} needs you. Needs a notification relay first.">
              <button type="button" class="btn small" disabled>Copy Code</button>
            </${Row}>
          </${Group}>
          <${Group} title="Paired devices">
            ${p.paired.length ? p.paired.map((d) => html`<${Row} icon="iphone" label=${d.name} sub=${d.since}><span class="ok"><${Icon} name="check" size=${12} /> Paired</span></${Row}>`)
              : html`<p class="f-empty">No phones yet. When you scan the code, your iPhone shows up here.</p>`}
          </${Group}>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Files (every output and reference across Spaces)

export function FilesPage({ s, act, filter, setFilter }) {
  const n = s.bot.name;
  const all = allFiles(s).filter((f) => filter === 'all' || (filter === 'made' ? f.role === 'output' : f.role !== 'output'));
  const spaceOf = (f) => s.spaces.find((x) => x.id === f.space);
  return html`<div class="page files-page">
    <div class="ftable" role="table" aria-label="Files">
      <div class="fr fh" role="row"><span role="columnheader">Name</span><span role="columnheader">Space</span><span role="columnheader">From</span><span role="columnheader">Kind</span><span role="columnheader" class="r">Size</span></div>
      ${all.map((f) => html`<button type="button" class="fr" role="row" onClick=${() => act.preview(f.id)} aria-label=${`Preview ${f.name}`}>
        <span class="fn" role="cell"><${Thumb} file=${f} size=${18} /> ${f.name}</span>
        <span role="cell">${spaceOf(f)?.title || '—'}</span>
        <span role="cell" class="muted">${f.made}</span>
        <span role="cell" class="muted">${kindName(f)}</span>
        <span role="cell" class="muted r tnum">${f.size}</span>
      </button>`)}
      ${!all.length && html`<p class="f-empty pad">Nothing here yet.</p>`}
    </div>
    <p class="files-foot">${all.length} file${all.length === 1 ? '' : 's'} · Files ${n} makes and files you share, from every Space</p>
  </div>`;
}

export function FilesFilter({ filter, setFilter, botName }) {
  const opts = [['all', 'All'], ['made', `Made by ${botName}`], ['shared', 'You shared']];
  return html`<div class="seg-ctl" role="radiogroup" aria-label="Show">
    ${opts.map(([id, l]) => html`<button type="button" role="radio" aria-checked=${String(filter === id)} class=${filter === id ? 'on' : ''} onClick=${() => setFilter(id)}>${l}</button>`)}
  </div>`;
}

// ---------------------------------------------------------------------------
// Recovery (the engine could not start). The fix lives in the strip above.

export function Recovery({ s, act }) {
  const starting = s.engine === 'starting';
  return html`<div class="recovery">
    <${Face} shape=${s.bot.shape} color=${s.bot.color} size=${56} activity=${starting ? 'thinking' : 'error'} />
    <h2>${starting ? `Starting ${s.bot.name}…` : `${s.bot.name} couldn’t start`}</h2>
    <p>${starting ? 'This usually takes a few seconds.' : s.engineReason || 'Something stopped it from starting.'}</p>
    ${!starting && html`<ul class="rec-tips">
      <li>Quit the other app, then choose <b>Try Again</b> above.</li>
      <li>Or give ${s.bot.name} a different port in <button type="button" class="link" onClick=${() => { act.show('bot'); setUI((x) => ({ scrollAdvanced: x.scrollAdvanced + 1 })); }}>Advanced</button>.</li>
      <li>Your spaces and files are safe; they’ll be back once ${s.bot.name} is running.</li>
    </ul>`}
  </div>`;
}

// ---------------------------------------------------------------------------
// Quick Look panel

export function QuickLook({ s, act }) {
  const f = FILES[s.preview];
  const ref = useRef();
  const siblings = f ? spaceFiles(s, f.space).filter((x) => FILES[x.id]) : [];
  const idx = siblings.findIndex((x) => x.id === f?.id);
  useLayoutEffect(() => { if (f) ref.current?.focus(); }, [!!f]);
  if (!f) return null;
  const onKey = (e) => {
    if (e.target.tagName === 'BUTTON' && e.key === ' ') return;
    if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); act.closePreview(); }
    if (e.key === 'ArrowRight' && siblings.length > 1) { e.preventDefault(); act.preview(siblings[(idx + 1) % siblings.length].id); }
    if (e.key === 'ArrowLeft' && siblings.length > 1) { e.preventDefault(); act.preview(siblings[(idx - 1 + siblings.length) % siblings.length].id); }
  };
  const app = { markdown: 'TextEdit', text: 'Numbers', html: 'Safari', pdf: 'Preview', image: 'Preview' }[f.kind] || 'Preview';
  const space = s.spaces.find((x) => x.id === f.space);
  return html`<div class="ql-scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) act.closePreview(); }}>
    <div class="ql" role="dialog" aria-modal="true" aria-label=${`Quick Look: ${f.name}`} tabindex="-1" ref=${ref} onKeyDown=${onKey}>
      <div class="ql-bar">
        <button type="button" class="ql-close" aria-label="Close (Esc)" onClick=${() => act.closePreview()}><${Icon} name="xmark" size=${11} /></button>
        <div class="ql-title"><b>${f.name}</b><span>${kindName(f)} · ${f.size} · ${f.made}${space ? ` · ${space.title}` : ''}</span></div>
        <div class="ql-acts">
          <button type="button" class="btn small" onClick=${() => toast(`Prototype: would open in ${app}`)}>Open with ${app}</button>
          <button type="button" class="icon-btn" aria-label="Show in Finder" title="Show in Finder" onClick=${() => toast('Prototype: would show in Finder')}><${Icon} name="finder" /></button>
          <button type="button" class="icon-btn" aria-label="Share" title="Share" onClick=${() => toast('Prototype: would open the Share menu')}><${Icon} name="share" /></button>
        </div>
      </div>
      <div class=${`ql-body k-${f.kind}`}><${FileBody} file=${f} /></div>
      <div class="ql-foot">
        ${f.kind === 'html' ? html`<span class="iso"><${Icon} name="shield" size=${12} /> Runs isolated and offline — no network, no access to your Mac.</span>` : html`<span></span>`}
        ${siblings.length > 1 && html`<span class="ql-nav"><span class="tnum">${idx + 1} of ${siblings.length}</span> · ← → to browse · Esc to close</span>`}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Server log sheet

const LOG = (s) => [
  '09:20:14.201  botto  starting engine (bundled) on 127.0.0.1:3774',
  '09:20:14.388  engine  loading workspace ~/Library/Application Support/Botto/' + s.bot.name,
  ...(s.engine === 'failed' ? [
    '09:20:14.402  engine  error: listen EADDRINUSE: address already in use 127.0.0.1:3774',
    '09:20:14.403  botto  engine exited (code 1) before it was ready',
    '09:20:14.403  botto  another process holds port 3774 (pid 4182, "node")',
  ] : [
    '09:20:14.902  engine  listening on 127.0.0.1:3774',
    '09:20:15.010  engine  provider claude: ready',
    '09:20:15.011  botto  ready',
    '09:41:02.554  engine  space kitchen: turn started',
    '09:41:06.871  engine  space kitchen: turn finished (4.3s)',
  ]),
];

export function LogSheet({ s }) {
  const ref = useRef();
  const close = () => setUI({ log: false });
  useLayoutEffect(() => {
    ref.current?.querySelector('.btn.primary')?.focus();
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    addEventListener('keydown', esc, true);
    return () => removeEventListener('keydown', esc, true);
  }, []);
  return html`<div class="sheet-scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) close(); }}>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Server log" ref=${ref}>
      <h2>Server Log</h2>
      <p class="sheet-sub">What ${s.bot.name}’s engine wrote most recently. Useful when something won’t start.</p>
      <pre class="log">${LOG(s).join('\n')}</pre>
      <div class="btn-row end">
        <button type="button" class="btn" onClick=${() => toast('Log copied')}>Copy</button>
        <button type="button" class="btn primary" onClick=${close}>Done</button>
      </div>
    </div>
  </div>`;
}
