// PROTOTYPE ONLY. Direction A — "Home" styles. Warm paper, SF Rounded display, soft surfaces, one big face.
export const CSS = String.raw`
:root{
  /* shared with mobile (BottoTheme / MacTheme asset colours) */
  --paper:#FBF9F4; --surface:#F1EEE9; --surface-2:#E9E6DE; --action:#A84000; --pressed:#8F3300; --on-action:#FFFFFF;
  --selection:#F6E3D9; --error:#A61F1F; --outgoing:#1F1F1C; --on-outgoing:#FFFFFF; --running:#33854D; --ink:#1F1F1C;
  --line-2:rgba(31,31,28,.08);
  /* desktop-only, derived */
  --raised:#FFFFFF; --line:rgba(31,31,28,.14); --ink-2:#64605A; --ink-3:#8A857D;
  --sh-1:0 1px 2px rgba(60,40,20,.06),0 0 0 1px rgba(31,31,28,.05);
  --sh-2:0 10px 28px -12px rgba(60,40,20,.22),0 2px 6px rgba(60,40,20,.06);
  --sh-3:0 36px 80px -24px rgba(50,30,10,.38),0 10px 28px rgba(50,30,10,.12);
  --scrim:rgba(40,30,20,.30); --code-bg:rgba(31,31,28,.07); --page:#FFFFFF;
  --halo:rgba(255,150,90,.30);
  --display:ui-rounded,"SF Pro Rounded",-apple-system,BlinkMacSystemFont,system-ui,sans-serif;
  --body:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,monospace;
  color-scheme:light;
}
:root,:root[data-theme="dark"]{
  /* role aliases used by this direction and by shared/face.js */
  --accent:var(--action); --accent-hover:var(--pressed); --on-accent:var(--on-action);
  --peach:var(--selection); --peach-2:var(--selection); --peach-line:color-mix(in srgb,var(--action) 35%,transparent); --peach-ink:var(--action); --sel:var(--selection);
  --danger:var(--error); --ok:var(--running); --muted:var(--ink-3); --bubble:var(--outgoing);
}
:root[data-theme="dark"]{
  --paper:#131211; --surface:#22211F; --surface-2:#2D2B28; --action:#FF8C70; --pressed:#FFA68A; --on-action:#000000;
  --selection:#45291F; --error:#FF6961; --outgoing:#E0DBD1; --on-outgoing:#000000; --running:#73CC85; --ink:#F2EEE8;
  --line-2:rgba(242,238,232,.08);
  --raised:#2A2826; --line:rgba(242,238,232,.14); --ink-2:#B2ACA3; --ink-3:#857F77;
  --sh-1:0 0 0 1px rgba(242,238,232,.06);
  --sh-2:0 14px 34px -14px rgba(0,0,0,.7),0 0 0 1px rgba(242,238,232,.06);
  --sh-3:0 40px 90px -20px rgba(0,0,0,.8),0 0 0 1px rgba(242,238,232,.08);
  --scrim:rgba(0,0,0,.55); --code-bg:rgba(242,238,232,.08); --page:#F1ECE4;
  color-scheme:dark;
}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){
  --paper:#131211; --surface:#22211F; --surface-2:#2D2B28; --action:#FF8C70; --pressed:#FFA68A; --on-action:#000000;
  --selection:#45291F; --error:#FF6961; --outgoing:#E0DBD1; --on-outgoing:#000000; --running:#73CC85; --ink:#F2EEE8;
  --line-2:rgba(242,238,232,.08);
  --raised:#2A2826; --line:rgba(242,238,232,.14); --ink-2:#B2ACA3; --ink-3:#857F77;
  --sh-1:0 0 0 1px rgba(242,238,232,.06);
  --sh-2:0 14px 34px -14px rgba(0,0,0,.7),0 0 0 1px rgba(242,238,232,.06);
  --sh-3:0 40px 90px -20px rgba(0,0,0,.8),0 0 0 1px rgba(242,238,232,.08);
  --scrim:rgba(0,0,0,.55); --code-bg:rgba(242,238,232,.08); --page:#F1ECE4;
  color-scheme:dark;
}}

*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font:14px/1.45 var(--body);-webkit-font-smoothing:antialiased;overflow:hidden}
::selection{background:var(--sel)}
button{font:inherit;color:inherit;cursor:pointer}
button:disabled{cursor:default}
input,textarea{font:inherit;color:inherit}
:focus{outline:none}
:focus-visible{outline:2.5px solid var(--accent);outline-offset:2px;border-radius:10px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.grow{flex:1}
kbd{font:600 10.5px/1 var(--body);padding:3px 5px;border-radius:5px;background:var(--raised);color:var(--ink-3);box-shadow:var(--sh-1)}
.scroll{overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:var(--line) transparent}

/* window */
.win{position:fixed;inset:0;display:grid;grid-template-rows:52px minmax(0,1fr);background:var(--paper);min-width:0}
.body{position:relative;min-height:0;display:grid}
.body>*{min-height:0;min-width:0}

/* toolbar */
.tb{position:relative;display:flex;align-items:center;gap:10px;padding:0 14px 0 20px;border-bottom:1px solid var(--line-2);z-index:20;background:var(--paper)}
.tb-bare{border-bottom-color:transparent;background:transparent}
.lights{display:flex;gap:8px;flex:none}
.lights i{width:12px;height:12px;border-radius:50%;background:#FF5F57;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.18)}
.lights i:nth-child(2){background:#FEBC2E}.lights i:nth-child(3){background:#28C840}
.tb-left{display:flex;align-items:center;gap:2px;margin-left:14px}
.tb-face{width:36px;height:36px;border:0;border-radius:12px;background:transparent;display:grid;place-items:center;padding:0}
.tb-face:hover{background:var(--surface)}
.tb-home{display:flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:0;border-radius:99px;background:transparent;font:650 14px/1 var(--display);color:var(--ink-2)}
.tb-home:hover{background:var(--surface);color:var(--ink)}
.tb-home.on{background:var(--surface);color:var(--ink)}
.badge{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--accent);color:var(--on-accent);font:750 11px/18px var(--display);text-align:center}
.tb-center{position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:38%;min-width:0}
.tb-title{margin:0;display:flex;align-items:center;gap:7px;font:750 15px/1 var(--display);min-width:0}
.tb-title span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-files{display:flex;align-items:center;gap:5px;flex:none;height:24px;padding:0 10px;border:0;border-radius:99px;background:var(--surface);color:var(--ink-2);font-size:12px;font-weight:600}
.tb-files:hover,.tb-files.on{background:var(--surface-2);color:var(--ink)}
.tb-right{margin-left:auto;display:flex;align-items:center;gap:8px}
.tb-jump{display:flex;align-items:center;gap:8px;height:30px;width:200px;padding:0 6px 0 11px;border:0;border-radius:10px;background:var(--surface);color:var(--ink-3);font-size:13px;text-align:left}
.tb-jump span{flex:1}
.tb-jump:hover{background:var(--surface-2);color:var(--ink-2)}
.tb-phone{position:relative;display:flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--line);border-radius:99px;background:transparent;color:var(--ink-2);font-size:13px;font-weight:600}
.tb-phone:hover,.tb-phone.on{background:var(--surface);color:var(--ink)}
.ok-dot{width:7px;height:7px;border-radius:50%;background:var(--ok)}
@media (max-width:1000px){.tb-jump{width:140px}.tb-jump kbd{display:none}}

/* shared controls */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 16px;border:0;border-radius:99px;font:650 13.5px/1 var(--body);white-space:nowrap;transition:background .15s,color .15s}
.btn.sm{height:28px;padding:0 12px;font-size:12.5px}
.btn.lg{height:46px;padding:0 26px;font:750 16px/1 var(--display)}
.btn.primary{background:var(--accent);color:var(--on-accent)}
.btn.primary:hover:not(:disabled){background:var(--accent-hover)}
.btn.primary:disabled{opacity:.45}
.btn.soft{background:var(--surface);color:var(--ink)}
.btn.soft:hover:not(:disabled),.btn.soft.on{background:var(--surface-2)}
.btn.ghost{background:transparent;color:var(--ink-2)}
.btn.ghost:hover{background:var(--surface);color:var(--ink)}
.btn.on-peach{background:var(--raised);color:var(--ink);box-shadow:var(--sh-1)}
.btn.on-peach:hover{background:var(--paper)}
.link{border:0;background:none;padding:2px 4px;color:var(--accent);font-weight:600;font-size:13px;border-radius:6px}
.link:hover{text-decoration:underline;text-underline-offset:3px}
.link.quiet{color:var(--ink-3);display:inline-flex;align-items:center;gap:5px}
.icon-btn{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:10px;background:transparent;color:var(--ink-2)}
.icon-btn:hover{background:var(--surface);color:var(--ink)}
.hint{font-size:12.5px;color:var(--ink-3)}
.beside{font-size:12.5px;font-weight:600;color:var(--peach-ink);white-space:nowrap}
.acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.halo{position:absolute;inset:-18%;border-radius:50%;background:radial-gradient(circle,var(--halo) 0,transparent 66%);pointer-events:none}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.mini-dots{display:inline-flex;gap:2.5px}
.mini-dots i{width:4px;height:4px;border-radius:50%;background:var(--accent);animation:bfdot 1.2s ease-in-out infinite}
.mini-dots i:nth-child(2){animation-delay:.18s}.mini-dots i:nth-child(3){animation-delay:.36s}
.switch{flex:none;position:relative;width:38px;height:22px;padding:0;border:0;border-radius:99px;background:var(--surface-2);transition:background .2s}
.switch i{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .2s}
.switch[aria-checked="true"]{background:var(--accent)}
.switch[aria-checked="true"] i{transform:translateX(16px)}
.catch{position:fixed;inset:0;z-index:60}
.menu{position:fixed;z-index:61;min-width:180px;padding:6px;border-radius:14px;background:var(--raised);box-shadow:var(--sh-3);display:flex;flex-direction:column}
.menu button{display:flex;align-items:center;gap:8px;height:30px;padding:0 10px;border:0;border-radius:8px;background:transparent;text-align:left;font-size:13.5px}
.menu button:hover,.menu button:focus-visible{background:var(--sel);outline:none}
.menu hr{border:0;border-top:1px solid var(--line-2);margin:5px 4px}
.menu .ck{width:14px}
.toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:90;padding:11px 18px;border-radius:99px;background:var(--ink);color:var(--paper);font-weight:600;font-size:13.5px;box-shadow:var(--sh-2);animation:rise .25s ease-out}
@keyframes rise{from{opacity:0;transform:translate(-50%,8px)}}
.beads{display:inline-flex;gap:7px;margin-top:6px}
.beads i{width:8px;height:8px;border-radius:50%;background:var(--accent);opacity:.18;animation:bead 1.5s ease-in-out infinite;animation-delay:calc(var(--i)*.16s)}
.beads.still i{animation:none}.beads.still i:nth-child(-n+2){opacity:1}
@keyframes bead{0%,100%{opacity:.18;transform:scale(.85)}35%{opacity:1;transform:scale(1.1)}}

/* the bot speaks — one pattern for greetings, guidance and errors */
.says{display:flex;align-items:center;gap:22px}
.bubble{position:relative;background:var(--raised);border-radius:22px;padding:16px 20px;box-shadow:var(--sh-2);text-align:left}
.says .bubble::before,.hero-bubble::before{content:"";position:absolute;left:-7px;top:50%;width:16px;height:16px;margin-top:-8px;background:inherit;border-radius:3px 0 0 0;transform:rotate(-45deg);clip-path:polygon(0 0,100% 0,0 100%)}
.says-lg .bubble{max-width:460px;padding:22px 26px}
.says-lg h1{margin:0;font:800 30px/1.1 var(--display);letter-spacing:-.01em}
.says-lg p{margin:8px 0 0;font-size:15.5px;color:var(--ink-2)}
.says-lg .acts{margin-top:18px}
.says-sm{gap:12px}
.says-sm .bubble{display:flex;align-items:center;gap:14px;padding:8px 8px 8px 16px;border-radius:99px;font-size:13.5px;font-weight:600}
.says-sm .bubble::before{left:-5px;width:12px;height:12px;margin-top:-6px}
.log{margin:14px 0 0;padding:12px 14px;border-radius:12px;background:var(--surface);font:11.5px/1.6 var(--mono);color:var(--ink-2);white-space:pre-wrap;max-width:100%}

/* first run */
.win.first{background:var(--paper)}
.fr{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:12px 40px 40px;overflow:auto}
.fr-title{margin:0;font:800 38px/1.1 var(--display);letter-spacing:-.015em}
.fr-sub{margin:8px 0 0;font-size:15.5px;color:var(--ink-2)}
.launch{gap:6px;padding-bottom:70px}
.trio{display:flex;align-items:flex-end;gap:18px;margin-bottom:22px}
.trio-mid{position:relative;display:grid;place-items:center}
.trio-side{opacity:.9}.trio-side.l{transform:translateY(-6px) rotate(-8deg)}.trio-side.r{transform:translateY(-6px) rotate(8deg)}
.wordmark{margin:0;font:850 54px/1 var(--display);letter-spacing:-.025em}
.launch .fr-sub{margin-top:10px}
.launch .beads{margin-top:18px}
.setup-face{position:relative;display:grid;place-items:center;width:180px;height:180px;margin:18px 0 10px}
.setup-name{width:300px;height:52px;border:1.5px solid var(--line);border-radius:16px;background:var(--raised);text-align:center;font:750 22px/1 var(--display);box-shadow:var(--sh-1)}
.setup-name:focus{border-color:var(--accent);outline:none;box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent)}
.face-shapes{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
.face-shapes button{display:grid;place-items:center;width:48px;height:48px;padding:0;border:1.5px solid transparent;border-radius:15px;background:transparent}
.face-shapes button:hover{background:var(--surface)}
.face-shapes button.on{background:var(--raised);border-color:var(--accent);box-shadow:var(--sh-1)}
.face-colors{display:flex;flex-wrap:wrap;justify-content:center;gap:9px}
.face-colors button{width:24px;height:24px;padding:0;border:0;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 1px rgba(0,0,0,.1)}
.face-colors button.on{box-shadow:0 0 0 2.5px var(--paper),0 0 0 4.5px var(--c)}
.setup-shapes{margin-top:22px}
.setup-colors{margin:14px 0 28px}
.provider{gap:28px}
.provider .says-lg .bubble{max-width:430px}
.prov-cards{display:grid;grid-template-columns:repeat(2,minmax(0,330px));gap:16px;text-align:left}
.prov{display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:24px;background:var(--surface)}
.prov header{display:flex;align-items:center;gap:12px}
.prov h2{margin:0;font:750 18px/1.2 var(--display)}
.prov p{margin:0;font-size:13.5px;color:var(--ink-2)}
.prov .prov-state{font-size:13px;margin-top:2px}
.prov .prov-state.warm{color:var(--peach-ink);font-weight:600}
.prov-mark{display:grid;place-items:center;width:40px;height:40px;border-radius:13px;background:#D97757;color:#fff;font:800 19px/1 var(--display)}
.prov-mark.alt{background:var(--ink);color:var(--paper)}
.prov .btn{align-self:flex-start}
.prov .btn.soft,.br-hero .btn.soft{background:var(--raised);box-shadow:var(--sh-1)}
.prov .btn.soft:hover,.br-hero .btn.soft:hover,.br-hero .btn.soft.on{background:var(--paper)}
.cmd{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;border-radius:14px;background:var(--raised);box-shadow:var(--sh-1)}
.cmd code{flex:1;font:13px var(--mono)}
.prov-foot{display:flex;flex-direction:column;align-items:center;gap:10px}
.prov-foot .hint{margin:0}

/* engine trouble */
.center{display:grid;place-items:center;padding:40px;overflow:auto}

/* connection bubble */
.conn{position:absolute;top:64px;left:50%;transform:translateX(-50%);z-index:15;animation:drop .3s ease-out}
@keyframes drop{from{opacity:0;transform:translate(-50%,-6px)}}
.win.offline .room-scroll,.win.offline .home{padding-top:76px}

/* home */
.home{padding:22px 40px 64px}
.home-in{max-width:1000px;margin:0 auto}
.hero{display:flex;flex-direction:column;align-items:center;padding-top:6px}
.hero-pair{display:flex;align-items:center;gap:30px;margin-right:40px}
.hero-face{position:relative;display:grid;place-items:center;width:166px;height:166px;padding:0;border:0;border-radius:50%;background:transparent}
.hero-face:hover .halo{inset:-24%}
.hero-face .halo{transition:inset .3s}
.hero-bubble{max-width:430px;padding:18px 24px 18px}
.hero-bubble h1{margin:0;font:850 34px/1.05 var(--display);letter-spacing:-.015em}
.hero-bubble p{margin:8px 0 0;font-size:15px;line-height:1.45;color:var(--ink-2)}
.ask{width:min(700px,100%);margin-top:22px;padding:14px 14px 12px 22px;border-radius:26px;background:var(--raised);box-shadow:var(--sh-2)}
.ask.ask-new{box-shadow:var(--sh-2),0 0 0 2px color-mix(in srgb,var(--accent) 45%,transparent)}
.ask textarea{display:block;width:100%;border:0;background:transparent;resize:none;padding:6px 0 4px;font:600 19px/1.35 var(--display);max-height:160px}
.ask textarea::placeholder{color:var(--ink-3)}
.ask textarea:focus-visible{outline:none}
.ask-name-row{display:flex;align-items:center;gap:10px;padding:0 0 8px;margin-bottom:4px;border-bottom:1px dashed var(--line)}
.ask-name-row label{font:700 12.5px/1 var(--display);color:var(--accent)}
.ask-name{flex:1;border:0;background:transparent;font-size:14px;padding:4px 0}
.ask-name:focus-visible{outline:none}
.ask-name::placeholder{color:var(--ink-3)}
.ask-row{display:flex;align-items:center;gap:10px;margin-top:8px}
.seg{display:flex;padding:3px;border-radius:99px;background:var(--surface)}
.seg button{display:flex;align-items:center;gap:6px;height:26px;padding:0 11px;border:0;border-radius:99px;background:transparent;color:var(--ink-2);font-size:12.5px;font-weight:600}
.seg button[aria-checked="true"]{background:var(--raised);color:var(--ink);box-shadow:var(--sh-1)}
.seg svg{width:12px;height:12px}
.ask .go{height:36px;padding:0 20px;font:750 14px/1 var(--display)}

.sec{display:flex;align-items:center;gap:8px;margin:0 0 12px;font:750 17px/1.2 var(--display)}
.count{min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--accent);color:var(--on-accent);font:750 11.5px/20px var(--display);text-align:center}
.quiet-note{margin:0;padding:16px 0;color:var(--ink-3);font-size:13.5px}
.band{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(0,1fr);gap:36px;margin-top:38px;align-items:start}
.need-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.need{display:flex;flex-direction:column;gap:10px;padding:16px 18px 16px;border-radius:22px;background:var(--peach);box-shadow:inset 0 0 0 1px var(--peach-line)}
.need-where{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:650;color:var(--peach-ink)}
.need-where time{margin-left:auto;font-weight:500;opacity:.8}
.need h3{margin:0;font:750 17px/1.25 var(--display)}
.need-cmd{display:block;padding:6px 9px;border-radius:9px;background:color-mix(in srgb,var(--raised) 65%,transparent);font:12px/1.4 var(--mono);color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.need-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:auto}
.need-open{margin-left:auto;font-size:12.5px;color:var(--peach-ink)}
.need .beside{margin:0}
.notes{list-style:none;margin:0;padding:0}
.notes li+li .note{border-top:1px solid var(--line-2)}
.note{display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:10px;align-items:start;width:100%;padding:11px 6px;border:0;background:transparent;text-align:left;border-radius:12px}
.note:hover{background:var(--surface)}
.note-mark{display:grid;place-items:center;height:20px}
.note-text{display:flex;flex-direction:column;gap:1px;min-width:0}
.note-text b{font-size:13.5px;font-weight:650}
.note-text span{font-size:13px;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.note time{font-size:11.5px;color:var(--ink-3);padding-top:2px}
.take{display:flex;align-items:center;gap:14px;width:100%;margin-top:14px;padding:14px 16px;border:1.5px dashed var(--peach-line);border-radius:20px;background:transparent;text-align:left}
.take:hover{background:var(--peach)}
.take>span:last-child{display:flex;flex-direction:column;gap:2px;font-size:13px;color:var(--ink-2)}
.take b{font:750 15px/1.2 var(--display);color:var(--ink)}
.take-phone{flex:none;position:relative;width:26px;height:42px;border-radius:7px;border:2px solid var(--ink);display:grid;place-items:center}
.take-phone i{width:12px;height:12px;background:conic-gradient(var(--ink) 25%,transparent 0 50%,var(--ink) 0 75%,transparent 0);background-size:6px 6px;border-radius:1px}

.spaces{margin-top:44px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));grid-auto-rows:136px;grid-auto-flow:dense;gap:14px}
.tile{position:relative;display:flex;flex-direction:column;padding:16px 16px 13px;border-radius:22px;background:var(--surface);transition:background .15s}
.tile:hover{background:var(--surface-2)}
.tile-top{display:flex;flex-direction:column;gap:2px;min-width:0;padding-right:26px}
.tile h3{margin:0;font:750 15.5px/1.25 var(--display);min-width:0}
.tile-open{display:block;max-width:100%;padding:0;border:0;background:none;text-align:left;font:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile-open::after{content:"";position:absolute;inset:0;border-radius:22px}
.tile-open:focus-visible{outline:none}
.tile-open:focus-visible::after{outline:2.5px solid var(--accent);outline-offset:2px}
.tile-pre{margin:6px 0 0;font-size:13px;line-height:1.4;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tile-foot{display:flex;align-items:center;gap:8px;margin-top:auto;font-size:12px;color:var(--ink-3)}
.pinned{color:var(--ink-3);display:grid}
.tile-more{position:absolute;z-index:2;top:10px;right:10px;display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:9px;background:transparent;color:var(--ink-3);opacity:0;transition:opacity .15s}
.tile:hover .tile-more,.tile:focus-within .tile-more,.tile-more[aria-expanded="true"]{opacity:1}
.tile-more:hover{background:var(--raised);color:var(--ink)}
.tag{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 8px 0 6px;border-radius:99px;font-size:11.5px;font-weight:650}
.tag-need{background:var(--accent);color:var(--on-accent)}
.tag-need .q{display:grid;place-items:center;width:12px;height:12px;border-radius:50%;background:var(--on-accent);color:var(--accent);font:800 9px/1 var(--display)}
.tag-work{background:var(--raised);color:var(--ink-2)}
.tag-new{color:var(--accent);padding-left:0}
.tag-unsure{background:var(--peach-2);color:var(--peach-ink)}
.tile-main{grid-column:span 2;grid-row:span 2;padding:22px 22px 16px;background:var(--raised);box-shadow:var(--sh-2)}
.tile-main:hover{background:var(--raised)}
.tile-face{margin-bottom:12px}
.tile-kicker{font-size:12px;font-weight:650;color:var(--accent)}
.tile-main h3{font-size:24px;font-weight:850}
.tile-main .tile-pre{font-size:14.5px;color:var(--ink);-webkit-line-clamp:3;margin-top:8px}
.tile-rename{width:100%;height:28px;padding:0 8px;margin-left:-8px;border:1.5px solid var(--accent);border-radius:9px;background:var(--raised);font:750 15px/1 var(--display)}
.tile-new{align-items:center;justify-content:center;gap:6px;border:1.5px dashed var(--line);background:transparent;color:var(--ink-2);font:700 14.5px/1 var(--display)}
.tile-new:hover{background:var(--surface);color:var(--ink)}
.tile-new kbd{margin-top:4px}
.archived{margin-top:16px}
.arch-list{list-style:none;margin:8px 0 0;padding:0;max-width:520px}
.arch-list li{display:flex;align-items:center;gap:10px;padding:4px 0}
.arch-open{flex:1;display:flex;gap:10px;align-items:baseline;padding:8px 10px;border:0;border-radius:10px;background:transparent;text-align:left;color:var(--ink-2);min-width:0}
.arch-open:hover{background:var(--surface)}
.arch-open b{font-weight:650;color:var(--ink);white-space:nowrap}
.arch-open span{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* room */
.room{position:relative;display:grid;grid-template-rows:minmax(0,1fr) auto}
.room-scroll{padding:26px 32px 18px}
.col{max-width:720px;margin:0 auto}
.intro{display:flex;justify-content:center;margin:0 0 24px}
.intro span{font-size:12px;color:var(--ink-3);padding:4px 12px;border-radius:99px;background:var(--surface)}
.g{margin:0 0 22px}
.g-user{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.ub{max-width:78%;padding:10px 16px;border-radius:22px 22px 7px 22px;background:var(--bubble);font-size:15px;line-height:1.45;white-space:pre-wrap}
.ub.unsure{background:transparent;box-shadow:inset 0 0 0 1.5px var(--peach-line);color:var(--ink-2)}
.u-meta{font-size:11.5px;color:var(--ink-3);padding-right:4px}
.u-files{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.chip-file{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px 0 10px;border:0;border-radius:11px;background:var(--surface);color:var(--ink);font-size:12.5px;font-weight:600}
button.chip-file:hover{background:var(--surface-2)}
.chip-file svg{color:var(--ink-3)}
.chip-file button{display:grid;place-items:center;padding:2px;margin-right:-6px;border:0;background:none;color:var(--ink-3);border-radius:5px}
.g-bot{display:grid;grid-template-columns:30px minmax(0,1fr);gap:14px}
.g-face{padding-top:1px}
.g-body{min-width:0}
.g-says{align-self:stretch;margin:6px 0 0;text-align:left}
.says-inline{width:fit-content;max-width:100%;padding:12px 16px;border-radius:18px;background:var(--peach);box-shadow:inset 0 0 0 1px var(--peach-line)}
.says-inline::before{content:"";position:absolute;left:-6px;top:14px;width:12px;height:12px;background:var(--peach);border-left:1px solid var(--peach-line);border-bottom:1px solid var(--peach-line);transform:rotate(45deg)}
.says-inline p{margin:0 0 10px;font-size:14px;font-weight:600;color:var(--ink)}
.prose{font-size:15.5px;line-height:1.6}
.prose p{margin:0 0 10px}
.prose ul{margin:0 0 10px;padding-left:20px}
.prose li{margin:2px 0}
.prose strong{font-weight:650}
.prose.streaming p:last-child::after{content:"";display:inline-block;width:8px;height:15px;margin-left:3px;vertical-align:-2px;border-radius:2px;background:var(--accent);animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.reply+.reply,.tool+.reply{margin-top:4px}
.tool{display:flex;align-items:center;gap:8px;margin:4px 0 10px;font-size:12.5px;color:var(--ink-3)}
.live-ind{font-size:13.5px;color:var(--ink-2);padding:5px 0}
.req{margin:6px 0 14px;max-width:560px;padding:16px 18px;border-radius:20px;background:var(--peach);box-shadow:inset 0 0 0 1px var(--peach-line)}
.req h3{margin:0;font:750 16.5px/1.3 var(--display)}
.req p{margin:4px 0 0;font-size:13.5px;color:var(--ink-2)}
.req-cmd{display:block;margin:10px 0 0;padding:8px 11px;border-radius:10px;background:color-mix(in srgb,var(--raised) 65%,transparent);font:12.5px/1.4 var(--mono);color:var(--ink)}
.req .acts{margin-top:14px;gap:6px}
.req-done{display:flex;align-items:center;gap:8px;margin:4px 0 10px;font-size:13px;color:var(--ink-3)}
.req-done svg{color:var(--ok)}
.req-done b{font-weight:600;color:var(--ink-2);padding:2px 8px;border-radius:99px;background:var(--surface)}
.pages{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;margin:14px 0 6px}
.page{display:flex;flex-direction:column;gap:3px;padding:0;border:0;background:transparent;text-align:left;min-width:0}
.thumb{display:block;position:relative;height:124px;margin-bottom:7px;border-radius:14px;background:var(--page);box-shadow:var(--sh-2);overflow:hidden;color:#2a2420;transition:transform .2s,box-shadow .2s}
.page:hover .thumb{transform:translateY(-2px);box-shadow:var(--sh-3)}
.page:focus-visible{outline:none}
.page:focus-visible .thumb{outline:2.5px solid var(--accent);outline-offset:3px}
.page-name{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.page-kind{font-size:11.5px;color:var(--ink-3)}
.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.th-doc{display:flex;flex-direction:column;gap:5px;padding:13px 13px 0}
.th-doc b{font:700 10.5px/1.25 Georgia,ui-serif,serif;margin-bottom:3px}
.th-doc i{display:block;height:4px;border-radius:2px;background:#e3ddd4}
.th-doc i.short{width:62%}
.th-table{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:3px;margin-top:5px}
.th-table span{height:8px;border-radius:2px;background:#efe9e0}
.th-table span:nth-child(-n+3){background:#d9cfc1}
.th-pdf b{font-size:10px}
.th-csv{border-collapse:collapse;margin:12px;font:9.5px/1.3 var(--mono);color:#4b433b;width:calc(100% - 24px)}
.th-csv td{padding:2.5px 3px;border-bottom:1px solid #ece6dc}
.th-csv tr.h td{font-weight:700;color:#2a2420}
.th-html{padding:12px}
.th-html b{display:block;font:400 11px/1.2 Georgia,ui-serif,serif;margin-bottom:8px}
.th-html span{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.th-html i{height:30px;border-radius:4px}

.cmp-wrap{padding:0 32px 18px}
.cmp{position:relative;max-width:720px;margin:0 auto;padding:12px 12px 10px 18px;border-radius:24px;background:var(--raised);box-shadow:var(--sh-2)}
.cmp.drag{box-shadow:var(--sh-2),0 0 0 2px var(--accent)}
.drop-hint{position:absolute;inset:0;z-index:3;display:grid;place-items:center;border-radius:inherit;background:color-mix(in srgb,var(--peach) 92%,transparent);color:var(--peach-ink);font:750 15px/1 var(--display);pointer-events:none}
.cmp textarea{display:block;width:100%;border:0;background:transparent;resize:none;padding:4px 0;font-size:15px;line-height:1.45;max-height:180px}
.cmp textarea::placeholder{color:var(--ink-3)}
.cmp textarea:focus-visible{outline:none}
.cmp:focus-within{box-shadow:var(--sh-2),0 0 0 1.5px color-mix(in srgb,var(--accent) 40%,transparent)}
.att{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.cmp-row{display:flex;align-items:center;gap:8px;margin-top:6px;margin-left:-6px}
.hint.drop{font-size:12px}
.model{position:relative}
.chip{display:flex;align-items:center;gap:6px;height:28px;padding:0 11px;border:0;border-radius:99px;background:var(--surface);color:var(--ink-2);font-size:12.5px;font-weight:600}
.chip:hover{background:var(--surface-2);color:var(--ink)}
.menu-up{position:absolute;bottom:36px;right:0;left:auto;top:auto}
.send{display:grid;place-items:center;width:34px;height:34px;padding:0;border:0;border-radius:50%;background:var(--accent);color:var(--on-accent)}
.send:hover:not(:disabled){background:var(--accent-hover)}
.send:disabled{background:var(--surface-2);color:var(--ink-3)}
.send.stop{background:var(--ink);color:var(--paper)}

.empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:40px 0 10px}
.empty-face{position:relative;display:grid;place-items:center;width:130px;height:130px}
.empty h2{margin:14px 0 0;font:800 26px/1.15 var(--display)}
.empty p{margin:6px 0 0;color:var(--ink-2);font-size:14.5px;max-width:420px}
.ideas{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:20px}
.idea{height:36px;padding:0 16px;border:0;border-radius:99px;background:var(--surface);font-size:13.5px;font-weight:600}
.idea:hover{background:var(--surface-2)}
.idea.first{background:var(--peach);color:var(--peach-ink);box-shadow:inset 0 0 0 1px var(--peach-line)}

.drawer{position:absolute;top:12px;right:12px;bottom:12px;z-index:12;width:300px;padding:14px 10px 14px 16px;border-radius:22px;background:var(--raised);box-shadow:var(--sh-3);overflow:auto;animation:slide .22s ease-out}
@keyframes slide{from{opacity:0;transform:translateX(10px)}}
.drawer header{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.drawer h2{margin:0;font:750 16px/1.2 var(--display)}
.drawer h3{margin:14px 0 4px;font-size:12px;font-weight:650;color:var(--ink-3)}
.drawer ul{list-style:none;margin:0;padding:0}
.drow{display:flex;align-items:center;gap:10px;width:100%;padding:8px 8px 8px 4px;border:0;border-radius:12px;background:transparent;text-align:left}
.drow:hover{background:var(--surface)}
.drow>span:last-child{display:flex;flex-direction:column;min-width:0}
.drow b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.drow>span:last-child span{font-size:11.5px;color:var(--ink-3)}
.kind{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:var(--surface);color:var(--ink-2)}
.kind.big{width:40px;height:40px;border-radius:12px}
.kind-markdown{background:#F2E6D8;color:#7A4A1E}.kind-image{background:#E2ECE4;color:#2E6B45}.kind-text{background:#E4EAF2;color:#2F5684}.kind-html{background:#F4E1DA;color:#9A3D1D}.kind-pdf{background:#EDE3EE;color:#714A7A}
:root[data-theme="dark"] .kind{filter:brightness(.78) saturate(1.1)}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .kind{filter:brightness(.78) saturate(1.1)}}

/* overlays */
.scrim{position:fixed;inset:0;z-index:40;background:var(--scrim);animation:fade .2s ease-out}
.scrim.light{background:color-mix(in srgb,var(--scrim) 55%,transparent)}
@keyframes fade{from{opacity:0}}
.sheet{position:fixed;z-index:41;background:var(--raised);box-shadow:var(--sh-3);animation:pop .24s cubic-bezier(.2,.9,.3,1.1)}
@keyframes pop{from{opacity:0;transform:translateY(14px) scale(.985)}}
.pv{top:64px;left:48px;right:48px;bottom:20px;border-radius:26px;display:flex;flex-direction:column;overflow:hidden}
.pv>.pv-body{flex:1;min-height:0}
.pv-head{display:flex;align-items:center;gap:10px;padding:16px 16px 14px 20px;border-bottom:1px solid var(--line-2)}
.pv-t{min-width:0}
.pv-t h2{margin:0;font:750 17px/1.2 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv-t p{margin:2px 0 0;font-size:12.5px;color:var(--ink-3)}
.pv-note{display:flex;align-items:center;gap:7px;margin:0;padding:8px 20px;font-size:12.5px;color:var(--ink-2);background:var(--surface)}
.pv-body{overflow:auto;padding:30px 40px;background:var(--paper)}
.pv-html{padding:0;background:#fff}
.pv-html .pv-html{height:100%;border-radius:0}
.pv-image{display:grid;place-items:center}
.md-doc{max-width:680px;margin:0 auto;font-size:15px;line-height:1.6}
.md-doc h1{font:850 28px/1.15 var(--display);margin:0 0 12px;letter-spacing:-.01em}
.md-doc h2{font:750 18px/1.3 var(--display);margin:22px 0 8px}
.md-doc table{width:100%}
.md-doc th{font-weight:650;color:var(--ink-2);font-size:12.5px}
.pv-csv{background:var(--raised);border-radius:14px;overflow:hidden;box-shadow:var(--sh-1);font-size:14px}
.pv-csv th{background:var(--surface);font-weight:650}

.pair{top:50%;left:50%;width:min(780px,calc(100% - 64px));transform:translate(-50%,-50%);border-radius:28px;display:grid;grid-template-columns:270px minmax(0,1fr);overflow:hidden;animation:popc .24s cubic-bezier(.2,.9,.3,1.1)}
@keyframes popc{from{opacity:0;transform:translate(-50%,-47%) scale(.985)}}
.pair-x{position:absolute;top:14px;right:14px;z-index:2}
.pair-code{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:30px 22px;background:var(--peach)}
.qr-card{display:grid;place-items:center;width:212px;height:212px;border-radius:22px;background:#fff;box-shadow:var(--sh-2)}
.qr-expired{display:grid;place-items:center;width:188px;height:188px;border-radius:12px;background:repeating-linear-gradient(45deg,#f3ece4 0 8px,#fbf7f2 8px 16px);color:#6b5d50;font-weight:650}
.countdown{margin:0;font-size:13px;color:var(--peach-ink)}
.countdown b{font-variant-numeric:tabular-nums}
.center-acts{justify-content:center;gap:6px}
.pair-info{padding:30px 32px 24px}
.pair-info h2{margin:0;font:850 27px/1.1 var(--display);letter-spacing:-.01em;padding-right:30px}
.lede{margin:8px 0 0;font-size:14px;color:var(--ink-2)}
.pair-info h3{margin:20px 0 6px;font-size:12.5px;font-weight:650;color:var(--ink-3)}
.routes,.rows{list-style:none;margin:0;padding:0}
.routes li,.rows li{display:flex;align-items:center;gap:12px;padding:9px 0}
.routes li+li,.rows li+li{border-top:1px solid var(--line-2)}
.rt-mark{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--surface-2);color:var(--on-accent)}
.rt-mark.ok{background:var(--ok);color:#fff}
:root[data-theme="dark"] .rt-mark.ok{color:#0f2a1a}
.rt-t{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
.rt-t b{font-size:13.5px;font-weight:650}
.rt-t span{font-size:12.5px;color:var(--ink-2)}
.notif{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 14px;border-radius:16px;background:var(--surface)}
.notif-i{display:grid;place-items:center;width:30px;height:30px;border-radius:10px;background:var(--raised);color:var(--accent)}
.proto-btn{display:block;margin:16px 0 0;padding:7px 12px;border:1.5px dashed var(--line);border-radius:10px;background:transparent;color:var(--ink-3);font-size:12px;font-weight:600}
.proto-btn:hover{color:var(--ink);border-color:var(--ink-3)}
.pair-done{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;text-align:center;padding:48px 40px 40px;gap:10px}
.pair-done h2{margin:10px 0 0;font:850 28px/1.15 var(--display)}
.pair-done p{margin:0 0 14px;color:var(--ink-2);max-width:420px}

.palette{position:fixed;z-index:51;top:86px;left:50%;transform:translateX(-50%);width:min(580px,calc(100% - 48px));border-radius:22px;background:var(--raised);box-shadow:var(--sh-3);overflow:hidden;animation:popp .2s ease-out}
@keyframes popp{from{opacity:0;transform:translate(-50%,-6px)}}
.scrim.light{z-index:50}
.p-in{display:flex;align-items:center;gap:12px;padding:0 16px 0 20px;height:56px;border-bottom:1px solid var(--line-2);color:var(--ink-3)}
.p-in input{flex:1;border:0;background:transparent;font:600 17px/1 var(--display);color:var(--ink)}
.p-in input::placeholder{color:var(--ink-3)}
.p-in input:focus-visible{outline:none}
.p-list{max-height:380px;overflow:auto;padding:6px 8px 10px}
.p-g{padding:10px 12px 4px;font-size:11.5px;font-weight:650;color:var(--ink-3)}
.p-item{display:flex;align-items:center;gap:10px;height:40px;padding:0 12px;border-radius:12px;cursor:pointer;min-width:0}
.p-item.on{background:var(--sel)}
.p-icon{flex:none;display:grid;place-items:center;width:24px;color:var(--ink-2)}
.p-icon .kind{width:24px;height:24px;border-radius:7px}
.p-label{font-size:14px;font-weight:600;white-space:nowrap}
.p-sub{flex:1;font-size:12.5px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}
.p-dot{width:8px;height:8px;border-radius:50%;background:var(--surface-2)}
.p-dot.on{background:var(--accent)}
.p-none{padding:20px 12px;margin:0;color:var(--ink-3)}

/* bot room */
.botroom{padding:34px 40px 64px}
.br-wrap{max-width:1000px;margin:0 auto;display:grid;grid-template-columns:290px minmax(0,1fr);gap:52px;align-items:start}
.br-hero{position:sticky;top:0;display:flex;flex-direction:column;align-items:center;gap:8px;padding:30px 22px 24px;border-radius:30px;background:var(--surface);text-align:center}
.br-face{position:relative;display:grid;place-items:center;width:160px;height:160px;margin-bottom:4px}
.br-name{width:100%;padding:4px 8px;border:0;border-bottom:1.5px dashed transparent;background:transparent;text-align:center;font:850 30px/1.1 var(--display);letter-spacing:-.01em;border-radius:8px 8px 0 0}
.br-name:hover{border-bottom-color:var(--line)}
.br-name:focus-visible{outline:none;border-bottom-color:var(--accent)}
.br-status{display:flex;align-items:center;gap:7px;margin:0 0 8px;font-size:13px;color:var(--ink-2)}
.st-dot{width:7px;height:7px;border-radius:50%;background:var(--ok)}
.st-dot.st-waiting{background:var(--accent)}.st-dot.st-offline,.st-dot.st-sleeping{background:var(--ink-3)}
.br-look{display:flex;flex-direction:column;gap:12px;margin-top:10px;padding-top:14px;border-top:1px solid var(--line)}
.br-shapes{gap:4px}
.br-shapes button{width:40px;height:40px;border-radius:12px}
.br-colors{gap:8px}
.br-colors button{width:20px;height:20px}
.br-main section{padding:0 0 30px;margin:0 0 30px;border-bottom:1px solid var(--line-2)}
.br-main h2{margin:0;font:800 21px/1.2 var(--display)}
.br-main .sub{margin:4px 0 12px;font-size:13.5px;color:var(--ink-2)}
.br-main section>.rows{margin-top:10px}
.br-main .hint{margin:10px 0 0}
.prose-ed{position:relative}
.prose-ed textarea{display:block;width:100%;resize:none;padding:16px 18px 26px;border:0;border-radius:18px;background:var(--raised);box-shadow:var(--sh-1);font-size:15px;line-height:1.6}
.prose-ed textarea:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 55%,transparent)}
.save{position:absolute;right:14px;bottom:8px;display:flex;align-items:center;gap:4px;font-size:11.5px;color:var(--ink-3)}
.save-saved{color:var(--ok)}
.sk-mark{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:10px;background:var(--peach);color:var(--peach-ink)}
.models{display:flex;flex-wrap:wrap;gap:8px}
.models button{height:34px;padding:0 15px;border:1.5px solid var(--line);border-radius:99px;background:transparent;font-size:13px;font-weight:600;color:var(--ink-2)}
.models button:hover{background:var(--surface)}
.models button[aria-checked="true"]{border-color:var(--accent);background:var(--peach);color:var(--peach-ink)}
.adv summary{display:inline-flex;align-items:center;gap:7px;padding:4px 8px 4px 4px;margin-left:-4px;list-style:none;cursor:pointer;font-size:13.5px;font-weight:600;color:var(--ink-3);border-radius:8px}
.adv summary::-webkit-details-marker{display:none}
.adv summary svg{transform:rotate(-90deg);transition:transform .15s}
.adv[open] summary svg{transform:none}
.adv-rows{margin-top:8px !important}
.mono{font-family:var(--mono);font-size:12px !important}

@media (max-width:1000px){
  .home,.botroom{padding-left:28px;padding-right:28px}
  .band{grid-template-columns:1fr;gap:28px}
  .br-wrap{grid-template-columns:250px minmax(0,1fr);gap:32px}
  .hero-pair{margin-right:0}
}
@media (max-height:680px){.setup-face{width:150px;height:150px;margin:10px 0 4px}.setup-shapes{margin-top:14px}.setup-colors{margin:10px 0 18px}}
@media (prefers-reduced-motion: reduce){*{animation-duration:.01ms !important;transition:none !important}}

/* ---- mobile-aligned components ---- */
.tb-home svg{opacity:.8}
.tb-head{display:flex;align-items:center;gap:9px;min-width:0;max-width:100%;height:44px;padding:0 14px 0 8px;border:0;border-radius:14px;background:transparent;text-align:left}
.tb-head:hover{background:var(--surface)}
.tb-head-t{display:flex;flex-direction:column;min-width:0;line-height:1.15}
.tb-head-t b{font:700 14.5px/1.2 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-head-t small{font-size:11.5px;font-weight:500;color:var(--action);white-space:nowrap}
.tb-jump{width:250px}
@media (max-width:1000px){.tb-jump{width:44px;padding:0;justify-content:center}.tb-jump span,.tb-jump kbd{display:none}}
.needs-label{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--action)}
.req{margin:6px 0 16px;max-width:520px;padding:16px 16px 14px;border-radius:18px;background:var(--selection);box-shadow:inset 0 0 0 1px var(--action)}
.req-top{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.req-top time{margin-left:auto;font-size:12px;color:var(--ink-3)}
.req-where{margin-left:auto;padding:2px 6px;border:0;border-radius:7px;background:transparent;font-size:12px;font-weight:600;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60%}
.req-where:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.req h3{margin:0;font:700 16.5px/1.3 var(--display)}
.req p{margin:4px 0 0;font-size:13.5px;color:var(--ink)}
.req-cmd{display:block;margin:10px 0 0;padding:8px 11px;border-radius:10px;background:color-mix(in srgb,var(--paper) 70%,transparent);font:12.5px/1.4 var(--mono);color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.choices{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.choice{display:flex;align-items:center;gap:12px;min-height:42px;padding:9px 14px;border:0;border-radius:12px;background:var(--paper);color:var(--action);font-size:13.5px;font-weight:600;text-align:left}
.choice span{flex:1}
.choice:hover{background:color-mix(in srgb,var(--paper) 70%,var(--action) 8%)}
.req-answer{display:flex;align-items:flex-end;gap:8px;margin-top:8px}
.req-answer input{flex:1;height:42px;padding:0 12px;border:0;border-radius:12px;background:var(--paper);font-size:13.5px}
.req-answer input::placeholder{color:var(--ink-3)}
.req-answer .send{width:42px;height:42px}
.req .beside{margin:10px 0 0;color:var(--action)}
.req-home{margin:0;max-width:none}
.need-list{align-items:start}
.waiting{display:flex;align-items:flex-start;gap:6px;color:var(--action) !important}
.waiting .qb{flex:none;margin-top:2px}
.tile.unread h3{font-weight:800}
.tile h3{font-weight:650}
.tile-main h3{font-weight:850}
.tile-foot .dot{margin-right:2px}
.note-text b{font-weight:550}.note-text b.unread{font-weight:700}
.note-pre{margin:0;font-size:13px;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.note-dot{margin-top:6px}
.name-note{margin:8px 0 0;font-size:12.5px;color:var(--ink-3)}
.ub{background:var(--outgoing);color:var(--on-outgoing)}
.ub.unsure{background:var(--outgoing);color:var(--on-outgoing);opacity:.55;box-shadow:none}
.g-bot{display:block}
.g-says{display:flex;align-items:flex-start;gap:12px;align-self:stretch;margin-top:8px}
.g-says .bubble{margin-top:2px}
.cmp-row{margin-left:-6px}
.icon-btn.plus{width:32px;height:32px;border-radius:50%;background:var(--surface);color:var(--ink-2)}
.icon-btn.plus:hover{background:var(--surface-2);color:var(--ink)}
.chip{background:transparent;color:var(--ink-3)}
.chip:hover{background:var(--surface)}
.ask .send{width:38px;height:38px}
.sec-row{display:flex;align-items:baseline;justify-content:space-between}
.mem li{align-items:flex-start}
.mem-t{flex:1;font-size:14.5px;line-height:1.45;padding-top:3px}
.forget{opacity:.55}
.mem li:hover .forget,.forget:focus-visible{opacity:1}
.mem-foot{display:flex;align-items:center;gap:12px;margin-top:10px}
.mem-foot .hint{flex:1;margin:0}
.mem-foot .save{position:static}
.br-main .pages{margin-top:14px}
.adv{border-top:0}
.adv summary{display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin:0;border-radius:16px;background:var(--surface);color:var(--ink)}
.adv summary:hover{background:var(--surface-2)}
.adv summary svg{transform:rotate(-90deg)}
.adv[open] summary svg{transform:none}
.adv-t{display:flex;flex-direction:column;gap:1px}
.adv-t b{font-size:14.5px;font-weight:650}
.adv-t span{font-size:13px;font-weight:400;color:var(--ink-2)}
.adv-in{padding:18px 4px 0}
.adv-in h3{margin:0;font:700 15px/1.2 var(--display)}
.adv-in .models{margin-bottom:12px}
.save{font-size:11.5px;color:var(--ink-3)}
.save-saving{color:var(--ink-2)}

/* user attachments as tiny pages; several fan out like a deck (Mac and phone) */
.u-files{display:flex;justify-content:flex-end;padding-right:2px}
.mini-page{display:flex;flex-direction:column;gap:5px;width:104px;padding:0;border:0;background:none;text-align:left;position:relative}
.mini-page .thumb{height:128px;margin:0;border-radius:10px;box-shadow:var(--sh-2)}
.mini-page:hover .thumb{transform:translateY(-2px)}
.mini-name{font-size:11.5px;font-weight:600;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.u-files.fan .mini-page+.mini-page{margin-left:-62px}
.u-files.fan .mini-page:nth-child(odd) .thumb{transform:rotate(-4deg)}
.u-files.fan .mini-page:nth-child(even) .thumb{transform:rotate(3deg)}
`;
