// PROTOTYPE ONLY. Direction A on iPhone: the Mac tokens and components, laid out in one column with iOS chrome.
export const PHONE_CSS = String.raw`
html,body{font-size:15px}
.win.phone{position:fixed;inset:0;display:flex;flex-direction:column;grid-template-rows:none;background:var(--paper);overflow:hidden}
.ph-status{flex:none;height:54px;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0 40px;color:var(--ink)}
.ph-time{font:600 17px/1 var(--body);letter-spacing:-.01em}
.ph-island{display:none}
.ph-icons{display:flex;align-items:center;gap:6px}
.ph-icons svg{fill:currentColor}
.ph-home-ind{flex:none;height:30px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px;background:var(--paper)}
.ph-home-ind i{width:134px;height:5px;border-radius:3px;background:var(--ink);opacity:.85}
.ph-nav{flex:none;position:relative;display:flex;align-items:center;gap:8px;height:52px;padding:0 14px}
.ph-nav-home{justify-content:space-between;padding:0 18px 0 20px}
.ph-brand{font:850 24px/1 var(--display);letter-spacing:-.02em}
.ph-round{display:grid;place-items:center;width:38px;height:38px;padding:0;border:0;border-radius:19px;background:var(--surface);color:var(--ink-2)}
.ph-round svg{width:17px;height:17px}
.ph-files{display:flex;align-items:center;gap:4px;width:auto;min-width:38px;padding:0 11px;margin-left:auto;font-size:13px;font-weight:650}
.ph-back{display:flex;align-items:center;gap:5px;height:44px;padding:0 4px;border:0;background:none;color:var(--action);font-size:17px}
.ph-back .badge{margin-left:1px}
.ph-head{position:absolute;left:50%;top:4px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:190px;height:44px;padding:0 8px;border:0;border-radius:14px;background:none;text-align:left}
.ph-head .tb-head-t b{font-size:15px}
.ph-head .tb-head-t small{font-size:12px}
.ph-nav-title{position:absolute;left:50%;transform:translateX(-50%);max-width:200px;font:700 16.5px/1.2 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-nav-pad{margin-left:auto}
.ph-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:4px 20px 28px;scrollbar-width:none}
.ph-scroll::-webkit-scrollbar{display:none}

/* Home */
.ph-hero{display:flex;align-items:center;gap:16px;margin-top:4px}
.ph-hero-face{position:relative;flex:none;display:grid;place-items:center;width:104px;height:104px;padding:0;border:0;border-radius:50%;background:none}
.phone .hero-bubble{flex:1;min-width:0;padding:14px 16px;border-radius:20px}
.phone .hero-bubble h1{font-size:26px}
.phone .hero-bubble p{font-size:14px;line-height:1.4;margin-top:6px}
.phone .ask{width:100%;margin-top:18px;padding:12px 12px 10px 16px;border-radius:22px}
.phone .ask textarea{font-size:18px}
.phone .ask-row{gap:6px}
.phone .ask .hint,.phone .ask-in{display:none}
.phone .seg button{padding:0 10px;height:30px;font-size:13px;white-space:nowrap}
.phone .seg button > svg{display:none}
.phone .ask .link{white-space:nowrap}
.phone .ask .link{font-size:13.5px}
.ph-sec{margin-top:30px}
.phone .sec{font-size:19px;margin-bottom:12px}
.ph-sec-head{display:flex;align-items:baseline;justify-content:space-between}
.ph-sec-head .link{font-size:15px}
.ph-carousel{display:flex;gap:12px;margin:0 -20px;padding:0 20px 6px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 20px;scrollbar-width:none}
.ph-carousel::-webkit-scrollbar{display:none}
.ph-slide{flex:0 0 306px;scroll-snap-align:start}
.ph-slide:only-child{flex-basis:100%}
.ph-list{list-style:none;margin:0;padding:0;border-radius:18px;background:var(--raised);box-shadow:var(--sh-1);overflow:hidden}
.ph-list+.ph-list{margin-top:12px}
.ph-list li+li .ph-row{background-image:linear-gradient(var(--line-2),var(--line-2));background-size:calc(100% - 64px) 1px;background-position:right top;background-repeat:no-repeat}
.ph-row{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;min-height:62px;padding:10px 16px 10px 14px;border:0;background:transparent;text-align:left;-webkit-touch-callout:none;user-select:none}
.ph-row:active{background:var(--surface)}
.ph-row-lead{display:grid;place-items:center;width:36px;color:var(--ink-3)}
.ph-row-t{display:flex;flex-direction:column;gap:2px;min-width:0}
.ph-row-t b{font-size:16px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-row.unread .ph-row-t b{font-weight:700}
.ph-row-pre{margin:0;font-size:14px;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.ph-row-pre.waiting{display:flex;-webkit-line-clamp:unset}
.ph-row-pre.waiting span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-row-trail{align-self:start;padding-top:5px}
.ph-row-trail time{font-size:13px;color:var(--ink-3)}
.ph-row .tile-rename{margin:0}
.ph-arch{margin:12px 2px 0;font-size:14px}
.ph-hint{margin:18px 8px 0;font-size:12.5px;color:var(--ink-3);text-align:center}

/* A Space */
.ph-room{padding:12px 16px 10px}
.phone .ub{max-width:84%;font-size:16px}
.phone .prose{font-size:16px}
.phone .req{max-width:none}
.phone .choice{min-height:46px;font-size:15px}
.phone .pages{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.phone .thumb{height:118px}
.phone .cmp-wrap{padding:6px 10px 2px}
.phone .cmp{border-radius:24px;padding:10px 10px 8px 16px}
.phone .cmp textarea{font-size:16.5px}
.phone .g-says .bubble{flex:1}
.phone .empty{padding-top:24px}

/* Pip's page */
.ph-bot{padding:0}
.phone .botroom{padding:6px 16px 40px;overflow:visible}
.phone .br-wrap{grid-template-columns:1fr;gap:28px}
.phone .br-hero{position:static;padding:22px 18px 20px;border-radius:26px}
.phone .br-face{width:140px;height:140px}
.phone .br-main section{padding-bottom:24px;margin-bottom:24px}
.phone .br-main h2{font-size:20px}
.phone .forget{opacity:1}
.phone .prose-ed textarea{font-size:16px}
.phone .models button{height:38px}

/* Sheets: the phone's menus */
.ph-scrim{position:fixed;inset:0;z-index:40;background:var(--scrim);animation:fade .2s ease-out}
.ph-sheet{position:fixed;z-index:41;left:8px;right:8px;bottom:8px;max-height:78%;overflow:auto;padding:8px 14px 16px;border-radius:30px;background:var(--raised);box-shadow:var(--sh-3);animation:sheet .28s cubic-bezier(.2,.9,.3,1)}
.ph-sheet.tall{top:58px}
.ph-sheet:focus{outline:none}
@keyframes sheet{from{transform:translateY(40px);opacity:0}}
.ph-grabber{display:block;width:36px;height:5px;margin:0 auto 12px;border-radius:3px;background:var(--line)}
.ph-sheet-t{margin:0 0 10px;text-align:center;font-size:13px;color:var(--ink-3)}
.ph-acts{border-radius:16px;background:var(--surface);overflow:hidden}
.ph-act{display:block;width:100%;height:54px;border:0;background:transparent;color:var(--action);font-size:17px}
.ph-acts .ph-act+.ph-act{border-top:1px solid var(--line-2)}
.ph-act.danger{color:var(--error)}
.ph-act.cancel{margin-top:8px;border-radius:16px;background:var(--surface);font-weight:650}
.ph-act:active{background:var(--surface-2)}
.ph-sheet-head{display:flex;align-items:center;justify-content:space-between;margin:0 4px 12px}
.ph-sheet-head h2{margin:0;font:750 18px/1.2 var(--display)}
.ph-sheet-head .link,.ph-search .link{font-size:16px}
.ph-sheet .ph-list{background:var(--surface);box-shadow:none}
.ph-sheet .ph-row .kind{width:34px;height:34px}
.ph-file-list .ph-row{grid-template-columns:36px minmax(0,1fr)}
.ph-search{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--ink-3)}
.ph-search input{flex:1;height:40px;padding:0 12px;border:0;border-radius:12px;background:var(--surface);font-size:16px;color:var(--ink)}
.ph-search input:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--action) 50%,transparent)}
.ph-g{margin:16px 4px 8px;font-size:13px;font-weight:650;color:var(--ink-3)}

/* Full-screen preview */
.ph-preview{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;background:var(--raised);animation:sheet .25s ease-out}
.ph-done{font-size:17px;font-weight:650}
.ph-preview .ph-round{margin-left:auto}
.ph-pv-meta{margin:0 0 8px;text-align:center;font-size:12.5px;color:var(--ink-3)}
.ph-preview .pv-body{flex:1;min-height:0;overflow:auto;padding:20px 18px}
.ph-preview .pv-note{padding:8px 16px}
.ph-preview .md-doc h1{font-size:24px}
.ph-preview .ph-home-ind{background:var(--raised)}

.ph-toast{bottom:92px;max-width:340px;text-align:center;border-radius:18px;line-height:1.35}
.phone .conn{top:112px;width:max-content;max-width:calc(100% - 24px)}
`;
