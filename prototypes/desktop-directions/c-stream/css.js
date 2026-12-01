// PROTOTYPE ONLY. Direction C — Stream. Tokens, then surfaces in reading order.
// PROTOTYPE ONLY. Direction C — Stream, shared by Mac and phone. Dark-first; the accent is the bot's own colour.

const DARK = `
  --paper:#0F0F10; --surface:#19191B; --surface-2:#252528; --raise:#1B1B1E; --sunk:#0A0A0B;
  --ink:#F3F1EC; --ink-2:#BCB8B0; --muted:#8F8B84; --line:rgba(255,255,255,.075);
  --scrim:rgba(0,0,0,.55); --danger:#FF7A6B; --warn:#F2B35B; --ok:#62D08F;
  --accent-text:color-mix(in oklab, var(--accent) 78%, #fff);
  --accent-tint:color-mix(in oklab, var(--accent) 21%, var(--paper));
  --accent-wash:color-mix(in oklab, var(--accent) 11%, var(--paper));
  --pressed:color-mix(in oklab, var(--accent) 85%, #fff);
  --shadow:0 30px 80px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.06);
  --shadow-sm:0 10px 30px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.06);
  --paperdoc:#F4F1EA;
  color-scheme:dark;`;

export const CSS = `
:root{
  --paper:#F7F5F0; --surface:#EEEBE4; --surface-2:#E4E0D7; --raise:#FFFFFF; --sunk:#EFECE6;
  --ink:#191816; --ink-2:#4D4A44; --muted:#6F6B63; --line:rgba(25,24,22,.08);
  --scrim:rgba(38,32,24,.26); --danger:#B42318; --warn:#94580A; --ok:#2F7D4F;
  /* The accent is the bot's colour (set live by useAccent); everything below derives from it. */
  --accent:#f97316; --on-accent:#141210;
  --accent-text:color-mix(in oklab, var(--accent) 58%, #000);
  --accent-tint:color-mix(in oklab, var(--accent) 15%, var(--paper));
  --accent-wash:color-mix(in oklab, var(--accent) 8%, var(--paper));
  --accent-ring:color-mix(in oklab, var(--accent) 55%, transparent);
  --pressed:color-mix(in oklab, var(--accent) 85%, #000);
  --peach:var(--accent-tint);
  --outgoing:var(--accent-tint); --on-outgoing:var(--ink);
  --shadow:0 30px 80px rgba(60,44,24,.20), 0 2px 8px rgba(60,44,24,.08);
  --shadow-sm:0 10px 28px rgba(60,44,24,.12), 0 1px 3px rgba(60,44,24,.08);
  --paperdoc:#FFFDF8;
  --display:ui-serif,"New York","Iowan Old Style",Georgia,serif;
  --sans:-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;
  --mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,monospace;
  --round:ui-rounded,"SF Pro Rounded",system-ui,sans-serif;
  --col:680px;
  color-scheme:light;
}
:root[data-theme="dark"]{${DARK}}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${DARK}}}

*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font:15.5px/1.55 var(--sans);-webkit-font-smoothing:antialiased;overflow:hidden}
#app{height:100%}
button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:inherit}
button:disabled{cursor:default}
input,textarea{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--accent-text);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ic{display:block;flex:none}
kbd,.mono{font-family:var(--mono)}

/* ---------- window ---------- */
.win{height:100vh;min-height:560px;display:grid;grid-template-rows:52px minmax(0,1fr);position:relative;overflow:hidden;background:var(--paper);transition:background .3s}
.lights{display:flex;gap:8px;padding:0 16px 0 18px;flex:none}
.lights i{width:12px;height:12px;border-radius:50%;background:#FF5F57;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)}
.lights i:nth-child(2){background:#FEBC2E}.lights i:nth-child(3){background:#28C840}

/* ---------- top strip ---------- */
.strip{display:flex;align-items:center;gap:6px;padding-right:12px;min-width:0;position:relative;z-index:20}
.chips{display:flex;align-items:center;gap:2px;min-width:0;flex:1 1 auto}
.chip-scroll{display:flex;align-items:center;gap:2px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;min-width:0;padding:5px 40px 5px 4px;margin-left:-4px;
  -webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 56px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 56px),transparent)}
.chip-scroll::-webkit-scrollbar{display:none}
.chip{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border-radius:99px;white-space:nowrap;color:var(--ink-2);font-size:13.5px;font-weight:500;flex:none;position:relative;transition:background .15s,color .15s}
.chip:hover{background:var(--surface);color:var(--ink)}
.chip[aria-current="page"]{background:var(--peach);color:var(--ink);font-weight:600}
.chip.main{padding-left:6px}
.chip.need{background:var(--accent);color:var(--on-accent);font-weight:600}
.chip.need[aria-current="page"]{box-shadow:0 0 0 2px var(--paper),0 0 0 3.5px var(--accent)}
.chip .dot{width:6px;height:6px;border-radius:50%;background:var(--accent);flex:none}
.chip .q{width:17px;height:17px;border-radius:50%;background:var(--on-accent);color:var(--accent);font:800 11px/17px var(--round);text-align:center;flex:none}
.chip.arch{color:var(--muted);font-style:italic}
.work{display:inline-flex;gap:2.5px;flex:none}
.work i{width:4px;height:4px;border-radius:50%;background:var(--accent-text);opacity:.35;animation:wdot 1.2s ease-in-out infinite}
.work i:nth-child(2){animation-delay:.18s}.work i:nth-child(3){animation-delay:.36s}
@keyframes wdot{0%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-2px)}}
.chip.newchip{padding:0 6px 0 14px;background:var(--peach);color:var(--ink)}
.chip.newchip input{border:0;background:none;outline:none;font:500 13.5px var(--sans);color:var(--ink);padding:0;width:auto;min-width:0}
.chip.newchip input::placeholder{color:var(--ink-2)}
.chip.newchip:focus-within{box-shadow:0 0 0 1.5px var(--accent-ring)}
.chip.newchip .hint{font:11px var(--mono);color:var(--muted);padding:0 6px}
.allbtn{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 8px 0 12px;border-radius:99px;color:var(--ink-2);font-size:13px;white-space:nowrap;flex:none}
.allbtn:hover,.allbtn[aria-expanded="true"]{background:var(--surface);color:var(--ink)}
.strip-r{display:flex;align-items:center;gap:2px;flex:none;margin-left:6px}
.cmdk{display:inline-flex;align-items:center;gap:10px;height:30px;padding:0 5px 0 11px;border-radius:99px;background:var(--surface);color:var(--muted);font-size:13px;white-space:nowrap;margin-right:6px;transition:background .15s}
.cmdk:hover{background:var(--surface-2);color:var(--ink-2)}
.cmdk kbd{font:11px/1 var(--mono);color:var(--ink-2);background:var(--paper);padding:5px 7px;border-radius:99px}
.ib{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:var(--ink-2);flex:none;transition:background .15s,color .15s}
.ib:hover{background:var(--surface);color:var(--ink)}
.ib[aria-pressed="true"]{background:var(--surface-2);color:var(--ink)}
.ib.face{width:34px;height:34px}
@media (max-width:1040px){.cmdk .lbl{display:none}.cmdk{padding-left:9px}}
@media (max-width:860px){.allbtn .lbl{display:none}}

/* ---------- body + stage ---------- */
.body{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;min-height:0}
.stage{position:relative;display:flex;flex-direction:column;min-height:0;min-width:0}
.stage>.stream{flex:1}
.stream{overflow-y:auto;overflow-x:hidden;min-height:0;scroll-padding:24px;
  -webkit-mask-image:linear-gradient(transparent,#000 18px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(transparent,#000 18px,#000 calc(100% - 14px),transparent)}
.stream-in{min-height:100%;display:flex;flex-direction:column;width:min(var(--col),calc(100% - 184px));margin:0 auto;padding:10px 0 26px}
@media (max-width:760px){.stream-in{width:calc(100% - 48px)}}
.msgs{margin-top:auto;display:flex;flex-direction:column;gap:22px}

.sp-bar{flex:none;padding:6px 16px 10px;display:flex;flex-direction:column;align-items:center;position:relative;z-index:3}
.sp-row{display:flex;align-items:center;gap:8px}
.sp-id{display:flex;align-items:center;gap:10px;padding:5px 14px 5px 6px;border-radius:99px;max-width:min(520px,70vw);transition:background .15s}
.sp-id:hover{background:var(--surface)}
.sp-id .t{display:flex;flex-direction:column;min-width:0;line-height:1.2}
.sp-id b{font:500 19px/1.15 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-id small{font-size:12px;color:var(--muted)}
.sp-id small.cue{color:var(--accent-text);font-weight:600}
.sp-head{padding:22px 0 34px}
.sp-bar .sp-id .t{transition:opacity .2s,transform .2s}
.sp-bar.big .sp-id .t b{opacity:0}
.sp-bar.big .sp-id .t small{transform:translateY(-9px)}
.sp-head h1{font:400 46px/1.06 var(--display);letter-spacing:-.012em;margin:0;text-wrap:balance}
.sp-meta{margin-top:10px;color:var(--muted);font-size:13px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
.sp-meta span,.sp-meta button{display:inline-flex;align-items:center;gap:6px}
.sp-meta button:hover{color:var(--ink)}
.sp-meta .arch-b{color:var(--accent-text);font-weight:550}

.away{position:relative;align-self:center;display:flex;align-items:center;flex-wrap:nowrap;white-space:nowrap;gap:2px;margin:8px auto 0;padding:4px 4px 4px 14px;border-radius:99px;background:var(--surface);font-size:13px;color:var(--ink-2);width:max-content;max-width:calc(100% - 32px);overflow:hidden}
.away b{font-weight:600;color:var(--ink);margin-right:4px}
.away .it{padding:3px 7px;border-radius:99px;display:inline-flex;align-items:center;gap:6px;color:var(--ink-2)}
.away .it:hover{background:var(--surface);color:var(--ink)}
.away .it .dot{width:6px;height:6px;border-radius:50%;background:var(--accent)}
.away .sep{color:var(--muted)}
.away .x{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;color:var(--muted);margin-left:4px}
.away .x:hover{background:var(--surface);color:var(--ink)}

/* ---------- messages ---------- */
.m-user{align-self:flex-end;max-width:78%;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.bubble{background:var(--outgoing);color:var(--on-outgoing);padding:10px 17px;border-radius:22px 22px 7px 22px;white-space:pre-wrap;font-size:15.5px;line-height:1.5;overflow-wrap:anywhere}
.m-user .tag{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--warn);padding:0 4px}
.m-user .tag i{width:7px;height:7px;border-radius:50%;background:var(--warn)}
.m-user.uncertain .bubble{opacity:.8;outline:1.5px dashed var(--warn);outline-offset:3px}
.ufile{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px 0 6px;border-radius:12px;background:var(--surface);font-size:13px;color:var(--ink-2)}
.ufile:hover{background:var(--surface-2);color:var(--ink)}
.ufile .mini{width:22px;height:22px;border-radius:6px;font-size:7px}

.m-bot{align-self:stretch;max-width:100%}
.md{font-size:16.5px;line-height:1.68;color:var(--ink)}
.md p{margin:0 0 .75em}.md>:last-child{margin-bottom:0}
.md ul{margin:.1em 0 .8em;padding-left:1.15em}.md li{margin:.28em 0;padding-left:.15em}
.md li::marker{color:var(--accent-text)}
.md strong{font-weight:650}
.md h1{font:500 30px/1.15 var(--display);margin:.2em 0 .6em}.md h2{font:600 18px/1.3 var(--sans);margin:1.2em 0 .5em}
.m-bot.streaming .md>:last-child::after{content:"";display:inline-block;width:.42em;height:1.05em;margin-left:3px;vertical-align:-.15em;border-radius:2px;background:var(--accent);animation:caret 1s steps(2) infinite}
@keyframes caret{50%{opacity:0}}

.tool{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:13.5px;padding:2px 8px 2px 2px;margin:-6px 0;border-radius:8px}
.tool:hover{color:var(--ink-2)}
.tool .ic{opacity:.8}
.tool .chv{transition:transform .15s}.tool[aria-expanded="true"] .chv{transform:rotate(90deg)}
.tool-d{margin:-12px 0 -4px 26px;font:12px/1.6 var(--mono);color:var(--muted)}

.event{align-self:center;display:inline-flex;align-items:center;gap:10px;font-size:12.5px;color:var(--muted);padding:4px 14px 4px 6px;border-radius:99px;background:var(--surface)}
.event .ok{color:var(--ok);font-weight:600}

/* requests (approvals + questions) */
.req{display:flex;flex-direction:column;align-items:flex-start;padding:18px 20px 20px;border-radius:26px;background:var(--accent-wash);scroll-margin:24px;--qb-ink:var(--accent-wash)}
.req-l{display:flex;align-items:center;gap:6px;width:100%;font:600 12.5px/1.2 var(--sans);color:var(--accent-text);margin-bottom:8px}
.req-l .n{font:11px var(--mono);color:var(--muted);font-weight:400}
.req-l .link{margin-left:auto;font-family:var(--sans)}
.req h3{font:500 21px/1.25 var(--display);margin:0;letter-spacing:-.005em}
.req p{margin:3px 0 0;color:var(--ink-2);font-size:14.5px}
.cmd{display:block;align-self:stretch;margin-top:12px;font:12.5px/1.5 var(--mono);background:var(--paper);padding:9px 13px;border-radius:12px;color:var(--ink);overflow-x:auto;white-space:pre}
.cmd::before{content:"$ ";color:var(--muted)}
.opts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;align-items:center}
.dock{width:auto;margin-bottom:12px;padding:14px 18px 16px;background:var(--raise);--qb-ink:var(--raise);box-shadow:var(--shadow-sm);animation:rise .24s cubic-bezier(.2,.8,.2,1)}
.dock h3{font-size:18px}
.dock .opts{margin-top:10px}
.req-done{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;font-size:13.5px;color:var(--muted);margin:-4px 0}
.req-done b{color:var(--ink-2);font-weight:600}
.req-done .ic{color:var(--ok)}
.beside{font-size:13px;color:var(--ink-2);display:inline-flex;align-items:center;gap:8px}
.beside .spin{width:12px;height:12px;border-radius:50%;border:2px solid var(--accent-ring);border-top-color:transparent;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:34px;padding:0 16px;border-radius:99px;font-size:14px;font-weight:550;background:var(--surface-2);color:var(--ink);white-space:nowrap;transition:background .15s,filter .15s}
.btn:hover{background:color-mix(in oklab,var(--surface-2) 82%,var(--ink))}
.btn.primary{background:var(--accent);color:var(--on-accent)}
.btn.primary:hover{background:var(--pressed)}
.btn.quiet{background:var(--paper);box-shadow:inset 0 0 0 1px var(--line)}.btn.quiet:hover{background:var(--raise)}
.btn.ghost{background:transparent;color:var(--ink-2)}.btn.ghost:hover{background:var(--surface);color:var(--ink)}
.btn.sm{height:30px;padding:0 13px;font-size:13px}
.btn.lg{height:42px;padding:0 22px;font-size:15px}
.btn:disabled{opacity:.6}
.link{color:var(--accent-text);font-weight:550;font-size:13px}
.link:hover{text-decoration:underline}

/* files on a reply */
.fshelf{display:flex;gap:12px;overflow-x:auto;margin:18px -8px 0;padding:4px 40px 8px 8px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 48px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 48px),transparent)}
.fshelf::-webkit-scrollbar{display:none}
.fcard{flex:none;width:188px;border-radius:20px;background:var(--surface);overflow:hidden;display:flex;flex-direction:column;transition:transform .18s cubic-bezier(.2,.8,.2,1),background .15s}
.fcard:hover{background:var(--surface-2);transform:translateY(-2px)}
.fthumb{height:120px;position:relative;overflow:hidden;background:var(--surface-2)}
.fname{padding:10px 13px 1px;font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fmeta{padding:0 13px 12px;font:11px/1.6 var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.th-img{width:100%;height:100%;object-fit:cover;display:block}
.th-paper{position:absolute;inset:14px 14px -8px;background:var(--paperdoc);color:#2a2724;border-radius:6px 6px 0 0;padding:12px 12px;box-shadow:0 1px 3px rgba(0,0,0,.12);display:flex;flex-direction:column;gap:6px;overflow:hidden}
.th-paper b{font:600 12.5px/1.25 var(--display)}
.th-paper i{display:block;height:5px;border-radius:3px;background:#e7e2d8}.th-paper i:nth-of-type(2n){width:72%}
.th-paper small{font:9px var(--mono);color:#9a948a}
.th-csv table{border-collapse:collapse;font:9.5px/1.3 var(--mono);width:100%}
.th-csv td{padding:2px 3px;border-bottom:1px solid #ece7dd;white-space:nowrap}
.th-csv tr:first-child td{font-weight:700}
.th-web{position:absolute;inset:0;display:grid;place-items:center;background:linear-gradient(135deg,#c89b6d,#efe9df 40%,#4a5a4f 75%,#b5683f)}
.th-web span{display:inline-flex;align-items:center;gap:6px;font:600 11px var(--sans);color:#2a2724;background:rgba(255,253,248,.88);padding:5px 10px;border-radius:99px}
.mini{width:38px;height:38px;border-radius:10px;flex:none;display:grid;place-items:center;font:700 9px var(--mono);letter-spacing:.02em;color:var(--ink-2);background:var(--surface-2);overflow:hidden}
.mini img{width:100%;height:100%;object-fit:cover}
.mini.page{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:2.5px;padding:5px 5px 0;background:var(--paperdoc);color:#2a2724;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.mini.page b{font:700 5.5px/1.15 var(--display);letter-spacing:0;max-height:13px;overflow:hidden;text-align:left;word-break:break-word}
.mini.page i{display:block;height:2px;border-radius:1px;background:#e3ddd2}.mini.page i:nth-of-type(2){width:70%}
.th-web2{background:#f4efe6}
.th-web2 .sws{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.th-paper .sws i{height:26px;width:auto;border-radius:3px}
.made-c .th-paper .sws i{height:14px}
.mini.md-k{background:#E8E1D3;color:#5b4f3c}.mini.csv-k{background:#DCE8DD;color:#355a3c}.mini.html-k{background:#E6DDEF;color:#5b3f78}.mini.pdf-k{background:#F0D9D3;color:#8a3a26}

/* ---------- bottom: dock + presence + composer ---------- */
.bottom{display:grid;grid-template-columns:76px minmax(0,var(--col)) 76px;justify-content:center;padding:0 16px 18px;position:relative;z-index:4}
@media (max-width:760px){.bottom{grid-template-columns:64px minmax(0,1fr) 0}}
.dock{grid-column:2;grid-row:1}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

.presence{grid-column:1;grid-row:2 / span 2;align-self:end;justify-self:start;width:64px;height:64px;border-radius:22px;display:grid;place-items:center;position:relative;margin-bottom:-3px;transition:transform .2s}
.presence:hover{transform:scale(1.04)}
.presence::before{content:"";position:absolute;inset:-10px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in oklab,var(--accent) 26%,transparent),transparent);opacity:.0;transition:opacity .4s}
.presence.live::before{opacity:1}
.status{grid-column:2;grid-row:2;display:flex;align-items:center;gap:10px;min-height:30px;padding:0 8px 7px 10px;font-size:13.5px;color:var(--ink-2);min-width:0}
.status .w{font-weight:550;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.status .w.bad{color:var(--danger)}.status .w.warn{color:var(--warn)}
.status .w.busy{color:var(--accent-text)}
.status .hint{font:11.5px var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.status .hint kbd{font:inherit;color:var(--ink-2)}
.status .btn{height:28px;padding:0 12px;font-size:13px}
.status .hint2{font-size:12.5px;color:var(--muted)}
.status .w.busy{display:inline-flex;align-items:center;gap:6px;--qb-ink:var(--paper)}
.notice{display:flex;align-items:center;gap:9px;padding:4px 4px 4px 11px;border-radius:16px;background:var(--surface);color:var(--ink);font-weight:500;min-width:0}
.notice>.ic{color:var(--accent)}
.notice>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:4px}
.bottom .status{padding-bottom:8px}

.composer{grid-column:2;grid-row:3;position:relative;display:flex;flex-direction:column;border-radius:24px;background:var(--surface);transition:box-shadow .15s,background .3s}
.composer:focus-within{box-shadow:0 0 0 1.5px var(--accent-ring)}
.composer.off{opacity:.75}
.c-row{display:flex;align-items:center;gap:4px;padding:0 8px 8px}
.c-row .grow{flex:1}
form.composer .c-row{padding:8px;align-items:flex-end}
.composer textarea,.composer input.field{flex:1;min-width:0;resize:none;border:0;background:none;color:var(--ink);font:16px/1.5 var(--sans);padding:12px 16px 6px;max-height:168px;outline:none;display:block}
form.composer input.field{padding:7px 6px 7px 10px}
.composer textarea::placeholder,.composer input.field::placeholder{color:var(--muted)}
.c-att{display:flex;gap:6px;padding:10px 10px 0 12px}
.c-att .ufile{background:var(--paper)}
.c-att .ufile .x{margin-left:2px;color:var(--muted)}
.send{width:36px;height:36px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;flex:none;transition:background .2s,transform .12s}
.send:active:not(:disabled){transform:scale(.94)}
.send:disabled{background:var(--surface-2);color:var(--muted)}
.send.go{width:auto;border-radius:99px;height:38px;padding:0 16px 0 18px;display:inline-flex;gap:8px;font-weight:600;font-size:14.5px}
.model{position:relative;flex:none}
.model>button{height:32px;padding:0 8px 0 11px;border-radius:99px;font-size:12.5px;color:var(--ink-2);display:inline-flex;gap:3px;align-items:center;white-space:nowrap}
.model>button:hover,.model>button[aria-expanded="true"]{background:var(--surface-2);color:var(--ink)}
.c-ib{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:var(--ink-2);flex:none}
.c-ib:hover,.c-ib[aria-pressed="true"]{background:var(--surface-2);color:var(--ink)}
.c-note{align-self:center;flex:none;font-size:12.5px;color:var(--ink-2);display:inline-flex;align-items:center;gap:7px;padding:0 6px;white-space:nowrap}
.menu{position:absolute;bottom:calc(100% + 8px);left:0;min-width:210px;padding:6px;border-radius:16px;background:var(--raise);box-shadow:var(--shadow);z-index:30;animation:rise .16s ease-out}
.menu h4{margin:4px 10px 6px;font:500 12px var(--sans);color:var(--muted)}
.menu button{display:flex;align-items:center;gap:10px;width:100%;padding:7px 10px;border-radius:10px;font-size:13.5px}
.menu button:hover,.menu button:focus-visible{background:var(--surface);outline:none}
.menu button .ic{opacity:0}.menu button[aria-checked="true"] .ic{opacity:1;color:var(--accent-text)}

/* ---------- onboarding ---------- */
.say{font:400 34px/1.18 var(--display);letter-spacing:-.012em;margin:0;max-width:580px;text-wrap:balance}
.say.sm{font-size:24px;color:var(--ink-2)}
.lede{margin:12px 0 0;font-size:16.5px;line-height:1.6;color:var(--ink-2);max-width:560px}
.attach{margin-top:22px;padding:16px 18px;border-radius:26px;background:var(--surface);display:grid;gap:10px}
.attach-row{display:grid;grid-template-columns:62px minmax(0,1fr);align-items:center;gap:10px}
.attach-row>span{font-size:13px;color:var(--muted)}
.pick-shapes{display:flex;gap:4px;flex-wrap:wrap}
.pick-shapes button{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;transition:background .15s}
.pick-shapes button:hover{background:var(--surface-2)}
.pick-shapes button.on{background:var(--paper);box-shadow:0 0 0 2px var(--accent)}
.pick-colors{display:flex;gap:9px;flex-wrap:wrap;padding:4px 0}
.pick-colors button{width:26px;height:26px;border-radius:50%;background:var(--c);transition:transform .15s}
.pick-colors button:hover{transform:scale(1.12)}
.pick-colors button.on{box-shadow:0 0 0 2.5px var(--surface),0 0 0 4.5px var(--c)}
.pick-mats{display:flex;gap:6px;flex-wrap:wrap}
.pick-mats button{height:30px;padding:0 14px;border-radius:99px;font-size:13px;font-weight:550;color:var(--ink-2);background:var(--paper)}
.pick-mats button.on{background:var(--accent);color:var(--on-accent)}
.small-note{margin-top:14px;font-size:13px;color:var(--muted)}

.prov{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:22px}
@media (max-width:800px){.prov{grid-template-columns:1fr}}
.pcard{padding:18px 18px 16px;border-radius:24px;background:var(--surface);display:flex;flex-direction:column;gap:10px}
.pcard h4{margin:0;font:500 24px/1.1 var(--display);display:flex;align-items:center;gap:10px}
.pstate{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--ink-2)}
.pstate i{width:8px;height:8px;border-radius:50%;background:var(--warn)}
.pstate.ready i{background:var(--ok)}.pstate.none i{background:var(--muted)}
.pcmd{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 12px;border-radius:12px;background:var(--paper);font:12.5px var(--mono)}
.pcmd code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pcmd .c-ib{width:30px;height:30px}
.pcard .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:auto}
.check-row{display:flex;align-items:center;gap:12px;margin-top:18px}

.launch .stream-in{justify-content:flex-end}
.waking{grid-column:2;grid-row:2 / span 2;align-self:end;font:400 40px/64px var(--display);letter-spacing:-.01em;padding-left:10px;color:var(--ink)}
.waking span{color:var(--muted)}
.halo{position:absolute;left:50%;bottom:-180px;width:900px;height:520px;transform:translateX(-50%);background:radial-gradient(closest-side,color-mix(in oklab,var(--accent) 16%,transparent),transparent);pointer-events:none;animation:breathe 3.2s ease-in-out infinite}
@keyframes breathe{50%{opacity:.6}}

.newp{padding-bottom:6px}
.newp h1{font:400 38px/1.12 var(--display);margin:0;letter-spacing:-.012em}
.newp p{margin:10px 0 0;color:var(--muted);font-size:15px}

/* ---------- shelf drawer ---------- */
.shelf{width:340px;padding:4px 14px 16px 0;min-height:0;display:flex;animation:shelfin .26s cubic-bezier(.2,.8,.2,1)}
@keyframes shelfin{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
.shelf-c{flex:1;min-width:0;border-radius:26px;background:var(--surface);display:flex;flex-direction:column;overflow:hidden}
.shelf-h{display:flex;align-items:center;gap:8px;padding:16px 12px 6px 20px}
.shelf-h h2{margin:0;font:500 26px/1.1 var(--display);flex:1}
.seg{display:flex;gap:2px;padding:3px;border-radius:99px;background:var(--paper);margin:8px 16px 6px}
.seg button{flex:1;height:28px;border-radius:99px;font-size:12.5px;color:var(--ink-2);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 10px}
.seg button[aria-selected="true"]{background:var(--surface-2);color:var(--ink);font-weight:600}
.shelf-l{overflow-y:auto;padding:4px 8px 14px;flex:1}
.shelf-g{font-size:12px;color:var(--muted);padding:12px 12px 4px}
.frow{display:flex;align-items:center;gap:12px;width:100%;padding:8px;border-radius:14px}
.frow:hover{background:var(--surface-2)}
.frow .t{min-width:0;flex:1}
.frow b{display:block;font-weight:550;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.frow small{display:block;font:11px/1.5 var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.empty{padding:30px 18px;color:var(--muted);font-size:14px;text-align:center;line-height:1.5}
@media (max-width:1060px){.shelf{position:absolute;right:0;top:0;bottom:0;z-index:25;padding-left:0}.shelf-c{box-shadow:var(--shadow)}}

/* ---------- overlays ---------- */
.scrim{position:fixed;inset:0;z-index:50;background:var(--scrim);animation:fade .18s ease-out}
.scrim.blur{-webkit-backdrop-filter:blur(16px) saturate(.85);backdrop-filter:blur(16px) saturate(.85)}
.scrim.clear{background:transparent;animation:none}
@keyframes fade{from{opacity:0}}
.center{position:fixed;inset:0;z-index:51;display:grid;place-items:center;pointer-events:none;padding:28px}
.center>*{pointer-events:auto}

.pv{width:min(940px,100%);height:min(660px,100%);background:var(--raise);border-radius:30px;box-shadow:var(--shadow);display:flex;flex-direction:column;overflow:hidden;animation:pop .22s cubic-bezier(.2,.9,.25,1.05)}
@keyframes pop{from{opacity:0;transform:scale(.97) translateY(6px)}to{opacity:1;transform:none}}
.pv-h{display:flex;align-items:center;gap:14px;padding:18px 18px 14px 22px}
.pv-h .t{flex:1;min-width:0}
.pv-h h2{margin:0;font:500 25px/1.15 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv-h p{margin:3px 0 0;font-size:13px;color:var(--muted)}
.pv-h p .mono{font-size:11.5px}
.pv-act{display:flex;gap:4px;align-items:center}
.iso{display:flex;align-items:center;gap:8px;margin:0 22px 12px;padding:8px 12px;border-radius:12px;background:var(--surface);font-size:12.5px;color:var(--ink-2)}
.iso .ic{color:var(--ok)}
.pv-b{flex:1;min-height:0;overflow:auto;margin:0 10px 10px;border-radius:22px;background:var(--sunk);padding:26px 34px;display:flex;flex-direction:column}
.pv-b.full{padding:0;overflow:hidden}
.pv-b .md-doc{max-width:640px;margin:0 auto;width:100%}
.pv-b .md-doc h1{font-size:32px}
.pv-b .pv-html{flex:1;border-radius:22px;min-height:0;height:100%}
.pv-b .pv-csv{font:13.5px var(--mono)}

/* bot page */
.panel{position:fixed;top:58px;left:10px;bottom:10px;width:min(460px,calc(100vw - 20px));z-index:51;background:var(--raise);border-radius:28px;box-shadow:var(--shadow);display:flex;flex-direction:column;overflow:hidden;animation:slidel .26s cubic-bezier(.2,.85,.25,1)}
@keyframes slidel{from{opacity:0;transform:translateX(-28px)}to{opacity:1;transform:none}}
.panel-scroll{overflow-y:auto;flex:1;padding:0 24px 8px;display:flex;flex-direction:column}
.panel-scroll>*{flex:none}
.adv-foot{margin:auto -24px 0;padding-top:18px}
.panel-top{display:flex;justify-content:flex-end;gap:4px;padding:12px 12px 0}
.bp-face{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;margin-top:-10px}
.bp-face .bp-name{text-align:center}
.bp-sec{margin-top:22px}
.bp-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 2px 8px}
.bp-h h3{margin:0;font:500 21px/1.2 var(--display)}
.bp-h .st{font:11px var(--mono);color:var(--muted)}.bp-h .st.ok{color:var(--ok)}
.mem{list-style:none;margin:0;padding:4px;border-radius:18px;background:var(--surface);display:grid}
.mem li{display:flex;align-items:flex-start;gap:10px;padding:9px 10px 9px 12px;font-size:14px;line-height:1.45;border-radius:12px}
.mem li+li{box-shadow:0 -1px 0 var(--line)}
.mem li span{flex:1}
.mem .forget{flex:none;font-size:12.5px;color:var(--muted);padding:2px 8px;border-radius:99px}
.mem .forget:hover{color:var(--danger);background:var(--paper)}
.mem .none{color:var(--muted)}
.made{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.made-c{display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:var(--surface);text-align:left}
.made-c .fthumb{height:76px;display:block}
.made-c .th-paper{inset:9px 9px -6px;padding:7px;gap:4px}
.made-c .th-paper b{font-size:9px}
.made-c .nm{font-size:11.5px;font-weight:600;padding:6px 8px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bp-empty{color:var(--muted);font-size:14px;margin:0}
.adv-sec{margin:26px -24px 0;border-top:1px solid var(--line)}
.adv-link b{display:block;font:600 14.5px var(--sans);color:var(--ink)}
.adv-link small{display:block;font-size:12.5px;color:var(--muted);margin-top:1px}
.adv-row.col{flex-direction:column;align-items:stretch}
.mini-seg{margin:6px 0 2px}
.mini-seg button[aria-checked="true"]{background:var(--surface-2);color:var(--ink);font-weight:600}
.bp-name{font:500 38px/1.1 var(--display);letter-spacing:-.012em;border:0;background:none;outline:none;padding:2px 0;width:100%;border-bottom:1.5px solid transparent;color:var(--ink)}
.bp-name:focus{border-bottom-color:var(--accent-ring)}
.bp-sub{font-size:13.5px;color:var(--muted);display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.bp-look{margin-top:14px;padding:12px 12px 14px;border-radius:20px;background:var(--surface);display:grid;gap:8px}
.bp-look .pick-shapes button{width:44px;height:44px;border-radius:14px}
.tabs{display:flex;gap:2px;margin:22px 0 4px;padding:3px;border-radius:99px;background:var(--surface);overflow-x:auto;scrollbar-width:none}
.tabs button{flex:1 0 auto;height:30px;padding:0 11px;border-radius:99px;font-size:13px;color:var(--ink-2);font-weight:500}
.tabs button[aria-selected="true"]{background:var(--raise);color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.save{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted);margin:12px 2px 8px}
.save .st{font:11px var(--mono)}
.save .st.ok{color:var(--ok)}
.bp-text{width:100%;min-height:200px;border:0;border-radius:18px;background:var(--surface);padding:14px 16px;font:15px/1.6 var(--sans);color:var(--ink);resize:vertical;outline:none}
.bp-text:focus{box-shadow:0 0 0 1.5px var(--accent-ring)}
.bp-list{display:grid;gap:4px}
.bp-item{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--surface)}
.bp-item .t{flex:1;min-width:0}
.bp-item b{display:block;font-weight:600;font-size:14.5px}
.bp-item small{display:block;color:var(--muted);font-size:13px;line-height:1.4;margin-top:1px}
.switch{width:38px;height:23px;border-radius:99px;background:var(--surface-2);position:relative;flex:none;transition:background .2s;box-shadow:inset 0 0 0 1px var(--line)}
.switch::after{content:"";position:absolute;top:2.5px;left:2.5px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.switch[aria-checked="true"]{background:var(--accent)}
.switch[aria-checked="true"]::after{transform:translateX(15px)}
.radio{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border-radius:16px;background:var(--surface);font-size:14.5px}
.radio i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--muted);flex:none}
.radio[aria-checked="true"] i{box-shadow:inset 0 0 0 5px var(--accent)}
.radio small{margin-left:auto;font-size:12.5px;color:var(--muted)}
.adv-link{display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 24px;text-align:left;color:var(--muted)}
.adv-link:hover{color:var(--ink)}
.adv-link .chv{transition:transform .2s}.adv-link[aria-expanded="true"] .chv{transform:rotate(180deg)}
.adv{padding:0 16px 14px;display:grid;gap:2px;animation:rise .18s ease-out}
.adv-row{display:flex;align-items:center;gap:12px;padding:8px 8px;font-size:13.5px}
.adv-row .t{flex:1;min-width:0}
.adv-row small{display:block;font:11.5px/1.5 var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* pairing */
.pair{width:min(760px,100%);background:var(--raise);border-radius:32px;box-shadow:var(--shadow);display:grid;grid-template-columns:auto minmax(0,1fr);gap:34px;padding:34px 34px 30px;position:relative;animation:pop .22s cubic-bezier(.2,.9,.25,1.05)}
.pair .close{position:absolute;top:14px;right:14px}
.qr-card{background:#fff;border-radius:24px;padding:18px;display:grid;place-items:center;box-shadow:0 1px 2px rgba(0,0,0,.08),inset 0 0 0 1px rgba(0,0,0,.05);position:relative;align-self:start}
.qr-card.expired svg{opacity:.12}
.qr-card .exp{position:absolute;inset:0;display:grid;place-items:center;font:600 14px var(--sans);color:#333}
.pair h2{margin:4px 0 8px;font:500 36px/1.08 var(--display);letter-spacing:-.012em;text-wrap:balance}
.pair p{margin:0;color:var(--ink-2);font-size:15px;line-height:1.55}
.pair p.sub2{margin-top:8px;font-size:13.5px;color:var(--muted)}
.count{display:flex;align-items:baseline;gap:8px;margin:18px 0 14px;font-size:13px;color:var(--muted)}
.count b{font:500 22px var(--mono);color:var(--ink);letter-spacing:-.02em}
.routes{display:flex;flex-wrap:wrap;gap:6px;margin-top:18px}
.route{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px 0 9px;border-radius:99px;background:var(--surface);font-size:12.5px;color:var(--ink-2)}
.route .ic{color:var(--ok)}.route.no{color:var(--muted)}.route.no .ic{color:var(--muted)}
.note{display:flex;gap:10px;align-items:flex-start;margin-top:16px;font-size:13px;color:var(--muted);line-height:1.45}
.note .ic{margin-top:2px}
.sim{margin-top:18px;height:32px;padding:0 14px;border-radius:99px;font-size:12.5px;color:var(--muted);box-shadow:inset 0 0 0 1.5px var(--line);border:1.5px dashed var(--surface-2)}
.sim:hover{color:var(--ink)}
.paired{grid-column:1 / -1;text-align:center;padding:16px 10px 6px;display:grid;justify-items:center;gap:12px}
.paired p{max-width:420px}

/* engine down */
.eng{position:absolute;inset:0;z-index:15;display:grid;place-items:center;padding:24px;background:color-mix(in oklab,var(--paper) 72%,transparent);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);animation:fade .2s}
.eng-in{text-align:center;max-width:520px;display:grid;justify-items:center}
.eng h2{font:400 46px/1.08 var(--display);margin:24px 0 10px;letter-spacing:-.015em}
.eng p{margin:0;color:var(--ink-2);font-size:16.5px}
.eng .row{display:flex;gap:8px;margin-top:26px}
.eng pre{margin:20px 0 0;text-align:left;font:12px/1.65 var(--mono);color:var(--ink-2);background:var(--surface);padding:14px 16px;border-radius:16px;white-space:pre-wrap;max-width:480px}

/* palette */
.pal{position:fixed;z-index:61;left:50%;top:76px;transform:translateX(-50%);width:min(640px,calc(100vw - 40px));background:var(--raise);border-radius:24px;box-shadow:var(--shadow);overflow:hidden;animation:palin .18s cubic-bezier(.2,.9,.25,1.05)}
@keyframes palin{from{opacity:0;transform:translateX(-50%) translateY(-6px) scale(.985)}to{opacity:1;transform:translateX(-50%)}}
.pal-in{display:flex;align-items:center;gap:12px;padding:16px 18px 14px 20px}
.pal-in .ic{color:var(--muted)}
.pal-in input{flex:1;min-width:0;border:0;background:none;font:400 20px/1.3 var(--sans);color:var(--ink);outline:none}
.pal-in input::placeholder{color:var(--muted)}
.pal-in kbd{font:11px var(--mono);color:var(--muted);background:var(--surface);padding:4px 7px;border-radius:7px}
.pal-mode{font-size:12.5px;color:var(--accent-text);font-weight:600;white-space:nowrap}
.pal-list{max-height:min(420px,calc(100vh - 220px));overflow-y:auto;padding:0 8px 8px;border-top:1px solid var(--line)}
.pal-g{padding:12px 12px 4px;font-size:12px;color:var(--muted);font-weight:500}
.pal-row{display:flex;align-items:center;gap:12px;width:100%;padding:7px 10px;border-radius:13px;cursor:pointer}
.pal-row[aria-selected="true"]{background:var(--accent-tint)}
.pal-ico{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:var(--surface);color:var(--ink-2);flex:none;font:500 16px var(--display)}
.pal-row[aria-selected="true"] .pal-ico{background:var(--raise)}
.pal-l{flex:1;min-width:0}
.pal-l b{font-weight:550;font-size:14.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pal-l b mark{background:none;color:var(--accent-text);font-weight:700}
.pal-l small{display:block;color:var(--muted);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:-1px}
.pal-k{font:11px var(--mono);color:var(--muted);white-space:nowrap;display:inline-flex;gap:6px;align-items:center}
.pal-k .q{width:17px;height:17px;border-radius:50%;background:var(--accent);color:var(--on-accent);font:800 10.5px/17px var(--round);text-align:center}
.pal-foot{display:flex;gap:18px;padding:10px 20px;font:11px var(--mono);color:var(--muted);background:var(--surface)}
.pal-foot kbd{color:var(--ink-2)}
.pal-none{padding:26px 20px;color:var(--muted);font-size:14px}

/* all spaces */
.allm{position:fixed;z-index:46;top:48px;width:360px;max-height:calc(100vh - 70px);overflow-y:auto;padding:8px;border-radius:22px;background:var(--raise);box-shadow:var(--shadow);animation:rise .16s ease-out}
.allm h4{margin:8px 12px 4px;font:500 12px var(--sans);color:var(--muted)}
.srow{display:flex;align-items:center;gap:12px;width:100%;padding:8px 10px;border-radius:14px}
.srow:hover{background:var(--surface)}
.srow[aria-current="page"]{background:var(--peach)}
.srow .t{flex:1;min-width:0}
.srow b{display:block;font-weight:500;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.srow small{display:block;color:var(--muted);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.srow b.unread{font-weight:700}
.srow small.wait{color:var(--accent-text);display:flex;align-items:center;gap:5px;--qb-ink:var(--raise)}
.srow small.wait .ic{flex:none}
.srow .when{font:11px var(--mono);color:var(--muted);display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.srow .when .q{width:17px;height:17px;border-radius:50%;background:var(--accent);color:var(--on-accent);font:800 10.5px/17px var(--round);text-align:center}
.srow .when .dot{width:7px;height:7px;border-radius:50%;background:var(--accent)}
.allm .newrow{color:var(--accent-text);font-weight:600}
.allm hr{border:0;height:1px;background:var(--line);margin:6px 10px}
.arch-t{display:flex;align-items:center;gap:6px;width:100%;padding:8px 12px;font-size:13px;color:var(--muted);border-radius:12px}
.arch-t:hover{color:var(--ink)}
.arch-t .chv{transition:transform .2s}.arch-t[aria-expanded="true"] .chv{transform:rotate(180deg)}

[tabindex="-1"]:focus{outline:none}
/* toast */
.toast{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:80;padding:9px 16px;border-radius:99px;background:var(--ink);color:var(--paper);font-size:13.5px;font-weight:500;box-shadow:var(--shadow-sm);animation:toast .22s ease-out;white-space:nowrap}
@keyframes toast{from{opacity:0;transform:translate(-50%,8px)}}

@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;
