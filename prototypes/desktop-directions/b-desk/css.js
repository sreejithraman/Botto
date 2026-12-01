// PROTOTYPE ONLY. Direction B look: system native on Mac and iPhone — neutral materials, SF Pro, one orange tint.
// System-native tokens for Direction B on Mac and iPhone: Apple materials and greys, SF Pro, one tint.
// Tint: Botto orange darkened to #D9480F in light so white text on it passes AA (5.5:1); #FF8A4C in dark
// carries black text (9:1). Everything else is neutral, so the bot face is the one colourful thing.
const DARK = `
  --side:#2A2A2C;--side-line:rgba(255,255,255,.07);--content:#1E1E1E;--win:#161618;--deep:#3A3A3C;
  --ink:#F5F5F7;--ink2:#A1A1A6;--ink3:#8D8D93;
  --line:rgba(255,255,255,.1);--line2:rgba(255,255,255,.16);--hover:rgba(255,255,255,.06);--press:rgba(255,255,255,.11);--stripe:rgba(255,255,255,.03);
  --accent:#FF8A4C;--pressed:#FFA472;--on-accent:#000;--accent-ink:#FF8A4C;--sel:rgba(255,138,76,.2);--sel-soft:transparent;--focus:rgba(255,138,76,.5);
  --bubble:#3A3A3C;--on-bubble:#F5F5F7;--group:#2C2C2E;--field:#2A2A2C;--field-line:rgba(255,255,255,.14);--search:rgba(118,118,128,.24);
  --btn:#4A4A4D;--btn-line:rgba(255,255,255,.08);--btn-shadow:0 .5px 1px rgba(0,0,0,.4);--sheet:#F5F5F7;
  --green:#30D158;--green-ink:#30D158;--amber:#FF9F0A;--red:#FF6961;
  --amber-bg:#2C2C2E;--amber-ink:#F5F5F7;--amber-line:rgba(255,255,255,.1);--red-bg:#3A2224;--red-ink:#F5F5F7;--red-line:rgba(255,105,97,.3);
  --menu:rgba(40,40,42,.96);--scrim:rgba(0,0,0,.45);--toast:#3A3A3C;--track:rgba(120,120,128,.36);
  --shadow-pop:0 0 0 .5px rgba(255,255,255,.14),0 12px 36px rgba(0,0,0,.55);color-scheme:dark;
  --ios-bg:#000;--ios-card:#1C1C1E;--ios-card2:#2C2C2E;--ios-sep:rgba(84,84,88,.6);--ios-fill:rgba(118,118,128,.24);--ios-label2:rgba(235,235,245,.6);--ios-label3:rgba(235,235,245,.3);--ios-bar:rgba(22,22,24,.82);`;

export const TOKENS = `
:root{
  --side:#F2F2F7;--side-line:rgba(0,0,0,.08);--content:#FFFFFF;--win:#E5E5EA;--deep:#E5E5EA;
  --ink:#1D1D1F;--ink2:#6E6E73;--ink3:#8E8E93;
  --line:rgba(0,0,0,.09);--line2:rgba(0,0,0,.15);--hover:rgba(0,0,0,.045);--press:rgba(0,0,0,.08);--stripe:rgba(0,0,0,.025);
  --accent:#D9480F;--pressed:#BF3F0D;--on-accent:#FFFFFF;--accent-ink:#D9480F;--sel:rgba(217,72,15,.12);--sel-soft:transparent;--focus:rgba(217,72,15,.4);
  --bubble:#E9E9EB;--on-bubble:#1D1D1F;--group:#F5F5F7;--field:#FFFFFF;--field-line:rgba(0,0,0,.16);--search:rgba(118,118,128,.12);
  --btn:#FFFFFF;--btn-line:rgba(0,0,0,.14);--btn-shadow:0 .5px 1.5px rgba(0,0,0,.12);--sheet:#FFFFFF;
  --green:#34C759;--green-ink:#248A3D;--amber:#C93400;--red:#D70015;
  --amber-bg:#F5F5F7;--amber-ink:#1D1D1F;--amber-line:rgba(0,0,0,.08);--red-bg:#FDECEC;--red-ink:#1D1D1F;--red-line:rgba(215,0,21,.2);
  --menu:rgba(246,246,248,.96);--scrim:rgba(0,0,0,.18);--toast:#1D1D1F;--track:rgba(120,120,128,.2);
  --shadow-pop:0 0 0 .5px rgba(0,0,0,.16),0 12px 32px rgba(0,0,0,.18);color-scheme:light;
  --ios-bg:#F2F2F7;--ios-card:#FFFFFF;--ios-card2:#F2F2F7;--ios-sep:rgba(60,60,67,.29);--ios-fill:rgba(118,118,128,.12);--ios-label2:rgba(60,60,67,.6);--ios-label3:rgba(60,60,67,.3);--ios-bar:rgba(249,249,249,.86);
  --paper:var(--content);--muted:var(--ink3);--danger:var(--red);
  --rounded:-apple-system,BlinkMacSystemFont,"SF Pro Display","Helvetica Neue",system-ui,sans-serif;
}
:root[data-theme="dark"]{${DARK}}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${DARK}}}
`;

export const CSS = TOKENS + `
*{box-sizing:border-box}
html,body{height:100%;margin:0;background:var(--content);color:var(--ink)}
body{font:13px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden;font-optical-sizing:auto}
#app{height:100%}
button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:default;text-align:inherit}
input,textarea{font:inherit;color:inherit}
:focus{outline:none}
:focus-visible{outline:3px solid var(--focus);outline-offset:0;border-radius:6px}
.tnum{font-variant-numeric:tabular-nums}
.grow{flex:1}
.muted{color:var(--ink3)}
.count{font-weight:400;color:var(--ink3);font-variant-numeric:tabular-nums}
kbd{font:500 10.5px/1 -apple-system,system-ui,sans-serif;color:var(--ink3);padding:2px 4px;border-radius:4px;box-shadow:0 0 0 .5px var(--line2)}
::-webkit-scrollbar{width:11px;height:11px}::-webkit-scrollbar-thumb{background:var(--line2);border-radius:8px;border:3px solid transparent;background-clip:content-box}
::-webkit-scrollbar-track{background:transparent}
.ic{flex:none;display:block}

/* ---------- window ---------- */
.win{height:100vh;width:100vw;overflow:hidden;position:relative}
.win.app{display:grid;grid-template-columns:248px minmax(0,1fr)}
.win.app.with-details{grid-template-columns:248px minmax(0,1fr) 280px}
.win.app.narrow,.win.app.narrow.with-details{grid-template-columns:228px minmax(0,1fr)}
.lights{display:flex;gap:8px;padding-left:18px}
.lights i{width:12px;height:12px;border-radius:50%;background:#FF5F57;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.14)}
.lights i:nth-child(2){background:#FEBC2E}.lights i:nth-child(3){background:#28C840}

/* ---------- controls ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:24px;padding:0 11px;border-radius:6px;background:var(--btn);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow);font-size:12.5px;white-space:nowrap;flex:none}
.btn.small{height:22px;padding:0 9px;font-size:12px}
.btn:active:not(:disabled){filter:brightness(.94)}
.btn.primary{background:var(--accent);color:var(--on-accent);box-shadow:inset 0 .5px 0 rgba(255,255,255,.22),0 0 0 .5px rgba(0,0,0,.12),0 .5px 1.5px rgba(0,0,0,.18);font-weight:500}
.btn:disabled{opacity:.45}
.btn.primary kbd{color:inherit;opacity:.72;box-shadow:none;padding:0;margin-left:2px}
.btn:focus-visible{outline-offset:1px}
.icon-btn{width:28px;height:28px;display:grid;place-items:center;border-radius:6px;color:var(--ink2);flex:none}
.icon-btn:hover:not(:disabled){background:var(--hover);color:var(--ink)}
.icon-btn:disabled{opacity:.4}
.icon-btn.on{background:var(--press);color:var(--ink)}
.icon-btn.tiny{width:20px;height:20px;border-radius:5px;color:var(--ink3)}
.popup{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 6px 0 9px;border-radius:6px;background:var(--btn);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow);font-size:12.5px;white-space:nowrap;max-width:200px;flex:none}
.popup span{overflow:hidden;text-overflow:ellipsis}
.popup.small{height:22px;font-size:12px}
.popup .ic{color:var(--ink3)}
.link{color:var(--accent-ink);cursor:pointer;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.link:hover{text-decoration:underline}
.switch{width:32px;height:19px;border-radius:10px;background:var(--track);position:relative;flex:none;justify-self:end;transition:background .15s}
.switch i{position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}
.switch.on{background:var(--accent)}.switch.on i{transform:translateX(13px)}
.switch:focus-visible{border-radius:10px}
.spin{display:inline-block;border-radius:50%;border:1.6px solid currentColor;border-right-color:transparent;animation:dspin .8s linear infinite;opacity:.75;flex:none}
@keyframes dspin{to{transform:rotate(360deg)}}
.f-field{height:24px;border-radius:5px;border:0;box-shadow:0 0 0 .5px var(--field-line),inset 0 .5px 1px rgba(0,0,0,.05);background:var(--field);padding:0 8px;font-size:12.5px;width:200px}
.f-field:focus{box-shadow:0 0 0 .5px var(--field-line),0 0 0 3px var(--focus)}
.f-field.mono{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.f-field.big{height:30px;font-size:15px;width:100%;padding:0 10px;border-radius:6px}
.seg-ctl{display:inline-flex;background:var(--search);padding:2px;border-radius:7px;gap:2px}
.seg-ctl button{height:20px;padding:0 10px;font-size:12px;border-radius:5px;color:var(--ink2)}
.seg-ctl button.on{background:var(--btn);color:var(--ink);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow)}
.wdots{display:inline-flex;gap:2px;margin-left:3px;vertical-align:middle}
.wdots i{width:3px;height:3px;border-radius:50%;background:currentColor;animation:ddot 1.2s ease-in-out infinite;opacity:.3}
.wdots i:nth-child(2){animation-delay:.18s}.wdots i:nth-child(3){animation-delay:.36s}
@keyframes ddot{0%,100%{opacity:.25}40%{opacity:1}}
.badge-q{flex:none;width:16px;height:16px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font:800 10.5px/1 ui-rounded,-apple-system,system-ui,sans-serif}
.dot-unread{flex:none;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-right:4px}

/* ---------- sidebar ---------- */
.sidebar{display:flex;flex-direction:column;min-height:0;background:var(--side);border-right:1px solid var(--side-line);--paper:var(--side);position:relative;z-index:2}
.sb-top{height:46px;display:flex;align-items:center;flex:none}
.ident{display:flex;align-items:center;gap:10px;margin:0 10px;padding:6px 8px;border-radius:8px;text-align:left}
.ident:hover{background:var(--hover)}
.ident.sel{background:var(--sel)}
.ident-text{display:grid;flex:1;min-width:0;line-height:1.25}
.ident-text b{font-size:13px;font-weight:600}
.ident-status{font-size:11.5px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ident-status.need{color:var(--accent-ink)}
.ident-chev{color:var(--ink3);opacity:.7}
.search{display:flex;align-items:center;gap:6px;margin:8px 10px 2px;height:28px;padding:0 8px;border-radius:7px;background:var(--search);color:var(--ink3)}
.search:focus-within{box-shadow:0 0 0 3px var(--focus);background:var(--field)}
.search input{flex:1;min-width:0;border:0;background:transparent;font-size:13px;height:100%;padding:0;color:var(--ink)}
.search input:focus-visible{outline:none}
.search input::placeholder{color:var(--ink3)}
.search input::-webkit-search-cancel-button{opacity:.5}
.sb-scroll{flex:1;min-height:0;overflow-y:auto;padding:6px 10px 12px}
.sb-sec{margin-top:12px}
.sb-head{display:flex;align-items:center;justify-content:space-between;height:22px;padding:0 4px 0 8px}
.sb-head h2{font-size:11px;font-weight:600;color:var(--ink3);margin:0;letter-spacing:.01em}
.sb-list{list-style:none;margin:0;padding:0;display:grid;gap:1px}
.row{display:flex;align-items:center;gap:8px;width:100%;min-height:28px;padding:4px 8px;border-radius:7px;text-align:left}
.row:hover{background:var(--hover)}
.row.sel,.row.sel:hover{background:var(--sel)}
.row:focus-visible{outline-offset:-2px;border-radius:7px}
.row.space{align-items:flex-start;padding:5px 8px 6px;min-height:40px}
.row-lead{width:20px;height:20px;display:grid;place-items:center;color:var(--ink2);flex:none}
.row.space .row-lead{margin-top:-1px}
.row.sel .row-lead{color:var(--accent-ink)}
.row-main{flex:1;min-width:0;display:grid;gap:0}
.row-top{display:flex;align-items:baseline;gap:6px;min-width:0;line-height:18px}
.row-title{flex:1;min-width:0;font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row-time{font-size:11px;color:var(--ink3);flex:none;font-variant-numeric:tabular-nums}
.row-bot{display:flex;align-items:center;gap:6px;min-width:0;line-height:16px}
.row-sub{flex:1;min-width:0;font-size:11.5px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row-sub.need{color:var(--accent-ink)}
.row-sub .working{color:var(--ink2)}
.row.archived .row-title,.row.archived .row-sub{color:var(--ink3)}
.row-trail{margin-left:auto;font-size:11.5px;color:var(--ink3)}
.row-rename{width:100%;height:20px;border:0;border-radius:4px;padding:0 4px;margin-left:-4px;font-size:13px;font-weight:500;background:var(--field);box-shadow:0 0 0 3px var(--focus)}
.row-rename.quiet{background:transparent;box-shadow:none}
.row-rename.quiet:focus{background:var(--field);box-shadow:0 0 0 3px var(--focus)}
.row-rename.quiet::placeholder{color:var(--ink);opacity:1}
.new-row{cursor:text}
.sb-empty{padding:6px 8px;font-size:12px;color:var(--ink3);line-height:1.4}
.disclose{display:flex;align-items:center;gap:5px;height:22px;padding:0 8px;font-size:11px;font-weight:600;color:var(--ink3);border-radius:5px}
.disclose:hover{color:var(--ink2)}
.archived-sec{margin-top:10px}
.sb-bottom{flex:none;border-top:1px solid var(--side-line);padding:6px 10px 8px;display:grid;gap:1px}
.row.place .row-title{flex:1}
.status-foot{display:flex;align-items:center;gap:8px;margin-top:4px;padding:5px 8px;border-radius:6px;font-size:11.5px;color:var(--ink2);text-align:left}
.status-foot:hover{background:var(--hover)}
.led{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--green) 18%,transparent);flex:none}
.status-foot.amber .led{background:var(--amber);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--amber) 20%,transparent)}
.status-foot.red .led{background:var(--red);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--red) 20%,transparent)}
.status-foot.red{color:var(--red-ink)}
.foot-port{margin-left:auto;color:var(--ink3);font-size:11px}
.sidebar.dim .sb-scroll,.sidebar.dim .row.place{opacity:.45;filter:saturate(.4)}

/* ---------- main column ---------- */
.main{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--content);position:relative;--paper:var(--content)}
.toolbar{height:52px;flex:none;display:flex;align-items:center;gap:12px;padding:0 12px 0 22px;border-bottom:1px solid var(--line)}
.tb-title{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;line-height:1.2}
.tb-title h1{font-size:14px;font-weight:650;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.005em}
.tb-title h1:empty{display:none}
.tb-sub{font-size:11px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-edit{font-size:14px;font-weight:650;height:21px;border:0;padding:0 5px;margin-left:-5px;border-radius:4px;background:var(--field);box-shadow:0 0 0 3px var(--focus);width:min(360px,100%)}
.tb-tools{display:flex;align-items:center;gap:6px;flex:none}
.body{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}

/* the one error pattern */
.strip{flex:none;display:flex;align-items:center;gap:10px;min-height:38px;padding:6px 12px 6px 22px;border-bottom:1px solid;font-size:12.5px}
.strip.amber{background:var(--amber-bg);color:var(--amber-ink);border-color:var(--amber-line)}
.strip.red{background:var(--red-bg);color:var(--red-ink);border-color:var(--red-line)}
.strip.amber .strip-ic{color:var(--amber)}.strip.red .strip-ic{color:var(--red)}
.strip-text{flex:1;min-width:0}
.strip-acts{display:flex;gap:6px}
.blocked{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--amber-ink);white-space:nowrap}

/* conversation */
.conv{flex:1;min-height:0;overflow-y:auto;padding:22px 28px 10px}
.conv-inner{max-width:700px;margin:0 auto;display:flex;flex-direction:column;gap:4px;min-height:100%}
.msg.user{align-self:flex-end;max-width:78%;display:flex;flex-direction:column;align-items:flex-end;gap:5px;margin:12px 0 2px}
.bubble-row{display:flex;align-items:center;gap:8px}
.bubble{background:var(--bubble);padding:6px 11px 7px;border-radius:12px;font-size:13.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.nc-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:var(--amber-ink);background:var(--amber-bg);border:1px solid var(--amber-line);padding:1px 7px;border-radius:5px;white-space:nowrap}
.nc-badge .ic{color:var(--amber)}
.msg.bot{padding-left:30px;min-width:0}
.msg.bot.start{margin-top:12px}
.grp-head{display:flex;align-items:center;gap:8px;margin:0 0 3px -30px;height:22px}
.grp-head .bf{margin:0 2px 0 1px}
.grp-name{font-size:12px;font-weight:600}
.grp-time{font-size:11px;color:var(--ink3)}
.md{font-size:13.5px;line-height:1.55;overflow-wrap:anywhere}
.md p{margin:0 0 8px}.md>:last-child{margin-bottom:0}
.md ul{margin:2px 0 8px;padding-left:20px}.md li{margin:2px 0}.md li::marker{color:var(--ink3)}
.md strong{font-weight:620}
.md h1{font-size:20px;font-weight:650;margin:0 0 10px;letter-spacing:-.01em}.md h2{font-size:15px;font-weight:620;margin:18px 0 6px}
.md th{font-weight:600;color:var(--ink2);font-size:12px}
.md.streaming>:last-child::after{content:'';display:inline-block;width:7px;height:14px;margin-left:2px;vertical-align:-2px;border-radius:1px;background:var(--accent);animation:dblink 1s steps(2) infinite}
@keyframes dblink{50%{opacity:0}}
.tool{margin:1px 0}
.tool-row{display:inline-flex;align-items:center;gap:6px;padding:2px 6px 2px 4px;margin-left:-4px;border-radius:5px;font-size:12px;color:var(--ink3);max-width:100%}
.tool-row span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tool-row:hover{background:var(--hover);color:var(--ink2)}
.tool-chev{opacity:.8}
.tool-detail{display:flex;justify-content:space-between;gap:16px;margin:3px 0 5px 14px;padding:5px 10px;border-left:2px solid var(--line2);font:11.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ink2)}
.tool-meta{font-family:-apple-system,system-ui,sans-serif;color:var(--ink3);white-space:nowrap}
.card.req{border:1px solid var(--line2);border-radius:9px;padding:12px 14px 12px 12px;margin:6px 0;background:var(--content);box-shadow:0 1px 2px rgba(0,0,0,.04)}
.req-head{display:flex;gap:10px}
.req-ic{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;background:var(--sel);color:var(--accent-ink);flex:none}
.req h3{font-size:13px;font-weight:600;margin:4px 0 1px}
.req p{margin:0;color:var(--ink2);font-size:12.5px}
.req-cmd{margin:10px 0 0 36px;padding:6px 10px;border-radius:6px;background:var(--group);border:1px solid var(--line);font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-x:auto;white-space:pre}
.req-acts{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap}
.req-acts.question{justify-content:flex-start;margin-left:36px;margin-top:10px}
.answered{display:flex;align-items:center;gap:7px;padding:3px 0;font-size:12px;color:var(--ink3)}
.answered b{font-weight:500;color:var(--ink2);margin-right:2px}
.answered .ic{color:var(--green)}
.file-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px;margin:10px 0 4px}
.file-tile{display:flex;align-items:center;gap:10px;padding:7px 10px 7px 8px;border:1px solid var(--line);border-radius:8px;background:var(--group);text-align:left;min-width:0}
.file-tile:hover{border-color:var(--line2);background:var(--hover)}
.ft-text{display:grid;min-width:0}
.ft-name{font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ft-meta{font-size:11px;color:var(--ink3)}
.chips{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.chip{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px 0 5px;border:1px solid var(--line);border-radius:6px;font-size:12px;background:var(--content);max-width:240px}
.chip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button.chip:hover{border-color:var(--line2)}
.chips.pending{justify-content:flex-start;padding:8px 10px 0}
.chip-x{width:14px;height:14px;border-radius:50%;display:grid;place-items:center;color:var(--ink3)}
.chip-x:hover{background:var(--hover);color:var(--ink)}
.working-line{display:flex;align-items:center;gap:8px;padding-left:0;margin-top:10px;font-size:12px;color:var(--ink3)}
.working-line .bf{margin-left:1px}
.empty-start{margin:auto;text-align:center;padding:24px 0 40px;max-width:360px}
.empty-start h2{font-size:15px;font-weight:620;margin:14px 0 4px}
.empty-start p{margin:0;color:var(--ink2);font-size:12.5px;line-height:1.5}
.away{border:1px solid var(--line);border-radius:10px;padding:9px 4px 4px;margin:0 0 10px;background:var(--group)}
.away h2{font-size:11.5px;font-weight:600;color:var(--ink2);margin:0;padding:0 10px 4px}
.away ul{list-style:none;margin:0;padding:0}
.away li button{display:grid;grid-template-columns:150px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:5px 10px;border-radius:6px;text-align:left;min-height:28px}
.away li button:hover{background:var(--hover)}
.away-title{font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.away-sub{font-size:12px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.away-sub.need{color:var(--accent-ink)}

/* composer */
.composer-wrap{flex:none;padding:6px 28px 16px}
.composer{max-width:700px;margin:0 auto;border:1px solid var(--line2);border-radius:10px;background:var(--field);box-shadow:0 1px 3px rgba(0,0,0,.05);position:relative}
.composer:focus-within{border-color:color-mix(in srgb,var(--accent) 45%,var(--line2));box-shadow:0 0 0 3px color-mix(in srgb,var(--focus) 30%,transparent)}
.composer textarea{display:block;width:100%;border:0;background:transparent;resize:none;padding:10px 12px 4px;font-size:13.5px;line-height:1.45;max-height:180px;outline:none}
.composer textarea::placeholder{color:var(--ink3)}
.cmp-bar{display:flex;align-items:center;gap:6px;padding:3px 7px 7px 5px}
.composer.drag{border-style:dashed;border-color:var(--accent)}
.drop-hint{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:9px;background:color-mix(in srgb,var(--content) 70%,var(--sel));color:var(--accent-ink);font-weight:500;pointer-events:none}

/* details column */
.details{display:flex;flex-direction:column;min-height:0;border-left:1px solid var(--line);background:var(--content);--paper:var(--content)}
.details.overlay{position:absolute;right:0;top:52px;bottom:0;width:280px;z-index:6;box-shadow:-10px 0 30px rgba(0,0,0,.14)}
.d-scroll{flex:1;min-height:0;overflow-y:auto}
.details.overlay .d-title{height:40px}
.d-title{height:52px;display:flex;align-items:center;padding:0 18px;margin:0;font-size:13px;font-weight:600;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--content);z-index:1}
.d-sec{padding:12px 10px 4px}
.d-sec+.d-sec{border-top:1px solid var(--line);margin-top:8px}
.d-sec h3{display:flex;gap:6px;font-size:11px;font-weight:600;color:var(--ink3);margin:0 8px 6px}
.d-sec h4{font-size:11px;font-weight:500;color:var(--ink3);margin:8px 8px 2px}
.d-sec ul{list-style:none;margin:0;padding:0}
.d-file,.d-routine{display:flex;align-items:center;gap:10px;width:100%;min-height:40px;padding:5px 8px;border-radius:7px;text-align:left}
.d-routine{min-height:36px}
.d-file:hover,.d-routine:hover{background:var(--hover)}
.d-routine .ic{color:var(--ink2)}
.d-text{display:grid;min-width:0;flex:1}
.d-name{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.d-meta{font-size:11px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tag{font-size:10.5px;padding:1px 6px;border-radius:4px;background:var(--hover);color:var(--ink3);flex:none}
.d-empty{font-size:12px;color:var(--ink3);margin:0 8px 8px;line-height:1.45}
.d-sec dl{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;margin:0 8px 12px;font-size:12px}
.d-sec dt{color:var(--ink3)}.d-sec dd{margin:0}

/* file thumbnails */
.thumb{flex:none;position:relative;display:inline-block}
.thumb.doc{width:calc(var(--t)*.78);margin:0 calc(var(--t)*.11);height:var(--t);border-radius:2px;background:#fff linear-gradient(#e2dfda,#e2dfda) no-repeat;background-size:56% 1px;background-position:22% 30%;box-shadow:0 0 0 .5px rgba(0,0,0,.24),0 1px 1.5px rgba(0,0,0,.1)}
.thumb.doc::before{content:'';position:absolute;left:22%;right:22%;top:42%;height:1px;background:#e2dfda;box-shadow:0 calc(var(--t)*.11) 0 #e2dfda}
.thumb .fold{position:absolute;top:0;right:0;width:30%;height:23%;background:linear-gradient(to bottom left,var(--paper) 50%,#d9d5cf 50%);border-bottom-left-radius:1px}
.thumb.doc b{position:absolute;left:0;right:0;bottom:8%;text-align:center;font:800 calc(var(--t)*.22)/1 -apple-system,system-ui,sans-serif;letter-spacing:.02em;color:#777}
.thumb.k-markdown b{color:#5B6472}.thumb.k-text b{color:#1D8A4E}.thumb.k-html b{color:#2563EB}.thumb.k-pdf b{color:#D1342F}
.thumb.img{width:var(--t);height:var(--t);border-radius:4px;overflow:hidden;box-shadow:0 0 0 .5px rgba(0,0,0,.24)}
.thumb.img img{width:100%;height:100%;object-fit:cover;display:block}
.sidebar .thumb{--paper:var(--side)}
.file-tile .thumb,.away .thumb{--paper:var(--group)}

/* ---------- pages ---------- */
.page{flex:1;min-height:0;overflow-y:auto;padding:26px 28px 48px}
.page-inner{max-width:640px;margin:0 auto}
.page-inner.wide{max-width:880px}
.page-lede{color:var(--ink2);margin:0 0 20px;max-width:560px;font-size:13px;line-height:1.5}
.bot-head{display:flex;align-items:center;gap:16px;margin:2px 0 26px}
.bot-id{flex:1;min-width:0;display:grid;gap:2px}
.bot-name{font-size:21px;font-weight:650;letter-spacing:-.01em;border:0;background:transparent;padding:1px 6px;margin-left:-6px;border-radius:6px;width:100%;max-width:320px}
.bot-name:hover{background:var(--hover)}
.bot-name:focus{background:var(--field);box-shadow:0 0 0 3px var(--focus)}
.bot-status{font-size:12px;color:var(--ink2)}
.look-anchor{position:relative}
.popover{position:absolute;z-index:30;background:var(--menu);border-radius:11px;box-shadow:var(--shadow-pop);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px)}
.popover.look{right:-4px;top:calc(100% + 10px);width:304px;padding:12px 14px 14px;--paper:var(--menu)}
.pop-arrow{position:absolute;top:-6px;right:44px;width:12px;height:12px;background:var(--menu);transform:rotate(45deg);box-shadow:-.5px -.5px 0 rgba(0,0,0,.12)}
.popover h3{font-size:11px;font-weight:600;color:var(--ink3);margin:10px 2px 6px}
.look-prev{display:grid;place-items:center;padding:2px 0 0}
.face-shapes{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.face-shapes button{aspect-ratio:1;border-radius:8px;display:grid;place-items:center}
.face-shapes button:hover{background:var(--hover)}
.face-shapes button.on{background:var(--sel);box-shadow:inset 0 0 0 1.5px var(--accent)}
.face-colors{display:flex;flex-wrap:wrap;gap:8px}
.face-colors button{width:20px;height:20px;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)}
.face-colors button.on{box-shadow:0 0 0 2px var(--paper),0 0 0 3.5px var(--c)}
.face-colors button:focus-visible{border-radius:50%}
.face-colors.compact{gap:6px 4.8px}.face-colors.compact button{width:18px;height:18px}
.grp{margin:0 0 22px;scroll-margin-top:16px}
.grp-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:0 4px 6px}
.grp-h h2{font-size:12.5px;font-weight:600;color:var(--ink2);margin:0}
.grp-box{background:var(--group);border:1px solid var(--line);border-radius:9px;overflow:hidden}
.f-row{display:flex;align-items:center;gap:10px;padding:7px 12px;min-height:40px}
.f-row+.f-row,.rt-row+.rt-row{border-top:1px solid var(--line)}
.f-ic{width:24px;height:24px;border-radius:6px;display:grid;place-items:center;background:var(--content);color:var(--ink2);box-shadow:0 0 0 .5px var(--line2);flex:none}
.f-label{flex:1;min-width:0;display:grid;gap:1px}
.f-label span{font-size:13px}
.f-label small{font-size:11.5px;color:var(--ink3);line-height:1.35;overflow-wrap:anywhere}
.f-ctl{display:flex;align-items:center;gap:6px;flex:none}
.f-area{display:block;width:100%;border:0;background:transparent;padding:10px 12px;font-size:13px;line-height:1.5;resize:vertical;min-height:100px}
.f-area:focus{box-shadow:inset 0 0 0 2px var(--focus);border-radius:9px 9px 0 0}
.f-note{margin:0;padding:6px 12px 7px;border-top:1px solid var(--line);font-size:11.5px;color:var(--ink3)}
.save{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--green)}
.save.quiet{color:var(--ink3)}
.rt-head,.rt-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.5fr) minmax(0,1fr) 40px;gap:12px;align-items:center;padding:0 12px}
.rt-head{font-size:11px;color:var(--ink3);height:26px;border-bottom:1px solid var(--line)}
.rt-row{min-height:36px;font-size:12.5px}
.rt-row>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rt-name{font-weight:500}
.rt-row.off>span{color:var(--ink3)}
.ok{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--green);white-space:nowrap}
.f-empty{margin:0;padding:12px;font-size:12px;color:var(--ink3);line-height:1.45}
.f-empty.pad{padding:24px 22px}
.pair{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}
.pair-code{flex:0 0 260px;display:flex;flex-direction:column;align-items:center;text-align:center;padding:22px 16px 14px;border:1px solid var(--line);border-radius:12px;background:var(--group)}
.pair-side{flex:1 1 380px;min-width:0}
.qr-wrap{padding:10px;background:#fff;border-radius:10px;box-shadow:0 0 0 .5px rgba(0,0,0,.15),0 1px 3px rgba(0,0,0,.06);position:relative;line-height:0}
.qr-wrap.expired .qr{opacity:.12}
.qr-x{position:absolute;inset:0;display:grid;place-items:center;font:600 13px/1 -apple-system,system-ui;color:#444}
.qr-cap{font-weight:600;margin:14px 0 2px}
.qr-sub{color:var(--ink2);font-size:12px;margin:0 0 14px}
.btn-row{display:flex;gap:8px;justify-content:center}
.btn-row.end{justify-content:flex-end}
.proto-btn{margin-top:14px;font-size:11px;color:var(--ink3);border:1px dashed var(--line2);border-radius:6px;padding:3px 9px}
.proto-btn:hover{color:var(--ink2)}
.files-page{padding:0;display:flex;flex-direction:column}
.ftable{flex:1;min-height:0;overflow:auto}
.fr{display:grid;grid-template-columns:minmax(180px,2.2fr) minmax(0,1.2fr) minmax(0,1.6fr) minmax(0,1.1fr) 64px;gap:14px;align-items:center;width:100%;height:30px;padding:0 22px;font-size:12.5px;text-align:left}
.fr>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.fr.fh{position:sticky;top:0;z-index:1;height:28px;background:var(--content);font-size:11px;font-weight:500;color:var(--ink3);border-bottom:1px solid var(--line)}
.fr:nth-child(2n+3){background:var(--stripe)}
button.fr:hover{background:var(--hover)}
button.fr:focus-visible{outline-offset:-3px}
.fn{display:flex!important;align-items:center;gap:9px}
.r{text-align:right}
.files-foot{flex:none;margin:0;padding:6px 22px;border-top:1px solid var(--line);font-size:11px;color:var(--ink3);text-align:center}
.recovery{margin:auto;text-align:center;max-width:440px;padding:32px 24px 60px}
.recovery h2{font-size:17px;font-weight:650;margin:16px 0 4px}
.recovery>p{margin:0;color:var(--ink2)}
.rec-tips{text-align:left;margin:20px 0 0;padding:12px 16px 12px 30px;border:1px solid var(--line);border-radius:9px;background:var(--group);font-size:12.5px;line-height:1.5;color:var(--ink2);display:grid;gap:4px}
.rec-tips b{color:var(--ink);font-weight:600}

/* ---------- Quick Look ---------- */
.ql-scrim{position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:var(--scrim)}
.ql{width:min(780px,calc(100vw - 80px));height:min(590px,calc(100vh - 64px));display:flex;flex-direction:column;background:var(--content);border-radius:12px;box-shadow:0 0 0 .5px rgba(0,0,0,.25),0 24px 70px rgba(0,0,0,.32);overflow:hidden;outline:none}
.ql:focus-visible{outline:none}
.ql-bar{height:46px;flex:none;display:flex;align-items:center;gap:12px;padding:0 10px 0 14px;border-bottom:1px solid var(--line);background:var(--side)}
.ql-close{width:13px;height:13px;border-radius:50%;background:#FF5F57;display:grid;place-items:center;color:rgba(70,0,0,.65);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.15)}
.ql-close .ic{width:8px;height:8px;opacity:0;stroke-width:2.4}
.ql-bar:hover .ql-close .ic,.ql-close:focus-visible .ic{opacity:1}
.ql-close:focus-visible{border-radius:50%}
.ql-title{flex:1;min-width:0;display:grid;text-align:center;line-height:1.25}
.ql-title b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ql-title span{font-size:11px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ql-acts{display:flex;align-items:center;gap:2px}
.ql-acts .btn{margin-right:6px}
.ql-body{flex:1;min-height:0;overflow:auto;padding:28px 40px}
.ql-body.k-image,.ql-body.k-pdf{background:var(--group);padding:24px}
.ql-body.k-image{display:grid;place-items:center}
.ql-body.k-html{padding:0;background:#fff}
.ql-body.k-html .pv-html{height:100%;border-radius:0;display:block}
.ql-body .md-doc{max-width:620px;margin:0 auto;font-size:14px}
.ql-body .pv-csv{font-size:13px}
.ql-foot{height:30px;flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 14px;border-top:1px solid var(--line);font-size:11px;color:var(--ink3);background:var(--side)}
.iso{display:flex;align-items:center;gap:5px;color:var(--ink2)}
.iso .ic{color:var(--green)}

/* ---------- sheet, menu, toast ---------- */
.sheet-scrim{position:fixed;inset:0;z-index:45;background:var(--scrim);display:flex;justify-content:center;align-items:flex-start}
.sheet{margin-top:60px;width:min(620px,calc(100vw - 60px));background:var(--content);border-radius:12px;padding:18px 20px 16px;box-shadow:var(--shadow-pop)}
.sheet h2{font-size:14px;font-weight:650;margin:0 0 2px}
.sheet-sub{font-size:12px;color:var(--ink2);margin:0 0 12px}
.log{font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--group);border:1px solid var(--line);border-radius:7px;padding:10px 12px;max-height:280px;overflow:auto;white-space:pre;margin:0 0 14px;color:var(--ink2)}
.menu-catch{position:fixed;inset:0;z-index:60}
.menu{position:fixed;min-width:200px;padding:5px;background:var(--menu);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px);border-radius:8px;box-shadow:var(--shadow-pop)}
.menu-item{display:flex;align-items:center;width:100%;height:22px;padding:0 12px 0 2px;border-radius:4px;font-size:13px;text-align:left;white-space:nowrap}
.menu-item:hover:not([aria-disabled]),.menu-item:focus:not([aria-disabled]){background:var(--accent);color:var(--on-accent);outline:none}
.menu-item[aria-disabled]{color:var(--ink3)}
.menu-item:focus-visible{outline:none}
.menu-check{width:20px;display:grid;place-items:center;flex:none}
.menu-key{margin-left:auto;padding-left:24px;color:var(--ink3)}
.menu-sep{height:1px;background:var(--line2);margin:5px 10px}
.menu-head{font-size:11px;font-weight:600;color:var(--ink3);padding:4px 10px 2px 22px}
.toast{position:fixed;left:50%;bottom:22px;transform:translate(-50%,6px);z-index:70;background:var(--toast);color:#fff;padding:7px 14px;border-radius:8px;font-size:12px;opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;box-shadow:0 6px 20px rgba(0,0,0,.2)}
.toast.on{opacity:1;transform:translate(-50%,0)}

/* ---------- first run ---------- */
.firstrun{height:100%;display:flex;flex-direction:column;background:var(--win);--paper:var(--content)}
.fr-bar{height:40px;flex:none;display:flex;align-items:center;position:relative}
.fr-title{position:absolute;left:0;right:0;text-align:center;font-size:13px;font-weight:600;color:var(--ink2);pointer-events:none}
.fr-stage{flex:1;min-height:0;display:grid;place-items:center;padding:8px 24px 36px}
.assistant{width:min(840px,100%);height:min(520px,100%);display:grid;grid-template-columns:210px minmax(0,1fr);background:var(--content);border-radius:12px;box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 10px 34px rgba(0,0,0,.1);overflow:hidden}
.as-steps{list-style:none;margin:0;padding:28px 14px 16px;background:var(--side);border-right:1px solid var(--side-line);display:flex;flex-direction:column;gap:3px;--paper:var(--side)}
.as-steps li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:7px;font-size:13px;color:var(--ink3)}
.as-steps li.cur{color:var(--ink);font-weight:600;background:var(--sel)}
.as-steps li.done{color:var(--ink2)}
.as-mark{width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line2);display:grid;place-items:center;flex:none}
.cur .as-mark{box-shadow:inset 0 0 0 4.5px var(--accent)}
.done .as-mark{background:var(--green);color:#fff;box-shadow:none}
.done .as-mark .ic{stroke-width:2.4}
.as-steps li.as-face-foot{margin-top:auto;font-size:12px;color:var(--ink2);font-weight:500;background:none}
.as-body{padding:34px 38px 22px;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:auto}
.as-body.center{align-items:center;justify-content:center;text-align:center;padding-bottom:48px}
.as-body h1{font-size:20px;font-weight:650;margin:0 0 4px;letter-spacing:-.01em}
.as-lede{color:var(--ink2);margin:0 0 18px;line-height:1.5}
.as-face{margin-bottom:18px}
.as-note{font-size:11.5px;color:var(--ink3);margin:0}
.progress{width:280px;max-width:100%;height:6px;border-radius:3px;background:var(--track);overflow:hidden;margin:18px 0 10px}
.progress i{display:block;height:100%;width:6%;background:var(--accent);border-radius:3px;animation:dfill 1.8s cubic-bezier(.35,.55,.45,1) forwards}
@keyframes dfill{to{width:100%}}
.as-foot{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:18px}
.setup-grid{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:26px}
.setup-fields{display:flex;flex-direction:column;gap:6px;min-width:0}
.f-lab{font-size:12px;font-weight:600;color:var(--ink2);margin-top:10px}
.f-lab:first-child{margin-top:0}
.setup-prev{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;background:var(--group);border:1px solid var(--line);border-radius:12px;padding:18px 12px;--paper:var(--group)}
.setup-prev b{font-size:15px;font-weight:620;margin-top:12px}
.setup-prev span{font-size:12px;color:var(--ink3)}
.prov-row{display:flex;gap:12px;align-items:flex-start;padding:14px}
.prov-row+.prov-row{border-top:1px solid var(--line)}
.prov-ic{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;font:700 14px/1 ui-rounded,-apple-system,system-ui;color:#fff;flex:none}
.prov-ic.claude{background:#C96442}.prov-ic.codex{background:#2B2A29}
:root[data-theme="dark"] .prov-ic.codex{background:#4A4846}
.prov-main{flex:1;min-width:0}
.prov-top{display:flex;align-items:center;gap:8px}
.prov-main p{margin:3px 0 8px;color:var(--ink2);font-size:12.5px}
.prov-row>.btn{margin-top:4px}
.pill{font-size:11px;padding:1px 7px;border-radius:5px;background:var(--hover);color:var(--ink2);white-space:nowrap}
.pill.amber{background:var(--sel);color:var(--accent)}
.cmd-field{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.cmd-field code{flex:1;min-width:150px;font:12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;padding:6px 8px;border-radius:5px;background:var(--content);box-shadow:0 0 0 .5px var(--field-line);user-select:all}


/* ================= Mobile alignment layer (shared Botto anatomy on desktop density) ================= */
.ic{--qb-ink:var(--on-accent)}
.btn{border-radius:999px;padding:0 13px;box-shadow:none;background:var(--btn)}
.btn.small{padding:0 11px}
.btn.primary{box-shadow:none;font-weight:600}
.btn.primary:hover:not(:disabled){background:var(--pressed)}
.btn:not(.primary):hover:not(:disabled){background:color-mix(in srgb,var(--btn) 82%,var(--ink))}
.btn.quiet{background:transparent;color:var(--ink2)}
.btn.quiet:hover:not(:disabled){background:var(--hover);color:var(--ink)}
.popup{border-radius:999px;box-shadow:none;background:var(--btn)}
.link.small{font-size:12px}
.seg-ctl{border-radius:999px}.seg-ctl button{border-radius:999px}

/* sidebar = mobile drawer */
.sb-top{height:40px}
.search{margin:2px 10px 4px}
.new-space{display:flex;align-items:center;gap:9px;margin:2px 10px 4px;height:32px;padding:0 10px;border-radius:9px;color:var(--accent);font-weight:600;font-size:13px}
.new-space:hover{background:var(--hover)}
.new-space.sel{background:var(--sel)}
.new-space kbd{margin-left:auto;color:var(--ink3);font-weight:500}
.sb-scroll{padding-top:2px}
.sb-sec:first-child{margin-top:4px}
.row.space{gap:10px;padding:6px 10px 7px;border-radius:10px;min-height:44px}
.row.space.is-main{align-items:center}
.row-face{flex:none;display:grid;place-items:center;width:28px}
.row-title{font-weight:500}
.row.unread .row-title{font-weight:650}
.row.space.is-main .row-title{font-family:var(--rounded);font-weight:700;font-size:14px}
.row.need{background:var(--sel-soft)}
.row.sel,.row.sel:hover,.row.need.sel{background:var(--sel)}
.row.sel .row-lead{color:var(--accent)}
.row-pin{color:var(--ink3);flex:none;margin-left:-1px}
.row-time{font-size:11px;color:var(--ink3)}
.row-top .row-title{flex:0 1 auto}
.row-top>.row-time,.row-top>.dot-unread{margin-left:auto}
.row-top>.dot-unread{margin-right:2px;align-self:center}
.row-sub.need{display:flex;align-items:center;gap:4px;color:var(--accent);font-weight:500}
.row-sub.need span{overflow:hidden;text-overflow:ellipsis}
.row-sub.need .ic{--qb-ink:var(--sel-soft)}
.row.sel .row-sub.need .ic{--qb-ink:var(--sel)}
.sb-empty{margin:8px 10px}
.disclose{font-weight:500;font-size:12px;gap:6px}
.bot-foot{display:flex;align-items:center;gap:2px;margin-top:6px;padding-top:8px;border-top:1px solid var(--side-line)}
.bot-row{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:5px 6px 5px 5px;border-radius:10px;text-align:left}
.bot-row:hover{background:var(--hover)}
.bot-row.sel{background:var(--sel)}
.bot-text{display:grid;min-width:0;line-height:1.25}
.bot-text b{font-family:var(--rounded);font-weight:700;font-size:14px}
.bot-foot .icon-btn{width:24px}
.bot-sub{font-size:11px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bot-sub.action{color:var(--accent);font-weight:500}
.bot-sub.red{color:var(--red);font-weight:500}
.sidebar.dim .bot-foot{opacity:1}

/* header = mobile chat header */
.toolbar{padding-left:14px}
.tb-who{display:flex;align-items:center;gap:10px;min-width:0;padding:4px 10px 4px 4px;border-radius:12px;text-align:left}
.tb-who:hover{background:var(--hover)}
.tb-title h1{font-family:var(--rounded);font-weight:700;font-size:15.5px;letter-spacing:0}
.tb-cue{font-size:11.5px;color:var(--accent);font-weight:500}
.tb-cue.red{color:var(--red)}
.sidebar.dim .new-space{opacity:.45}
.tb-cue.quiet{color:var(--ink3);font-weight:400}
.page-t{padding-left:8px}

/* InlineNotice */
.notice-wrap{flex:none;padding:10px 16px 0}
.strip{border:0;border-radius:14px;min-height:44px;padding:7px 8px 7px 14px;max-width:none;font-size:13px}
.strip.amber{background:var(--side);color:var(--ink)}
.strip.red{background:var(--red-bg);color:var(--ink)}
.strip.amber .strip-ic{color:var(--accent)}.strip.red .strip-ic{color:var(--red)}
.blocked{color:var(--ink2)}

/* conversation */
.msg.bot{padding-left:0}
.msg.bot.start{margin-top:14px}
.grp-time{display:block;font-size:11px;color:var(--ink3);margin:0 0 3px}
.bubble{background:var(--bubble);color:var(--on-bubble);border-radius:17px;padding:7px 13px 8px}
.nc-badge{background:var(--side);border-color:transparent;color:var(--ink);border-radius:999px;padding:2px 8px}
.nc-badge .ic{color:var(--accent)}
.working-line{color:var(--ink2);font-size:12.5px;margin-top:12px}
.answered .ic{color:var(--green)}
.card.req{background:var(--sel);border:1px solid color-mix(in srgb,var(--accent) 55%,transparent);border-radius:16px;padding:14px 16px 14px;box-shadow:none;margin:10px 0}
.req-label{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;color:var(--accent)}
.req-label .ic{--qb-ink:var(--sel)}
.card.req h3{font-size:14.5px;font-weight:650;margin:6px 0 2px}
.card.req p{color:var(--ink);font-size:13px;margin:0}
.card.req .req-cmd{margin:10px 0 0;background:var(--content);border:0}
.req-acts{justify-content:flex-start;gap:8px;margin-top:12px}
.choice{height:34px;padding:0 15px;border-radius:12px;background:var(--content);color:var(--accent);font-weight:600;font-size:13px}
.choice:hover{background:var(--field)}
.choice.go{background:var(--accent);color:var(--on-accent)}
.choice.go:hover{background:var(--pressed)}
.req-free{display:flex;gap:8px;align-items:center;margin-top:10px}
.req-free input{flex:1;min-width:0;height:34px;border:0;border-radius:12px;background:var(--content);padding:0 12px;font-size:13px}
.req-free input:focus{box-shadow:0 0 0 3px var(--focus)}
.card.req .blocked{display:flex;margin-top:8px}
.send-round{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:var(--on-accent);flex:none}
.send-round .ic{stroke-width:2}
.send-round:hover:not(:disabled){background:var(--pressed)}
.send-round:disabled{opacity:.32}
.send-round.small{width:30px;height:30px}
.send-round:focus-visible{border-radius:50%}

/* page miniatures */
.file-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px;margin:12px 0 4px}
.file-cards.end{display:flex;justify-content:flex-end;margin:0}
.file-cards.end .file-card{width:156px}
.file-card{display:flex;flex-direction:column;background:var(--side);border:1px solid var(--line);border-radius:14px;overflow:hidden;text-align:left;min-width:0}
.file-card:hover{border-color:var(--line2)}
.file-card:focus-visible{border-radius:14px}
.fc-page{display:block;height:100px;padding:12px 14px 0;overflow:hidden}
.page-mini{display:block;height:100%;background:var(--sheet);border-radius:5px 5px 0 0;box-shadow:0 0 0 .5px rgba(31,31,28,.16),0 2px 8px rgba(31,31,28,.08);overflow:hidden;padding:9px 10px;color:#3A3732}
.page-mini.k-image{padding:0}
.page-mini img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.pm-text{display:grid;gap:2.5px;font:7.5px/1.3 -apple-system,system-ui,sans-serif}
.pm-text>*{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm-text b{font-size:9px;font-weight:700;color:#1F1F1C;margin-bottom:1px}
.pm-row{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;border-bottom:.5px solid #E4E0D8;padding-bottom:1px}
.pm-row i{font-style:normal;overflow:hidden;text-overflow:ellipsis}
.pm-row.h{font-weight:700;color:#1F1F1C}
.pm-text em{display:block;height:3.5px;border-radius:2px;background:#E6E2DA;margin-top:3px}
.pm-text em:nth-child(even){width:76%}
.pm-html b{font:400 10.5px/1.2 Georgia,serif;white-space:normal}
.pm-sw{display:grid!important;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:4px}
.pm-sw i{display:block;height:20px;border-radius:2px}
.fc-text{display:grid;padding:7px 10px 8px;background:var(--side);border-top:1px solid var(--line)}
.fc-name{font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-meta{font-size:11px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;padding:12px}
.shelf .file-card{background:var(--content)}.shelf .fc-text{background:var(--content)}

/* composer = mobile's calm box */
.composer-wrap{display:flex;flex-direction:column;gap:8px}
.composer-wrap>*{width:100%;max-width:700px;margin:0 auto}
.composer{border-radius:18px;border-color:var(--line2)}
.composer textarea{padding:12px 14px 4px}
.cmp-bar{padding:4px 8px 8px 7px;gap:4px}
.icon-btn.add{border-radius:50%;color:var(--ink2)}
.model-chip{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 9px;border-radius:999px;color:var(--ink2);font-size:12.5px;font-weight:500}
.model-chip:hover{background:var(--hover);color:var(--ink)}
.name-field{display:block;height:34px;border:0;border-radius:12px;background:var(--side);padding:0 14px;font-size:13px}
.name-field:focus{box-shadow:0 0 0 3px var(--focus)}
.name-field::placeholder{color:var(--ink3)}
.drop-hint{border-radius:17px}

/* new space = mobile fresh page */
.fresh{margin:auto;text-align:center;padding:24px 0 12px;width:100%}
.fresh h2{font-family:var(--rounded);font-weight:800;font-size:26px;margin:14px 0 2px}
.fresh>p{margin:0;color:var(--ink2);font-size:14px}
.away{max-width:440px;margin:26px auto 0;text-align:left;border:0;background:none;padding:0}
.away h3{font-size:11.5px;font-weight:500;color:var(--ink3);margin:0 4px 8px}
.away-note{display:flex;align-items:center;gap:12px;width:100%;padding:11px 14px;border-radius:18px;background:var(--side);margin-bottom:8px;text-align:left}
.away-note:hover{background:color-mix(in srgb,var(--side) 88%,var(--ink))}
.away-q{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--sel);color:var(--accent);font:700 14px/1 var(--rounded);flex:none}
.away-dot{width:28px;display:grid;place-items:center;flex:none}.away-dot i{width:8px;height:8px;border-radius:50%;background:var(--accent)}
.away-text{display:grid;min-width:0}
.away-text b{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.away-text span{font-size:12px;color:var(--ink2)}
.empty-start h2{font-family:var(--rounded);font-weight:700;font-size:19px}

/* bot page */
.bot-head{align-items:flex-start;gap:20px;margin-bottom:28px}
.bot-id{gap:3px;padding-top:4px}
.bot-name{font-family:var(--rounded);font-weight:800;font-size:26px;letter-spacing:0}
.bot-status{font-size:12.5px;color:var(--ink2)}
.bot-status.action{color:var(--accent);font-weight:500}.bot-status.red{color:var(--red);font-weight:500}
.look-anchor{margin-top:6px;align-self:flex-start}
.popover.look{left:-4px;right:auto}
.pop-arrow{left:38px;right:auto}
.grp-h h2{font-size:13px;color:var(--ink)}
.f-row.mem{min-height:38px;padding:5px 8px 5px 14px}
.f-ic{background:var(--content)}
.face-shapes button.on{box-shadow:none;background:var(--sel)}
.recovery h2{font-family:var(--rounded);font-weight:700;font-size:21px}

/* first run */
.as-body h1{font-family:var(--rounded);font-weight:800;font-size:25px;letter-spacing:0}
.f-field.big.rounded{height:42px;border-radius:12px;background:var(--side);box-shadow:none;font:700 19px/1 var(--rounded)}
.f-field.big.rounded:focus{box-shadow:0 0 0 3px var(--focus)}
.f-hint{font-size:11.5px;color:var(--ink2)}
.setup-prev b{font-family:var(--rounded);font-weight:700;font-size:17px}
.as-steps li.as-face-foot b{font-family:var(--rounded)}
.prov-row{padding:14px 16px}
.cmd-field code{background:var(--content);box-shadow:none}

/* ================= System-native layer (Mac) ================= */
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",system-ui,sans-serif}
/* push buttons, popups and fields look like AppKit controls */
.btn{border-radius:6px;padding:0 11px;background:var(--btn);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow);font-weight:400}
.btn.small{padding:0 9px}
.btn.primary{background:var(--accent);color:var(--on-accent);font-weight:500;box-shadow:inset 0 .5px 0 rgba(255,255,255,.2),0 0 0 .5px rgba(0,0,0,.12),0 .5px 1.5px rgba(0,0,0,.18)}
.btn:not(.primary):hover:not(:disabled){background:var(--btn);filter:brightness(.97)}
.btn.quiet{background:transparent;box-shadow:none;color:var(--accent)}
.btn.quiet:hover:not(:disabled){background:var(--hover);filter:none}
.popup{border-radius:6px;background:var(--btn);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow)}
.seg-ctl,.seg-ctl button{border-radius:7px}.seg-ctl button{border-radius:5px}
.link{color:var(--accent)}
/* sidebar: source list with a solid tint selection (focused window) */
.sidebar{background:var(--side);-webkit-backdrop-filter:saturate(1.6) blur(30px);backdrop-filter:saturate(1.6) blur(30px)}
.new-space{color:var(--accent);font-weight:500;border-radius:7px;height:28px}
.row.space{border-radius:7px;min-height:42px;padding:5px 8px 6px}
.row.need{background:transparent}
.sidebar .row.sel,.sidebar .row.sel:hover,.sidebar .row.need.sel,.new-space.sel,.bot-row.sel{background:var(--accent);color:var(--on-accent)}
.sidebar .row.sel .row-sub,.sidebar .row.sel .row-time,.sidebar .row.sel .row-trail,.sidebar .row.sel .row-pin,.sidebar .row.sel .row-lead,.sidebar .row.sel .row-sub.need,.new-space.sel kbd,.bot-row.sel .bot-sub{color:var(--on-accent)}
.sidebar .row.sel .row-sub,.sidebar .row.sel .row-time,.bot-row.sel .bot-sub{opacity:.85}
.sidebar .row.sel .dot-unread{background:var(--on-accent)}
.sidebar .row.sel .row-sub.need .ic{--qb-ink:var(--accent)}
.row-sub.need .ic{--qb-ink:var(--side)}
.row.space.is-main .row-title{font-weight:600;font-size:13px}
.bot-text b{font-weight:600;font-size:13px}
.bot-row{border-radius:7px}
.sb-head h2{font-weight:700;font-size:11px;color:var(--ink3)}
/* header: face + title + cue */
.tb-who{border-radius:7px}
.tb-title h1{font-weight:700;font-size:15px;letter-spacing:-.01em}
.toolbar{background:var(--content)}
/* notice: a standard Mac banner on a grey material */
.strip{border-radius:10px;background:var(--group);box-shadow:inset 0 0 0 .5px var(--line)}
.strip.red{background:var(--red-bg)}
.strip.amber .strip-ic{color:var(--amber)}
/* conversation */
.bubble{border-radius:16px}
.card.req{background:var(--group);border:.5px solid var(--line2);border-radius:12px;box-shadow:none}
.req-label .ic{--qb-ink:var(--group)}
.card.req .req-cmd{background:var(--content);box-shadow:inset 0 0 0 .5px var(--line)}
.choice{height:24px;padding:0 12px;border-radius:6px;background:var(--btn);color:var(--ink);font-weight:400;font-size:13px;box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow)}
.choice:hover{background:var(--btn);filter:brightness(.97)}
.choice.go{background:var(--accent);color:var(--on-accent);font-weight:500;box-shadow:inset 0 .5px 0 rgba(255,255,255,.2),0 0 0 .5px rgba(0,0,0,.12)}
.choice.go:hover{background:var(--pressed);filter:none}
.req-free input{height:28px;border-radius:7px;background:var(--field);box-shadow:inset 0 0 0 .5px var(--field-line)}
.req-free .send-round{width:24px;height:24px}
.file-card{background:var(--group);border:.5px solid var(--line2);border-radius:10px}
.fc-text{background:var(--group);border-top:.5px solid var(--line)}
.fc-page{background:linear-gradient(var(--group),var(--group))}
.shelf .file-card,.shelf .fc-text{background:var(--content)}
.nc-badge{background:transparent;color:var(--amber);border:0;padding:0;font-weight:600}
.nc-badge .ic{color:var(--amber)}
.composer{border-radius:12px;border-color:var(--line2);box-shadow:0 1px 2px rgba(0,0,0,.04)}
.composer:focus-within{border-color:color-mix(in srgb,var(--accent) 50%,var(--line2));box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 22%,transparent)}
.send-round{width:26px;height:26px}
.name-field{border-radius:8px;background:var(--field);box-shadow:inset 0 0 0 .5px var(--field-line)}
.model-chip{border-radius:6px}
.away-note{border-radius:10px;background:var(--group);box-shadow:inset 0 0 0 .5px var(--line)}
.away-q{background:var(--accent);color:var(--on-accent);font:700 14px/1 -apple-system,system-ui}
.fresh h2,.bot-name,.as-body h1{font-weight:700;letter-spacing:-.02em}
.fresh h2{font-size:28px}
.bot-name{font-size:26px}
.as-body h1{font-size:24px}
.empty-start h2,.recovery h2,.setup-prev b{font-weight:700}
/* settings-like groups */
.grp-box{background:var(--group);border:.5px solid var(--line2);border-radius:10px}
.grp-h h2{font-size:13px;font-weight:700;color:var(--ink)}
.f-ic{border-radius:6px;background:var(--content)}
.f-field.big.rounded{border-radius:7px;background:var(--field);box-shadow:inset 0 0 0 .5px var(--field-line);font:600 17px/1 -apple-system,system-ui;height:34px}
.face-shapes button.on{background:var(--sel);box-shadow:inset 0 0 0 2px var(--accent)}
.as-steps li.cur{background:transparent;color:var(--ink)}
.cur .as-mark{box-shadow:inset 0 0 0 4.5px var(--accent)}
.done .as-mark{background:var(--green)}
.pill.amber{background:var(--sel);color:var(--accent)}
.ok,.save{color:var(--green-ink)}
.answered .ic{color:var(--green-ink)}
.led{background:var(--green)}
.switch{border-radius:10px}
.prov-ic.claude{background:#C96442}
.thumb .fold{background:linear-gradient(to bottom left,var(--paper) 50%,#d6d6db 50%)}
.d-title{font-weight:700}

/* finish picker: a native segmented control (placeholder picker; W20 owns the real one) */
.face-materials{display:inline-flex;background:var(--search);padding:2px;border-radius:7px;gap:2px}
.face-materials button{height:22px;padding:0 14px;border-radius:5px;font-size:12px;color:var(--ink2)}
.face-materials button.on{background:var(--btn);color:var(--ink);box-shadow:0 0 0 .5px var(--btn-line),var(--btn-shadow)}
.setup-fields .face-materials{align-self:flex-start}
.phone .face-materials{display:flex;border-radius:9px}.phone .face-materials button{flex:1;height:30px;font-size:14px;border-radius:7px}

@media (max-width:1000px){
  .assistant{grid-template-columns:170px minmax(0,1fr)}
  .setup-grid{grid-template-columns:minmax(0,1fr) 150px;gap:18px}
  .as-body{padding:26px 26px 18px}
  .conv,.page{padding-left:20px;padding-right:20px}
  .composer-wrap{padding-left:20px;padding-right:20px}
  .away li button{grid-template-columns:120px minmax(0,1fr) auto}
}
.f-area{field-sizing:content;min-height:4lh;max-height:16lh}
@media (max-height:660px){.assistant{height:100%}.as-body{padding-top:22px}}
@media (prefers-reduced-motion: reduce){.wdots i,.spin,.md.streaming>:last-child::after{animation:none}.progress i{animation:none;width:60%}}
`;
