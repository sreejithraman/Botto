// PROTOTYPE ONLY. Phone layout for Direction C. Tokens, type and components come from css.js.
export const PHONE_CSS = `
html,body{background:var(--paper)}
.ph{position:relative;height:100vh;display:flex;flex-direction:column;overflow:hidden;background:var(--paper)}
.ph-status{flex:none;height:54px;display:flex;align-items:center;justify-content:space-between;padding:4px 30px 0 44px;font:600 17px/1 var(--sans);color:var(--ink);position:relative}
.ph-status b{font-weight:600;letter-spacing:-.01em}
.ph-island{position:absolute;left:50%;top:11px;width:124px;height:36px;margin-left:-62px;border-radius:20px;background:#000}
.ph-sys{display:flex;align-items:center;gap:6px;fill:currentColor;color:var(--ink)}
.ph-home{flex:none;height:30px;display:grid;place-items:center}
.ph-home i{width:136px;height:5px;border-radius:3px;background:var(--ink);opacity:.85}
.ph-main{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}

.ph-chips{flex:none;display:flex;gap:4px;overflow-x:auto;padding:4px 16px 6px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.ph-chips::-webkit-scrollbar{display:none}
.ph-chips .chip{height:32px;font-size:14px}
.ph-chips .ph-plus{width:32px;padding:0;justify-content:center;background:var(--surface);margin-right:24px}
.ph-head{flex:none;display:flex;align-items:center;gap:10px;margin:2px auto 0;padding:5px 12px 5px 6px;border-radius:99px;max-width:calc(100% - 32px);color:var(--ink)}
.ph-head:active{background:var(--surface)}
.ph-head .t{display:flex;flex-direction:column;min-width:0;line-height:1.2;text-align:left}
.ph-head b{font:500 19px/1.15 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-head small{font-size:12px;color:var(--muted)}
.ph-head small.cue{color:var(--accent-text);font-weight:600}
.ph-head>.ic{color:var(--muted)}
.ph-head .t b,.ph-head .t small{transition:opacity .2s,transform .2s}
.ph-head.big .t b{opacity:0}
.ph-head.big .t small{transform:translateY(-9px)}

.ph-stream{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;
  -webkit-mask-image:linear-gradient(transparent,#000 14px,#000 calc(100% - 10px),transparent);mask-image:linear-gradient(transparent,#000 14px,#000 calc(100% - 10px),transparent)}
.ph-col{padding:8px 18px 20px;min-height:100%;display:flex;flex-direction:column}
.ph-stream.setup .ph-col{justify-content:flex-end}
.ph-pull{display:grid;place-items:center;font-size:12.5px;color:var(--muted);overflow:hidden}
.ph-sp-head{padding:14px 0 24px}
.ph-sp-head h1{font-size:36px}
.ph .msgs{gap:18px}
.ph .m-user{max-width:86%}
.ph .bubble{font-size:16px}
.ph .md{font-size:16.5px;line-height:1.6}
.ph .req{padding:16px 16px 16px;border-radius:24px}
.ph .req h3{font-size:20px}
.ph .opts{flex-direction:column;align-items:stretch;align-self:stretch}
.ph .opts .btn{height:42px;font-size:15px}
.ph .opts .btn.ghost{height:36px}
.ph .dock{margin:0 12px 8px;padding:12px 14px 14px}
.ph .dock .opts{flex-direction:row;flex-wrap:wrap}
.ph .dock .opts .btn{height:34px;font-size:14px}
.ph .dock h3{font-size:17px}
.ph .req-l .link{font-size:12.5px}
/* files on a phone are pages, never chips */
.ph .m-user .ufile{flex-direction:column;align-items:flex-start;gap:6px;height:auto;padding:8px 8px 9px;border-radius:16px;width:138px;font-size:12px;font-weight:550}
.ph .m-user .ufile .mini{width:122px;height:150px;border-radius:8px;padding:12px 11px 0;gap:6px}
.ph .m-user .ufile .mini.page b{font-size:12px;max-height:none;line-height:1.25}
.ph .m-user .ufile .mini.page i{height:5px;border-radius:3px}
.ph .fshelf{margin:16px -18px 0;padding:4px 18px 8px}
.ph .fcard{width:160px}
.ph .tool{font-size:13.5px}

.ph-bottom{flex:none;padding:0 0 4px;display:flex;flex-direction:column}
.ph-status-line{display:flex;align-items:center;gap:8px;min-height:24px;padding:0 18px 6px 76px;font-size:13px;color:var(--ink-2);white-space:nowrap;overflow:hidden}
.ph-status-line .w{font-weight:600;color:var(--ink);display:inline-flex;align-items:center;gap:6px;--qb-ink:var(--paper)}
.ph-status-line .w.busy{color:var(--accent-text)}
.ph-status-line .w.warn{color:var(--warn)}
.ph-status-line .hint2{color:var(--muted);font-size:12.5px;overflow:hidden;text-overflow:ellipsis}
.ph-compose-row{display:flex;align-items:flex-end;gap:8px;padding:0 12px 0 10px}
.ph-presence{flex:none;width:56px;height:56px;display:grid;place-items:center;border-radius:20px;margin-bottom:2px}
.ph .composer{flex:1;min-width:0;border-radius:24px}
.ph .composer textarea{font-size:16px;padding:11px 14px 4px}
.ph .composer .c-row{padding:0 6px 6px}
.ph-field{display:block;width:100%;border:0;background:none;outline:none;color:var(--ink);font:16px/1.4 var(--sans);padding:12px 14px 6px}
.ph-field::placeholder{color:var(--muted)}
.ph form.composer .c-row{padding:2px 6px 6px}
.ph .send.go{height:36px;font-size:14px;padding:0 14px 0 16px}
.ph-say{font-size:30px}
.ph-attach{margin-top:18px;padding:14px 12px;display:grid;gap:12px;border-radius:26px}
.ph-attach .pick-shapes{justify-content:space-between}
.ph-attach .pick-shapes button{width:44px;height:48px;border-radius:14px}
.ph-attach .pick-colors{gap:10px;padding:2px 4px}
.ph-attach .pick-colors button{width:28px;height:28px}
.ph-new{justify-content:flex-end}
.ph-new h1{font:400 34px/1.1 var(--display);margin:0}.ph-new p{color:var(--muted);margin:8px 0 0}
.ph-toast{bottom:150px}
.ph .menu{left:0;right:auto}

/* search sheet */
.ph-scrim{position:absolute;inset:0;z-index:40}
.ph-sheet{position:absolute;left:0;right:0;bottom:0;top:58px;z-index:41;background:var(--raise);border-radius:30px 30px 0 0;box-shadow:var(--shadow);display:flex;flex-direction:column;animation:sheetin .32s cubic-bezier(.2,.9,.25,1);transition:transform .2s}
@keyframes sheetin{from{transform:translateY(60%);opacity:.6}to{transform:none;opacity:1}}
.ph-grab{flex:none;height:22px;display:grid;place-items:center;touch-action:none}
.ph-grab i{width:38px;height:5px;border-radius:3px;background:var(--surface-2)}
.ph-sheet-top{display:flex;align-items:center;gap:12px;padding:0 16px 10px}
.ph-search{flex:1;display:flex;align-items:center;gap:8px;height:40px;padding:0 10px 0 12px;border-radius:14px;background:var(--surface);color:var(--muted)}
.ph-search input{flex:1;min-width:0;border:0;background:none;outline:none;font:16px var(--sans);color:var(--ink)}
.ph-search input::placeholder{color:var(--muted)}
.ph-done{font-size:16px;font-weight:600}
.ph-actions{display:flex;gap:8px;padding:2px 16px 12px;overflow-x:auto;scrollbar-width:none}
.ph-actions .btn{height:36px;font-size:14px;flex:none}
.ph-actions .btn .bf{margin-left:-4px}
.ph-sheet-list{flex:1;overflow-y:auto;padding:0 8px 40px;border-top:1px solid var(--line)}
.ph-sheet-list h4{margin:14px 12px 4px;font:500 12.5px var(--sans);color:var(--muted)}
.ph-sheet-list .srow{padding:9px 10px}
.ph-sheet-list .srow b{font-size:15.5px}
.ph-sheet-list .frow small{font-family:var(--sans);font-size:12.5px}

/* full-screen preview */
.ph-pv{position:absolute;top:54px;left:0;right:0;bottom:0;z-index:60;background:var(--raise);display:flex;flex-direction:column;border-radius:22px 22px 0 0;animation:sheetin .28s cubic-bezier(.2,.9,.25,1)}
.ph-pv-bar{display:flex;align-items:center;gap:10px;padding:6px 16px 10px}
.ph-pv-bar .t{flex:1;min-width:0;text-align:center}
.ph-pv-bar b{display:block;font:500 17px var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-pv-bar small{font-size:12px;color:var(--muted)}
.ph-pv .pv-b{margin:0 8px 34px;padding:20px}
.ph-pv .iso{margin:0 12px 10px}
`;
