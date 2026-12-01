// PROTOTYPE ONLY. W6-D5 option (d): Pip-drawn Space icons, their drawing state, the (d) picker and the board.
// Loaded last by a-home-drawn.html, a-home-drawn-ipad.html and a-home-drawn-phone.html.
export const DRAWN_CSS = String.raw`
/* ---------- The tile: the same cell (a)'s glyph sits in; the monogram and the drawing share it and cross-fade ---------- */
.ic-drawn{overflow:hidden}
.ic-drawn>.dr-mono,.ic-drawn>.dr-svg{grid-area:1/1;transition:opacity .45s var(--one-ease)}
.dr-svg{display:block;width:var(--g);height:var(--g)}
.dr-svg svg{display:block;width:100%;height:100%;overflow:visible}
.ic-drawn .dr-mono{font:720 calc(var(--t) * .5)/1 var(--display);color:#fff;opacity:0}
body .ic-drawn .dr-mono{font-variation-settings:var(--rond-display)!important}
.ic-drawn:not(.is-ready)>.dr-mono{opacity:1}
.ic-drawn:not(.is-ready)>.dr-svg{opacity:0}
/* While Pip draws: a soft sheen passes over the monogram. A failed draw keeps the monogram, still. */
.ic-drawn.is-drawing::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  background:linear-gradient(110deg,transparent 36%,rgba(255,255,255,.5) 50%,transparent 64%) 50% 0/300% 100% no-repeat;animation:dr-sheen 1.5s ease-in-out infinite}
@keyframes dr-sheen{from{background-position:100% 0}to{background-position:0 0}}
/* Selected = filled body: CSS fill beats the root's fill="none"; parts that carry their own fill="none" stay outlined */
:is(.r4-item.on,.db-sel) .ic-drawn .dr-svg svg,:is(.nat-tab.on,.db-tab.on) .nat-dr .dr-svg svg{fill:currentColor}

/* ---------- The iPhone tab: a template image, the drawing bare or the monogram in a circle ---------- */
.nat-dr{position:relative;display:grid;place-items:center;width:var(--g);height:var(--g)}
.nat-dr>*{grid-area:1/1;transition:opacity .45s var(--one-ease)}
.nat-mono{display:block;width:100%;height:100%;opacity:0;overflow:visible}
.nat-dr:not(.is-ready)>.nat-mono{opacity:1}
.nat-dr:not(.is-ready)>.dr-svg{opacity:0}
.nat-mono text{font:760 12.5px/1 var(--display)}
body .nat-mono text{font-variation-settings:var(--rond-display)!important}
.nat-mono .mm-disc{display:none}
:is(.nat-tab.on,.db-tab.on) .nat-mono .mm-disc{display:inline}
:is(.nat-tab.on,.db-tab.on) .nat-mono :is(.mm-ring,.mm-ch){display:none}
.nat-dr.is-drawing>.nat-mono{animation:dr-pulse 1.1s ease-in-out infinite alternate}
@keyframes dr-pulse{to{opacity:.38}}

@media (prefers-reduced-motion: reduce){
  .ic-drawn.is-drawing::after{animation:none;background:rgba(255,255,255,.16)}
  .nat-dr.is-drawing>.nat-mono{animation:none;opacity:.6}
}

/* ---------- The (d) picker ---------- */
.pick.dr-pick{width:400px}
.pick.dr-pick:focus{outline:none}
.pick.dr-pick .pick-head{align-items:center}
.dr-head small{line-height:1.35}
.dr-busy{color:var(--accent);font-weight:650}
.dr-redraw{flex:none;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 13px 0 11px;border:0;border-radius:16px;background:var(--surface);color:var(--ink);font:650 13.5px/1 var(--body)}
.dr-redraw:hover:not(:disabled){background:var(--surface-2)}
.dr-redraw:disabled{opacity:.5}
.dr-describe{display:flex;gap:6px;margin:0 0 10px}
.dr-describe input{flex:1;min-width:0;height:34px;padding:0 12px;border:0;border-radius:12px;background:var(--surface);box-shadow:inset 0 0 0 1px var(--line-2);font-size:14px}
.dr-describe input::placeholder{color:var(--ink-3)}
.dr-describe input:focus-visible{outline:2.5px solid var(--accent);outline-offset:0}
.dr-describe button{height:34px;padding:0 14px;border:0;border-radius:12px;background:var(--accent);color:var(--on-accent);font:650 13.5px/1 var(--body)}
.dr-describe button:disabled{background:var(--surface);color:var(--ink-3)}
.dr-history{display:flex;gap:6px}
.dr-history button{display:flex;flex-direction:column;align-items:center;gap:5px;padding:7px 9px 6px;border:0;border-radius:12px;background:none}
.dr-history button:hover:not(:disabled){background:var(--surface)}
.dr-history button[aria-checked="true"]{background:var(--sel);box-shadow:inset 0 0 0 1.5px var(--peach-line)}
.dr-history small{font-size:11.5px;font-weight:600;color:var(--ink-2)}
.dr-instead{display:block;margin-top:12px;font-size:13.5px}
.pick-grid.dr-grid{margin-top:12px;max-height:176px}

/* ---------- The (d) board ---------- */
.board.db{padding:28px 40px 30px}
.db h1{font-size:26px}
.db .bd-sub{max-width:980px;font-size:14px}
.db-metrics{margin:8px 0 0;font-size:13px;color:var(--ink-2)}
.db-metrics b{color:var(--ink)}
.db-panels{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}
.db-panel{padding:12px 14px 8px;border-radius:20px;background:var(--paper);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line-2)}
.db-panel.db-light{background:color-mix(in srgb,var(--surface) 50%,var(--paper))}
.db-panel h2,.db-redraws h2{margin:0 0 2px}
.db-table{width:100%;border-collapse:collapse}
.db-table th{padding:2px 2px 6px;font:650 11.5px/1.15 var(--body);color:var(--ink-3);text-align:center;white-space:nowrap}
.db-table th small{display:block;font-weight:600}
.db-table tbody th{padding:0 8px 0 0;font:650 13px/1.2 var(--body);color:var(--ink);text-align:left}
.db-table td{height:46px;padding:0 2px;text-align:center;vertical-align:middle}
.db-table td>*{vertical-align:middle}
.db-table .db-a{padding-left:12px;border-left:1px solid var(--line-2)}
.db-lucide{display:inline-flex;align-items:center;gap:8px}
.db-sel{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:15px;background:var(--surface-2)}
.db-tab{display:inline-grid;place-items:center;width:42px;height:42px;border-radius:21px;color:var(--ink)}
.db-tab.on{background:color-mix(in srgb,var(--ink) 8%,transparent);color:var(--accent)}
.db-redraws{display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px 28px;margin-top:14px;padding:12px 14px;border-radius:20px;background:color-mix(in srgb,var(--surface) 50%,var(--paper));color:var(--ink);box-shadow:inset 0 0 0 1px var(--line-2)}
.db-redraws h2{flex-basis:100%}
.db-group h3{margin:0 0 8px;font:650 13px/1.2 var(--body)}
.db-cells{display:flex;gap:8px}
.db-cells figure{display:flex;flex-direction:column;align-items:center;gap:6px;margin:0;padding:8px 10px 7px;border-radius:14px;background:var(--paper)}
.db-trio{display:flex;align-items:center;gap:8px}
.db-cells figcaption{font-size:11.5px;font-weight:600;color:var(--ink-2)}
`;
