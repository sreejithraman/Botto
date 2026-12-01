// PROTOTYPE ONLY. Direction B local UI state (menus, toasts, panels) and small native-looking controls.
import { html, useState, useEffect, useRef, useLayoutEffect } from '../shared/core.js';
import { Icon } from './icons.js';

// ---------------------------------------------------------------------------
// Local UI store (things the fake BottoService does not own).

let ui = {
  menu: null, // { x, y, items, returnFocus }
  toast: null,
  log: false,
  details: {}, // spaceId -> bool override
  model: {}, // spaceId -> model name
  search: '',
  renaming: null, // spaceId being renamed inline in the sidebar
  archivedOpen: false,
  blocked: null, // 'composer' | messageId: where a blocked action was attempted offline
  composerTick: 0, // bump to focus the composer
  scrollAdvanced: 0,
  prevSelected: 'main',
};
const subs = new Set();
export function setUI(patch) {
  ui = { ...ui, ...(typeof patch === 'function' ? patch(ui) : patch) };
  subs.forEach((f) => f());
}
export function useUI() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return ui;
}
export const getUI = () => ui;
// The prototype switcher jumps between seeded steps; drop transient local UI when it does.
addEventListener('message', (e) => {
  if (e.data?.type === 'botto-proto-go') setUI({ menu: null, log: false, search: '', renaming: null, blocked: null, details: {}, toast: null });
});

let toastTimer = 0;
export function toast(text) {
  clearTimeout(toastTimer);
  setUI({ toast: text });
  toastTimer = setTimeout(() => setUI({ toast: null }), 2400);
}

/** Opens a native-looking pop-up menu below a control (or at the pointer for context menus). */
export function openMenu(target, items, at) {
  let x, y;
  if (at) { x = at.x; y = at.y; } else {
    const r = target.getBoundingClientRect();
    x = r.left; y = r.bottom + 4;
  }
  setUI({ menu: { x, y, items, returnFocus: target } });
}
export function closeMenu() {
  const m = ui.menu;
  setUI({ menu: null });
  m?.returnFocus?.focus?.();
}

export function Menu() {
  const u = useUI();
  const ref = useRef();
  const [pos, setPos] = useState(null);
  const m = u.menu;
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = Math.min(m.x, innerWidth - r.width - 8), y = m.y + r.height > innerHeight - 8 ? Math.max(8, m.y - r.height - 30) : m.y;
    setPos({ x: Math.max(8, x), y });
    ref.current.querySelector('[role=menuitem]:not([aria-disabled=true]),[role=menuitemradio]')?.focus();
  }, [m]);
  if (!m) return null;
  const pick = (it) => { if (it.disabled) return; closeMenu(); it.onPick?.(); };
  const onKey = (e) => {
    const all = [...ref.current.querySelectorAll('[role^=menuitem]:not([aria-disabled=true])')];
    const i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length]?.focus(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    if (e.key === 'Tab') { e.preventDefault(); closeMenu(); }
  };
  return html`<div class="menu-catch" onMouseDown=${(e) => { if (e.target === e.currentTarget) closeMenu(); }} onContextMenu=${(e) => { e.preventDefault(); closeMenu(); }}>
    <div class="menu" role="menu" ref=${ref} onKeyDown=${onKey} style=${pos ? `left:${pos.x}px;top:${pos.y}px` : `left:${m.x}px;top:${m.y}px;visibility:hidden`}>
      ${m.items.map((it, i) => it.sep ? html`<div class="menu-sep" role="separator" key=${'s' + i}></div>`
        : it.heading ? html`<div class="menu-head" key=${'h' + i}>${it.heading}</div>`
        : html`<button key=${it.label} type="button" class=${`menu-item ${it.danger ? 'danger' : ''}`} role=${it.checked !== undefined ? 'menuitemradio' : 'menuitem'} aria-checked=${it.checked !== undefined ? String(!!it.checked) : null} aria-disabled=${it.disabled ? 'true' : null} onClick=${() => pick(it)}>
            <span class="menu-check">${it.checked ? html`<${Icon} name="check" size=${12} />` : null}</span>
            <span class="menu-label">${it.label}</span>
            ${it.shortcut && html`<span class="menu-key">${it.shortcut}</span>`}
          </button>`)}
    </div>
  </div>`;
}

export function Toast() {
  const u = useUI();
  return html`<div class=${`toast ${u.toast ? 'on' : ''}`} role="status" aria-live="polite">${u.toast || ''}</div>`;
}

/** A Mac pop-up button: label + up/down chevrons, opens a checked menu. */
export function PopupButton({ value, options, onPick, label, small, className = '' }) {
  return html`<button type="button" class=${`popup ${small ? 'small' : ''} ${className}`} aria-haspopup="menu" aria-label=${label ? `${label}: ${value}` : null}
    onClick=${(e) => openMenu(e.currentTarget, options.map((o) => ({ label: o, checked: o === value, onPick: () => onPick(o) })))}>
    <span>${value}</span><${Icon} name="chevUpDown" size=${11} />
  </button>`;
}

export function Switch({ on, onToggle, label }) {
  return html`<button type="button" role="switch" aria-checked=${String(!!on)} aria-label=${label} class=${`switch ${on ? 'on' : ''}`} onClick=${onToggle}><i></i></button>`;
}

export function Spinner({ size = 12 }) {
  return html`<span class="spin" style=${`width:${size}px;height:${size}px`} aria-hidden="true"></span>`;
}

const KIND = { markdown: ['MD', 'Markdown document'], text: ['CSV', 'CSV table'], html: ['HTML', 'Web page'], pdf: ['PDF', 'PDF document'], image: ['PNG', 'Image'] };
export const kindName = (f) => (KIND[f.kind] || ['', 'File'])[1];
export const kindTag = (f) => (KIND[f.kind] || [f.name.split('.').pop()?.toUpperCase() || 'FILE'])[0];

/** A tiny Finder-style document thumbnail: folded page with a kind label, or the image itself. */
export function Thumb({ file, size = 30 }) {
  if (file.kind === 'image') return html`<span class="thumb img" style=${`--t:${size}px`}><img src=${file.src} alt="" /></span>`;
  return html`<span class=${`thumb doc k-${file.kind || 'other'}`} style=${`--t:${size}px`} aria-hidden="true">
    <i class="fold"></i><b>${kindTag(file)}</b>
  </span>`;
}

/** The one error pattern, drawn like mobile's InlineNotice: exclamationmark.circle, one sentence, one fix. */
export function Strip({ tone = 'amber', text, busy, primary, secondary }) {
  return html`<div class="notice-wrap"><div class=${`strip ${tone}`} role=${tone === 'red' ? 'alert' : 'status'}>
    ${busy ? html`<${Spinner} size=${14} />` : html`<${Icon} name="excCircle" size=${17} className="strip-ic" />`}
    <span class="strip-text">${text}</span>
    <span class="strip-acts">
      ${secondary && html`<button type="button" class="btn small" onClick=${secondary.onClick} disabled=${busy}>${secondary.label}</button>`}
      ${primary && html`<button type="button" class="btn small primary" onClick=${primary.onClick} disabled=${busy}>${primary.label}</button>`}
    </span>
  </div></div>`;
}

/** Mobile's quiet "Model ⌄" chip. */
export function ModelChip({ value, options, onPick }) {
  return html`<button type="button" class="model-chip" aria-haspopup="menu" aria-label=${`Model: ${value}`}
    onClick=${(e) => openMenu(e.currentTarget, [{ heading: 'Model for this space' }, ...options.map((o) => ({ label: o, checked: o === value, onPick: () => onPick(o) }))])}>
    <span>${value === 'Automatic' ? 'Model' : value}</span><${Icon} name="chevDown" size=${10} />
  </button>`;
}

const plain = (t) => t.replace(/\*\*|`|^#+\s*|^- /g, '');
/** A file drawn as a tiny page: its real first lines, or the picture itself (mobile ArtifactCard/T3Outputs). */
export function PageMini({ file }) {
  let inner;
  if (file.kind === 'image') inner = html`<img src=${file.src} alt="" />`;
  else if (file.kind === 'markdown') {
    const lines = file.body.split('\n').filter((l) => l.trim() && !/^\|\s*-/.test(l)).slice(0, 9);
    inner = html`<div class="pm-text">${lines.map((l, i) => /^#/.test(l) ? html`<b key=${i}>${plain(l)}</b>`
      : /^\|/.test(l) ? html`<span key=${i} class="pm-row">${l.split('|').slice(1, -1).map((c) => html`<i>${plain(c.trim())}</i>`)}</span>`
      : html`<span key=${i}>${plain(l)}</span>`)}</div>`;
  } else if (file.kind === 'text') {
    const rows = file.body.split('\n').slice(0, 7).map((r) => r.split(','));
    inner = html`<div class="pm-text pm-csv">${rows.map((r, i) => html`<span key=${i} class=${`pm-row ${i ? '' : 'h'}`}>${r.map((c) => html`<i>${c}</i>`)}</span>`)}</div>`;
  } else if (file.kind === 'html') {
    const title = (file.body.match(/<h1>([^<]*)<\/h1>/) || [])[1]?.replace(/&amp;/g, '&') || file.name;
    const colors = [...file.body.matchAll(/class="sw" style="background:(#[0-9a-f]{6})"/gi)].map((m) => m[1]);
    inner = html`<div class="pm-text pm-html"><b>${title}</b><span class="pm-sw">${colors.map((c) => html`<i style=${`background:${c}`}></i>`)}</span></div>`;
  } else if (file.kind === 'pdf') {
    inner = html`<div class="pm-text"><b>${file.pages[0]}</b>${[1, 2, 3, 4, 5].map((n) => html`<em key=${n}></em>`)}</div>`;
  } else inner = html`<div class="pm-text"><b>${file.name}</b>${[1, 2, 3].map((n) => html`<em key=${n}></em>`)}</div>`;
  return html`<span class=${`page-mini k-${file.kind || 'other'}`} aria-hidden="true">${inner}</span>`;
}
