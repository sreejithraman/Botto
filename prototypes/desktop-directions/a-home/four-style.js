// PROTOTYPE ONLY. A·4 (W6-D4): the Mac floating rail and sidebar, the iPad rail, the iPhone tab bar, Space icons and the boards.
// Loaded after ONE_CSS by the five A·4 pages; ONE_CSS's Allo rules stay last in effect because nothing here sets fonts' axes.
export const FOUR_CSS = String.raw`
/* ---------- Space icons ---------- */
.ic{position:relative;flex:none;display:inline-grid;place-items:center;width:var(--t);height:var(--t)}
.ic-tile{border-radius:calc(var(--t) * .3);background:var(--c,var(--surface-2));color:#fff;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.12)}
.ic-tile svg{display:block}
.ic-emoji{background:color-mix(in srgb,var(--surface-2) 80%,var(--raised));font-size:calc(var(--t) * .7);line-height:1;box-shadow:inset 0 0 0 1px var(--line-2)}
.ic-tile.more{background:var(--surface-2);color:var(--ink-2)}
.ic-face>*{flex:none}
.four-lead{background:none}
.four-lead.ring{box-shadow:none}
.four-lead.ring::after{content:"";position:absolute;inset:0;border-radius:calc(var(--lead) * .34);box-shadow:inset 0 0 0 2px var(--accent)}
.four-lead.ring.is-face::after{border-radius:50%}
/* The Space's icon tied to the bot: a badge at the face's lower right */
.four-badge{position:absolute;z-index:2;left:calc(50% + 15px);top:21px;display:grid;place-items:center;padding:2.5px;border-radius:10px;background:var(--paper);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.phone .four-badge{left:calc(50% + 12px);top:14px}

/* ---------- Mac: floating rail, sidebar that slides in beside it ---------- */
.win.sw-four{display:block;--sbw:272px;--rail-x:12px}
.four-lights{position:absolute;z-index:16;top:17px;left:20px}
.four-side{position:absolute;z-index:12;top:0;bottom:0;left:0;width:var(--sbw);transform:translate3d(-100%,0,0);visibility:hidden;transition:transform .32s var(--one-ease),visibility 0s linear .32s}
.side-open .four-side{transform:none;visibility:visible;transition:transform .32s var(--one-ease)}
.four-pane{position:absolute;top:0;right:0;bottom:0;left:0;transition:left .32s var(--one-ease)}
.side-open .four-pane{left:var(--sbw)}
.sw-four .room-scroll{padding-top:132px}
.sw-four .room .drawer,.sw-four .drawer{top:60px}
.sw-four .one-home-pane{padding-top:34px}
.sw-four.dragging,.sw-four.dragging *{user-select:none;-webkit-user-select:none;cursor:grabbing!important}

.r4{position:absolute;z-index:14;top:50px;left:var(--rail-x);display:flex;flex-direction:column;align-items:center;gap:4px;width:56px;padding:6px;border-radius:28px;
  background:color-mix(in srgb,var(--raised) 86%,transparent);-webkit-backdrop-filter:blur(18px) saturate(1.2);backdrop-filter:blur(18px) saturate(1.2);box-shadow:var(--sh-2);transition:left .32s var(--one-ease)}
.side-open .r4{left:calc(var(--sbw) + var(--rail-x))}
.r4-side{display:grid;place-items:center;width:44px;height:40px;padding:0;border:0;border-radius:14px;background:transparent;color:var(--ink-2)}
.r4-side:hover,.r4-side.on{background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}
.r4-sep{display:block;width:24px;height:1px;margin:1px 0 3px;background:var(--line)}
.r4-item{position:relative;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:15px;background:transparent;transition:background .15s}
.r4-item:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.r4-item.on{background:var(--surface-2)}
.r4-item.on::before{content:"";position:absolute;left:-6px;top:12px;bottom:12px;width:3px;border-radius:0 3px 3px 0;background:var(--ink)}
.r4-item:focus-visible,.r4-side:focus-visible{outline:2.5px solid var(--accent);outline-offset:1px}
.r4-icon{display:grid;place-items:center;pointer-events:none}
.r4-dot{position:absolute;top:2px;right:2px;width:11px;height:11px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--raised)}
.r4-tip{position:absolute;z-index:30;left:calc(100% + 14px);top:50%;transform:translate3d(-4px,-50%,0);display:flex;align-items:center;gap:8px;padding:7px 9px 7px 12px;border-radius:11px;background:var(--ink);color:var(--paper);font:600 13px/1 var(--body);white-space:nowrap;box-shadow:var(--sh-2);opacity:0;pointer-events:none;transition:opacity .12s,transform .12s var(--one-ease)}
.r4-tip span{font-weight:600;opacity:.7}.r4-tip span.w{opacity:1;color:color-mix(in srgb,var(--accent) 60%,var(--paper))}
.r4-tip kbd{background:color-mix(in srgb,var(--paper) 16%,transparent);color:var(--paper);box-shadow:none}
.r4-item:hover .r4-tip,.r4-item:focus-visible .r4-tip{opacity:1;transform:translate3d(0,-50%,0)}
.dragging .r4-tip{display:none}
.r4-slot{display:block;flex:none;width:44px;height:44px;border-radius:15px;box-shadow:inset 0 0 0 2px var(--accent);background:color-mix(in srgb,var(--accent) 10%,transparent);animation:r4-slot .2s var(--one-ease)}
@keyframes r4-slot{from{height:0;opacity:0}}
.r4.dropping{box-shadow:var(--sh-2),0 0 0 2px var(--peach-line)}
.drag-ghost{position:fixed;z-index:70;display:flex;align-items:center;gap:9px;height:44px;padding:0 14px 0 8px;border-radius:14px;background:var(--raised);box-shadow:var(--sh-3);font:650 14px/1 var(--body);color:var(--ink);white-space:nowrap;pointer-events:none;transform:rotate(-2deg)}
.drag-ghost span{font-size:12px;color:var(--accent)}
/* Find-or-start: the whole name, and where its icon came from */
.sw-four .one-create .one-t{white-space:normal;line-height:1.2}
.sw-four .one-create{height:auto;min-height:40px;padding-top:7px;padding-bottom:7px}
.four-note{display:block;margin-top:2px;font-size:11.5px;font-weight:600;color:var(--ink-2)}
.phone .four-note{font-size:12.5px}
.four-card-icon{background:none!important}
.four-card-icon.ring{box-shadow:none}
/* The sidebar: same parts as A·3, with a gap at the top for the lights */
.four-side .one-side-top{height:46px}
.sw-four .one-menu-pop{min-width:200px}

/* ---------- iPad: status bar, docked rail with labels ---------- */
.is-ipad{--sbw:300px}
.ipad-status{position:absolute;z-index:40;top:0;left:0;right:0;height:24px;display:flex;align-items:center;gap:6px;padding:0 22px 0 24px;font:650 13px/1 -apple-system,system-ui,sans-serif;color:var(--ink);pointer-events:none}
.ipad-status .grow{flex:1}
.is-ipad .r4{top:24px;bottom:0;left:0;width:84px;padding:12px 6px;gap:6px;border-radius:0;background:color-mix(in srgb,var(--surface) 62%,var(--paper));-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:inset -1px 0 0 var(--line-2)}
.is-ipad .four-side{top:24px;left:84px;transform:translate3d(calc(-100% - 84px),0,0);z-index:11}
.is-ipad.side-open .four-side{transform:none}
.is-ipad .four-pane{top:24px;left:84px}
.is-ipad.side-open .four-pane{left:calc(84px + var(--sbw))}
.is-ipad.side-open .r4{left:0}
.is-ipad .four-side .one-side-top{height:8px}
.is-ipad .r4-side{width:52px;height:44px}
.is-ipad .r4-item{width:72px;height:auto;padding:6px 0 5px;gap:4px;border-radius:16px;grid-template-rows:auto auto}
.is-ipad .r4-item.on::before{left:-6px;top:14px;bottom:auto;height:24px}
.is-ipad .r4-dot{top:3px;right:12px}
.r4-label{max-width:68px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:650 11px/1.1 var(--body);color:var(--ink-2)}
.r4-item.on .r4-label{color:var(--ink)}
.is-ipad .one-row{height:46px;font-size:15px}
.is-ipad .room-scroll{padding-top:120px}

/* ---------- iPhone: pages over a regular tab bar ---------- */
.four-phone{--tp:0}
.four-phone .t4-stage{display:flex;flex-direction:column}
.four-phone .one-track{flex:1;min-height:0;height:auto}
.t4-page .one-scroll.ph-room{padding:108px 16px 12px}
.t4-zone{flex:none;padding:4px 10px 8px;touch-action:pan-y}
.phone .t4-zone .cmp-wrap{padding:0}
.t4-bar{position:relative;flex:none;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));height:60px;padding:0 6px;background:var(--paper);border-top:1px solid var(--line-2);touch-action:pan-y}
.t4-tab{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;padding:4px 0 0;border:0;background:none;color:var(--ink-3)}
.t4-icon{position:relative;display:grid;place-items:center;width:32px;height:32px;opacity:.78;transition:opacity .2s,transform .2s var(--one-ease)}
.t4-tab.on .t4-icon{opacity:1}
.t4-label{max-width:100%;padding:0 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:650 10.5px/1.1 var(--body)}
.t4-tab.on .t4-label{color:var(--ink)}
.t4-tab:focus-visible{outline:2.5px solid var(--accent);outline-offset:-3px;border-radius:14px}
/* The selected tab's mark: a short bar that travels with the slide */
.t4-ind{position:absolute;top:-1px;left:6px;width:calc((100% - 12px) / var(--n));height:3px;pointer-events:none;
  transform:translate3d(calc((var(--ti) + var(--tp)) * 100%),0,0)}
.t4-ind::before{content:"";position:absolute;left:50%;top:0;width:22px;height:3px;margin-left:-11px;border-radius:0 0 3px 3px;background:var(--ink)}
.t4-dot{position:absolute;top:-1px;right:-2px;width:11px;height:11px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--paper)}
.t4-tab.needs .t4-label{color:var(--peach-ink)}
.t4-note{position:absolute;z-index:7;left:16px;right:16px;top:118px;display:flex;align-items:center;gap:12px;padding:10px 14px 10px 10px;border-radius:16px;background:var(--raised);box-shadow:var(--sh-2)}
.t4-note b{display:block;font:700 14.5px/1.2 var(--display)}
.t4-note small{display:block;margin-top:2px;font-size:12.5px;color:var(--ink-2)}
.sw-icons-phone .t4-page .one-scroll.ph-room{padding-top:186px}

/* ---------- The icon picker ---------- */
.pick-pop{position:fixed;z-index:62;left:50%;top:50%;transform:translate(-50%,-50%)}
.pick{width:372px;padding:16px;border-radius:20px;background:var(--raised);box-shadow:var(--sh-3)}
.pick.inline{width:auto;padding:0;background:none;box-shadow:none}
.pick-head{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.pick-head b{display:block;font:720 16px/1.2 var(--display)}
.pick-head small{display:block;margin-top:3px;font-size:12.5px;color:var(--ink-2)}
.pick-change{color:var(--accent);font-weight:650}
.link{padding:0;border:0;background:none;color:var(--accent);font:inherit;font-weight:650}
.pick-grid{display:grid;grid-template-columns:repeat(10,1fr);gap:2px;max-height:212px;overflow-y:auto;padding:2px;scrollbar-width:thin}
.pick-grid button{display:grid;place-items:center;aspect-ratio:1;padding:0;border:0;border-radius:9px;background:none;color:var(--ink-2)}
.pick-grid button:hover{background:var(--surface)}
.pick-grid button[aria-pressed="true"]{background:var(--sel);color:var(--peach-ink);box-shadow:inset 0 0 0 1.5px var(--peach-line)}
.pick-grid.emoji{grid-template-columns:repeat(8,1fr)}
.pick-grid.emoji button{font-size:20px}
.pick-colors{display:flex;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line-2)}
.pick-colors button{width:26px;height:26px;padding:0;border:0;border-radius:9px;background:var(--c)}
.pick-colors button[aria-checked="true"]{box-shadow:0 0 0 2px var(--raised),0 0 0 4px var(--c)}
.pick-foot{display:flex;justify-content:flex-end;margin-top:12px}
.pick-done{height:32px;padding:0 16px;border:0;border-radius:16px;background:var(--surface);color:var(--ink);font:650 13.5px/1 var(--body)}
.pick-done:hover{background:var(--surface-2)}
.pick :focus-visible{outline:2.5px solid var(--accent);outline-offset:1px}

/* ---------- Boards ---------- */
.board{position:fixed;inset:0;overflow:auto;padding:36px 44px 40px;background:var(--paper);color:var(--ink)}
.board h1{margin:0;font:800 28px/1.1 var(--display)}
.board h2{margin:0 0 12px;font:700 12.5px/1 var(--body);letter-spacing:.02em;color:var(--ink-3)}
.bd-sub{max-width:760px;margin:8px 0 0;font-size:14.5px;line-height:1.45;color:var(--ink-2)}
.bd-grid{display:grid;grid-template-columns:96px minmax(0,1.25fr) minmax(0,1fr) minmax(0,1.1fr);gap:20px;margin-top:26px;align-items:start}
.bd-card{padding:18px;border-radius:22px;background:color-mix(in srgb,var(--surface) 55%,var(--paper));box-shadow:inset 0 0 0 1px var(--line-2)}
.bd-railcard{padding:18px 0;display:flex;flex-direction:column;align-items:center}
.bd-railcard h2{text-align:center}
.bd-rail{position:static!important}
.bd-rail .r4-item{cursor:default}
.bd-heads{display:flex;justify-content:space-around;gap:10px;margin-bottom:22px}
.bd-head{display:flex;flex-direction:column;align-items:center}
.bd-face{position:relative;display:flex;flex-direction:column;align-items:center}
.bd-face .halo{inset:-10% 0 30%}
.bd-head .one-name{margin-top:-12px}
.bd-head .four-badge{top:21px;left:calc(50% + 15px)}
.bd-phone{overflow:hidden;width:390px;max-width:100%;border-radius:0 0 34px 34px;background:var(--paper);box-shadow:var(--sh-2)}
.bd-phone .t4-bar{border-top:1px solid var(--line-2)}
.bd-list{list-style:none;margin:0;padding:0;display:grid;gap:1px}
.bd-list li{display:flex;align-items:center;gap:9px;height:40px;padding:0 10px 0 8px;border-radius:12px;font:600 14px/1.2 var(--body)}
.bd-list li.on{background:var(--raised);box-shadow:var(--sh-1)}
.bd-list li span:nth-child(2){flex:1}
.bd-pin{display:grid;color:var(--ink-3)}
.bd-pick .pick-grid{max-height:250px}
.bd-new{display:flex;align-items:center;gap:10px;margin:0 0 16px;padding:8px 10px;border-radius:12px;background:var(--sel);font:650 14px/1.25 var(--body);color:var(--peach-ink)}
.bd-new small{display:block;font-weight:600;font-size:12px;color:var(--ink-2)}
.bd-faces{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 8px}
.bd-faces span{display:flex;flex-direction:column;align-items:center;gap:4px}
.bd-faces small{font-size:12px;color:var(--ink-2)}
.compare .cmp-table{width:100%;margin-top:24px;border-collapse:separate;border-spacing:0 10px}
.cmp-table th{padding:0 14px;font:700 12.5px/1.2 var(--body);color:var(--ink-3);text-align:left;white-space:nowrap}
.cmp-table tbody th{font-size:14px;color:var(--ink)}
.cmp-table td{padding:12px 14px;background:color-mix(in srgb,var(--surface) 55%,var(--paper));vertical-align:middle}
.cmp-table td:first-of-type{border-radius:16px 0 0 16px}.cmp-table td:last-child{border-radius:0 16px 16px 0}
.cmp-row{display:flex;align-items:center;gap:8px}
.cmp-table .bd-head{transform:scale(.82);transform-origin:center;margin:-10px 0}
.bd-verdict{max-width:900px;margin:18px 0 0;font-size:15px;line-height:1.5;color:var(--ink-2)}
.bd-verdict b{color:var(--ink)}
`;
