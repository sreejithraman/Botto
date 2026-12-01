// PROTOTYPE ONLY. A·3 (W6-D3): the Mac sidebar, the iPhone pages, panel and bar of pinned Spaces, and Allo.
// Loaded only by a-home-sidebar.html and a-home-tabs-phone.html, after style.js (and switcher-style.js for the cards).
export const ONE_CSS = String.raw`
/* Allo: calmer roundness for reading and UI, warmer and display-cut for names and titles. */
:root{
  --display:"Allo",ui-rounded,"SF Pro Rounded",-apple-system,BlinkMacSystemFont,system-ui,sans-serif;
  --body:"Allo",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --one-ease:cubic-bezier(0.22,1,0.36,1);
  --rond-text:"ROND" 40; --rond-display:"ROND" 90,"opsz" 32;
}
body{font-variation-settings:var(--rond-text)}

/* ---------- Mac: sidebar + pane ---------- */
.win.sw-sidebar{grid-template-rows:none;grid-template-columns:272px minmax(0,1fr)}
.one-side{position:relative;z-index:12;display:flex;flex-direction:column;min-height:0;background:color-mix(in srgb,var(--surface) 62%,var(--paper));border-right:1px solid var(--line-2)}
.one-side-top{flex:none;height:46px;display:flex;align-items:center;padding-left:18px}
.one-home{display:flex;align-items:center;gap:10px;height:40px;margin:2px 10px 0;padding:0 12px 0 14px;border:0;border-radius:12px;background:transparent;color:var(--ink);font:650 14.5px/1 var(--body);text-align:left}
.one-home svg{width:16px;height:16px;color:var(--ink-2)}
.one-home span:first-of-type{flex:1}
.one-home:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.one-home.on{background:var(--raised);box-shadow:var(--sh-1)}
.one-side-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 10px 12px;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
.one-label{margin:16px 12px 5px;font:650 11.5px/1 var(--body);letter-spacing:.02em;color:var(--ink-3)}
.one-list ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:1px;border-radius:12px}
.one-gap{margin-top:8px!important}
.one-li{position:relative}
.one-row{position:relative;width:100%;display:flex;align-items:center;gap:9px;height:40px;padding:0 10px 0 8px;border:0;border-radius:12px;background:transparent;color:var(--ink);font:600 14px/1.2 var(--body);text-align:left}
.one-row:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.one-row.on{background:var(--raised);box-shadow:var(--sh-1)}
.one-row.menu-for{box-shadow:inset 0 0 0 2px var(--peach-line)}
.one-row:focus-visible{outline:2.5px solid var(--accent);outline-offset:-2.5px;border-radius:12px}
.one-lead{position:relative;flex:none;display:grid;place-items:center;width:var(--lead,32px);height:var(--lead,32px);border-radius:50%}
.one-lead.ring{box-shadow:inset 0 0 0 2px var(--accent)}
.one-lead.plus{width:32px;height:32px;border-radius:10px;background:var(--raised);box-shadow:var(--sh-1);color:var(--ink-2)}
.one-icon{display:grid;place-items:center;width:100%;height:100%;border-radius:10px;background:var(--raised);font-size:16px}
.one-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.one-main{font-size:11.5px;font-weight:600;color:var(--ink-3)}
.one-trail{font-size:11.5px;font-weight:650;white-space:nowrap}
.one-trail.needs{color:var(--peach-ink)}
.one-trail.cue{color:var(--accent)}
.one-ret{margin-left:2px}
.one-create .one-t{color:var(--ink-2);font-weight:600}
.one-create.strong{background:var(--sel);color:var(--peach-ink)}
.one-create.strong .one-t{color:var(--peach-ink);font-weight:700}
.one-more{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:9px;background:var(--raised);box-shadow:var(--sh-1);color:var(--ink-2);opacity:0;transition:opacity .15s}
.one-li:hover .one-more,.one-li:focus-within .one-more{opacity:1}
.one-li:hover .one-row .one-trail,.one-li:hover .one-row .dot,.one-li:focus-within .one-row .one-trail,.one-li:focus-within .one-row .dot{visibility:hidden}
.one-grip{position:absolute;left:0;top:50%;transform:translateY(-50%);display:grid;gap:2px;opacity:0;transition:opacity .15s}
.one-grip i{width:3px;height:3px;border-radius:50%;background:var(--ink-3)}
.one-li:hover .one-grip,.one-row:focus-visible .one-grip{opacity:1}
.one-li[draggable="true"]{cursor:grab}
.one-li.drop-before::before{content:"";position:absolute;z-index:2;top:-1.5px;left:12px;right:12px;height:3px;border-radius:2px;background:var(--accent)}
.one-pinned.drop-end,.one-others.drop-here{box-shadow:inset 0 0 0 2px var(--peach-line)}
.one-foot{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px 12px;border-top:1px solid var(--line-2)}
.one-round{position:relative;flex:none;display:grid;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:50%;background:var(--raised);box-shadow:var(--sh-1);color:var(--ink-2)}
.one-round:hover:not(:disabled),.one-round.on{color:var(--ink);background:var(--surface)}
.one-round:disabled{opacity:.4}
.one-round:has(.n),.one-round:has(span){display:flex;gap:5px;width:auto;padding:0 12px;border-radius:18px;font-size:13px;font-weight:650}
.one-round .ok-dot{position:absolute;top:6px;right:6px}
.one-search{flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:36px;padding:0 6px 0 12px;border-radius:18px;background:var(--raised);box-shadow:var(--sh-1);color:var(--ink-3);cursor:text}
.one-search:focus-within{box-shadow:var(--sh-1),0 0 0 2px var(--accent)}
.one-search>svg{flex:none}
.one-search input{flex:1;min-width:0;height:100%;border:0;background:transparent;font-size:14px;color:var(--ink)}
.one-search input::placeholder{color:var(--ink-3)}
.one-search input:focus-visible{outline:none}
.one-search kbd{flex:none}
.one-clear{display:grid;place-items:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:var(--surface);color:var(--ink-2)}
.one-menu-pop kbd{margin-left:auto}
.one-menu-pop button span{flex:1}

.one-pane{position:relative;min-width:0;min-height:0;display:grid;grid-template-rows:minmax(0,1fr)}
.one-corner{position:absolute;z-index:15;top:12px;right:16px;display:flex;gap:8px}
.one-home-pane{padding-top:34px}
.sw-sidebar .room-scroll{padding-top:132px}
.sw-sidebar .room .drawer,.sw-sidebar .drawer{top:60px}

/* Muse-style header: the face floats at the top centre, the name in a small pill over it */
.one-head{position:absolute;z-index:6;top:0;left:0;right:0;height:124px;display:flex;justify-content:center;align-items:flex-start;padding-top:12px;pointer-events:none;background:linear-gradient(var(--paper) 58%,color-mix(in srgb,var(--paper) 0%,transparent))}
.one-head>*{pointer-events:auto}
.one-face{position:relative;display:flex;flex-direction:column;align-items:center;padding:0;border:0;border-radius:22px;background:none}
.one-face .halo{inset:-10% 0 30%}
.one-face:focus-visible{outline-offset:4px}
.one-name{position:relative;z-index:1;margin-top:-12px;display:flex;flex-direction:column;align-items:center;gap:1px;max-width:260px;padding:5px 13px 6px;border-radius:99px;background:color-mix(in srgb,var(--raised) 90%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:var(--sh-1)}
.one-name b{max-width:234px;font:720 14.5px/1.1 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.one-name small{font-size:11px;font-weight:650;line-height:1.1;color:var(--accent)}

/* The message pill: one slim row until you type, then the full composer */
.cmp-wrap.pill .cmp{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;padding:6px 6px 6px 7px;border-radius:26px}
.cmp-wrap.pill .cmp-row{display:contents}
.cmp-wrap.pill .att{order:-3;flex-basis:100%;margin:4px 4px 6px}
.cmp-wrap.pill .cmp textarea{order:0;flex:1 1 0;min-width:0;padding:7px 6px}
.cmp-wrap.pill .cmp-row>*{order:1}
.cmp-wrap.pill .cmp-row>.icon-btn.plus{order:-1}
.cmp-wrap.pill .cmp:not(.typed) .model,.cmp-wrap.pill .cmp:not(.typed) .grow{display:none}
.cmp-wrap.pill .cmp.typed{padding:10px 8px 8px 10px}
.cmp-wrap.pill .cmp.typed textarea{order:-2;flex-basis:100%;padding:4px 8px 8px}
.cmp-wrap.pill .cmp.typed .grow{display:block;flex:1}
.cmp-fake{display:flex;align-items:center;gap:6px;width:100%}
.cmp-fake .ph{flex:1;padding:7px 6px;color:var(--ink-3);font-size:16.5px;line-height:1.45}
.cmp-fake .send{background:var(--surface-2);color:var(--ink-3)}

/* ---------- iPhone ---------- */
.one-phone{position:relative;flex:1;min-height:0;overflow:hidden;--p:0;--pw:328px}
.one-stage{position:absolute;inset:0;overflow:hidden;transform:translate3d(calc(var(--p) * var(--pw)),0,0)}
.one-track{display:flex;gap:14px;height:100%;transform:translate3d(calc(-100% - 14px),0,0)}
.one-cur{flex:0 0 100%;min-width:0;height:100%}
.one-page{position:relative;flex:0 0 100%;min-width:0;height:100%;display:flex;flex-direction:column;background:var(--paper)}
.one-cur>.one-page{height:100%}
.one-page.empty{background:transparent}
.one-scroll.ph-room{flex:1;padding:108px 64px 12px 16px;touch-action:pan-y pinch-zoom}
.phone .one-head{height:112px;padding-top:6px}
.phone .one-name{max-width:210px}
.phone .one-name b{max-width:186px}
.one-menu{position:absolute;left:14px;top:12px}
.one-files{position:absolute;right:14px;top:12px}
.one-zone{flex:none;padding:4px 62px 8px 8px;touch-action:pan-y}
.phone .one-zone .cmp-wrap{padding:0}
.phone .cmp-wrap.pill .cmp{border-radius:25px}
.phone .cmp-wrap.pill .icon-btn.plus{width:36px;height:36px}
.phone .cmp-wrap.pill .send{width:36px;height:36px}
.one-phone.sliding,.one-phone.sliding *{user-select:none;-webkit-user-select:none}
.one-pins{position:absolute;z-index:8;right:8px;bottom:8px;display:flex;flex-direction:column;gap:3px;padding:4px;border-radius:26px;background:color-mix(in srgb,var(--raised) 88%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:var(--sh-2)}
.one-pin{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:transparent}
.one-pin.on{background:var(--surface-2)}
.one-pin:focus-visible{outline-offset:0;border-radius:50%}
.one-pins-sep{display:block;height:1px;margin:2px 9px;background:var(--line)}
.one-scrim{position:absolute;inset:0;z-index:18;background:#000;opacity:calc(var(--p) * .14);pointer-events:none;transform:translate3d(calc(var(--p) * var(--pw)),0,0)}
.one-phone.open .one-scrim{pointer-events:auto}
.one-panel{position:absolute;z-index:20;top:0;bottom:0;left:0;width:var(--pw);display:flex;flex-direction:column;background:var(--paper);transform:translate3d(calc((var(--p) - 1) * 100%),0,0);box-shadow:calc(var(--p) * 10px) 0 30px -18px rgba(0,0,0,calc(var(--p) * .35))}
.one-panel-title{align-self:flex-start;margin:6px 10px 0;padding:6px 12px;border:0;border-radius:14px;background:none;font:850 30px/1.05 var(--display);letter-spacing:-.01em;color:var(--ink);text-align:left}
.one-panel-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 10px 12px;scrollbar-width:none}
.phone .one-row{height:50px;gap:11px;font-size:16.5px;padding:0 10px}
.phone .one-label{font-size:12.5px;margin:18px 12px 6px}
.phone .one-trail{font-size:12.5px}
.phone .one-lead.plus{width:36px;height:36px}
.phone .one-create .one-t{white-space:normal;line-height:1.2}
.phone .one-create{height:auto;min-height:50px;padding-top:6px;padding-bottom:6px}
.one-panel:focus{outline:none}
.one-scroll .req{scroll-margin-top:118px}
.phone .one-foot{padding:10px 12px 10px;border-top:1px solid var(--line-2)}
.phone .one-round{width:44px;height:44px}
.phone .one-search{height:44px;border-radius:22px}
.phone .one-search input{font-size:17px}
/* Last, and forced, because every font shorthand in style.js resets font-variation-settings. */
body *{font-variation-settings:var(--rond-text)!important}
h1,h2,h3,.sec,.hero-bubble h1,.one-name b,.one-panel-title,.swc-t,.one-home span,.tb-head-t b,.br-hero h1,.empty h2{font-variation-settings:var(--rond-display)!important}
body :is(pre,code,kbd){font-variation-settings:normal!important}
`;
