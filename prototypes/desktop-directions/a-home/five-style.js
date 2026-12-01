// PROTOTYPE ONLY. A·5 (W6-D6): the rail that morphs into the sidebar (Mac, and iPad at touch sizes), and the
// iPhone's native tab bar. Loaded after FOUR_CSS by a-home-dock.html, a-home-ipad.html and a-home-tabbar-phone.html.
export const FIVE_CSS = String.raw`
:root{--sys:-apple-system,"SF Pro Text",BlinkMacSystemFont,system-ui,sans-serif}
/* Liquid Glass, as close as CSS gets: a thin tint, a strong blur, a light rim and a soft lift */
.glass,.nat-bar,.nat-pill .cmp{background:color-mix(in srgb,var(--raised) 58%,transparent);-webkit-backdrop-filter:blur(18px) saturate(1.8);backdrop-filter:blur(18px) saturate(1.8);
  box-shadow:0 10px 30px -12px rgba(0,0,0,.24),0 0 0 .5px rgba(0,0,0,.07),inset 0 0 0 .5px rgba(255,255,255,.6),inset 0 1px 0 rgba(255,255,255,.5)}
:root[data-theme="dark"] :is(.nat-bar,.nat-pill .cmp){box-shadow:0 10px 30px -12px rgba(0,0,0,.7),0 0 0 .5px rgba(255,255,255,.08),inset 0 0 0 .5px rgba(255,255,255,.12),inset 0 1px 0 rgba(255,255,255,.08)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) :is(.nat-bar,.nat-pill .cmp){box-shadow:0 10px 30px -12px rgba(0,0,0,.7),0 0 0 .5px rgba(255,255,255,.08),inset 0 0 0 .5px rgba(255,255,255,.12),inset 0 1px 0 rgba(255,255,255,.08)}}

/* ---------- Mac: one surface, rail ⇄ sidebar ---------- */
/* One shape for the rail and the open panel: the same radius (--surface-r), the same gap from the window (--rail-x),
   the same shadow. Continuous corners where the browser draws them (corner-shape); round ones elsewhere. */
.five-mac{--top-edge:0px}
.five-pane{position:absolute;top:0;right:0;bottom:0;left:var(--reserve)}
.five-mac.open .five-pane{left:calc(var(--sbw) + var(--rail-x) * 2)}
.five-side{position:absolute;z-index:12;top:calc(var(--top-edge) + var(--rail-x));bottom:var(--rail-x);left:var(--rail-x);width:var(--sbw);visibility:hidden;opacity:0;
  border:0;border-radius:var(--surface-r);corner-shape:squircle;overflow:hidden;box-shadow:var(--sh-2)}
.five-mac .five-rail.r4,.five-skin,.five-skin::before{border-radius:var(--surface-r);corner-shape:squircle}
/* The traffic lights sit on the panel's top bar, level with its toggle and clear of its corner */
.five-mac .four-lights{top:calc(var(--rail-x) + 17px);left:calc(var(--rail-x) + 18px)}
/* Inside the panel nothing meets the edge square: the foot's divider is inset like the rows */
.five-side .one-foot{position:relative;border-top:0}
.five-side .one-foot::before{content:"";position:absolute;top:0;left:12px;right:12px;height:1px;background:var(--line-2)}
.five-side .one-side-scroll{scrollbar-width:none}
.five-mac.open .five-side{visibility:visible;opacity:1}
.five-side-top{flex:none;height:46px;display:flex;align-items:center;justify-content:flex-end;padding:0 10px}
.five-toggle{display:grid;place-items:center;width:44px;height:40px;padding:0;border:0;border-radius:14px;background:transparent;color:var(--ink-2)}
.five-toggle:hover{background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}
.five-toggle:focus-visible{outline:2.5px solid var(--accent);outline-offset:1px}
.five-rail-wrap{display:contents}
.five-rail.r4{top:50%;left:var(--rail-x);transform:translate3d(0,-50%,0);transition:none}
.five-mac.open .five-rail{visibility:hidden;opacity:0}
/* While morphing: a skin carries the surface; the pins and the toggle fly; everything else fades or rises */
.five-skin{position:absolute;z-index:11;display:none;pointer-events:none;
  background:color-mix(in srgb,color-mix(in srgb,var(--surface) 62%,var(--paper)) calc(var(--p) * 100%),color-mix(in srgb,var(--raised) 86%,transparent));
  -webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}
.five-skin::before{content:"";position:absolute;inset:0;box-shadow:var(--sh-2)}
.five-mac.morphing .five-skin{display:block}
.five-mac.morphing .five-side{visibility:visible;opacity:1;background:transparent;box-shadow:none;z-index:13}
.five-mac.morphing .five-rail{visibility:visible;opacity:1;background:transparent;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;z-index:13}
/* The toggles stay focusable (focus moves to them mid-morph), so they go transparent rather than hidden */
.five-mac.morphing .five-rail .ic,.five-mac.morphing .five-side .one-pinned .ic{visibility:hidden}
.five-mac.morphing :is(.five-rail .r4-side,.five-side .five-toggle){opacity:0}
.five-mac.morphing .five-rail .r4-sep{opacity:var(--r)}
.five-mac.morphing .five-rail .r4-dot{opacity:max(0,1 - var(--p) * 5)} /* gone before its icon leaves it behind */
.five-mac.morphing .five-rail .r4-item.on::before{opacity:var(--r)}
.five-mac.morphing .five-rail .r4-item.on{background:color-mix(in srgb,var(--surface-2) calc(var(--r) * 100%),transparent);transition:none} /* no lag: a hidden rail's highlight would linger */
.five-mac.morphing .five-rail .r4-tip,.five-mac.morphing .one-grip,.five-mac.morphing .one-more{display:none}
.five-mac.morphing .five-side .one-pinned .one-row{transform:translate3d(var(--dx,0px),var(--dy,0px),0)}
.five-mac.morphing .five-side .one-pinned .one-row>:not(.one-lead,.one-grip){opacity:var(--p);transform:translate3d(var(--ex,0px),var(--ey,0px),0)}
.five-mac.morphing .five-side .four-lead.ring::after{opacity:var(--q)}
.five-mac.morphing .five-side .one-row.on{background:color-mix(in srgb,var(--raised) calc(var(--q) * 100%),transparent);box-shadow:none}
.five-mac.morphing .five-side :is(.one-home,.one-label,.one-others,.one-gap,.one-foot){opacity:var(--q)} /* in place, once the surface holds them whole */
.five-fly-wrap{position:absolute;inset:0;z-index:14;pointer-events:none}
.five-fly{position:absolute;inset:0;pointer-events:none;display:none}
.five-mac.morphing .five-fly{display:block}
.fly{position:absolute;left:0;top:0;display:grid;place-items:center;transform-origin:0 0;will-change:transform}
.fly-tg{color:var(--ink-2)}
/* Reduced motion: the two states crossfade in place (!important beats style.js's blanket transition reset) */
.five-mac.xfade .five-side,.five-mac.xfade .five-rail{transition:opacity .2s ease,visibility 0s linear .2s!important}
.five-mac.xfade.open .five-side,.five-mac.xfade:not(.open) .five-rail{transition:opacity .2s ease,visibility 0s!important}
/* Drag to pin: a line in the Pinned group */
.five-line{position:fixed;z-index:69;display:none;height:3px;border-radius:2px;background:var(--accent);pointer-events:none}
.five-scrim{position:absolute;inset:0;z-index:13;background:rgba(0,0,0,.14);opacity:0;pointer-events:none}
.open .five-scrim{opacity:1;pointer-events:auto}
.morphing .five-scrim{opacity:var(--p)}

/* ---------- iPad: the Mac's surface at touch sizes, under a status bar ---------- */
.five-ipad .five-pane{top:24px;z-index:0} /* its own layer, so the scrim and the sidebar sit over all of it */
.five-ipad{--top-edge:24px} /* the status bar is the iPad's top edge */
.five-ipad .five-rail.r4{top:calc(50% + 12px);width:var(--rail-w);gap:6px}
.five-ipad .r4-side{width:52px;height:48px;border-radius:16px}
.five-ipad .r4-item,.five-ipad .r4-slot{width:52px;height:52px;border-radius:18px}
.five-ipad .r4-item.on::before{top:14px;bottom:14px}
.five-ipad .r4-dot{top:3px;right:3px}
.five-ipad .five-side-top{height:58px;padding:0 12px}
.five-ipad .five-toggle{width:52px;height:48px;border-radius:16px}
.five-ipad .one-home{height:48px;font-size:16px}
.five-ipad .one-row{height:48px;font-size:15.5px}
.five-ipad .one-create{min-height:48px}
.five-ipad .one-more{display:none} /* touch: long-press (or a pointer's context menu) opens the row's menu */
.five-ipad .one-round{width:44px;height:44px}
.five-ipad .one-search{height:44px;border-radius:22px}
.five-ipad .one-menu-pop button{min-height:44px}
.five-ipad .five-side .one-row[data-row],.five-ipad .swc[data-sw]{touch-action:pan-y}
.five-ipad .five-rail .r4-item{touch-action:none}
/* Below 1000 pt the panel floats over the content: the pane keeps its place and a scrim dims it */
.five-ipad .five-scrim{z-index:10}
.five-ipad.overlay.open .five-pane{left:var(--reserve)}
/* A swipe in from the left edge opens the sidebar */
.five-edge{position:absolute;z-index:15;top:24px;bottom:0;left:0;width:12px;touch-action:none}

/* ---------- iPad compact width: Split View 1/3 falls back to the iPhone tab bar ---------- */
.win.five-split{display:block;background:#000}
.split-app{position:absolute;top:0;left:0;bottom:0;width:375px;overflow:hidden;background:var(--paper)}
.split-app .nat-phone{position:absolute;inset:24px 0 0 0}
.split-bar{position:absolute;top:0;bottom:0;left:375px;width:10px;background:#000}
.split-bar i{position:absolute;top:50%;left:3px;width:4px;height:44px;margin-top:-22px;border-radius:2px;background:#8e8e93}
.split-other{position:absolute;top:0;left:385px;right:0;bottom:0;padding:80px 56px;background:var(--surface)}
.split-other-head b{display:block;margin-bottom:26px;font:700 28px/1 var(--sys);color:var(--ink-3)}
.split-other i{display:block;height:12px;margin:20px 0;border-radius:6px;background:var(--line)}

/* ---------- iPhone: a native TabView (iOS 26 Liquid Glass) ---------- */
.sw-tabbar .ph-home-ind{position:absolute;z-index:30;left:0;right:0;bottom:0;background:transparent;pointer-events:none}
.nat-stage{position:absolute;inset:0}
.nat-page{position:absolute;inset:0}
.nat-scroll.ph-room{flex:1;padding:108px 16px 184px}
.nat-pill{position:absolute;z-index:8;left:16px;right:16px;bottom:96px}
.phone .nat-pill .cmp-wrap,.nat-pill .cmp-wrap{padding:0}
.nat-bar{position:absolute;z-index:9;left:16px;right:16px;bottom:22px;height:64px;display:flex;align-items:stretch;gap:2px;padding:4px;border-radius:32px}
.nat-tab{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;border:0;border-radius:28px;background:none;color:var(--ink)}
.nat-tab.on{background:color-mix(in srgb,var(--ink) 8%,transparent);color:var(--accent)}
.nat-tab:focus-visible{outline:2.5px solid var(--accent);outline-offset:-2px}
.nat-ic{position:relative;height:30px;display:grid;place-items:center}
.nat-lb{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 10px/12px var(--sys);letter-spacing:.01em}
.nat-face{display:grid;place-items:center}
.nat-badge{position:absolute;top:-3px;left:calc(50% + 7px);min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#FF3B30;color:#fff;font:600 12px/18px var(--sys);text-align:center}
.nat-more{position:absolute;inset:0;overflow-y:auto;padding:0 0 120px;background:var(--surface)}
.nat-nav{height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 8px}
.nat-edit{height:44px;padding:0 12px;border:0;background:none;color:var(--accent);font:400 17px/1 var(--sys)}
.nat-title{margin:2px 20px 12px;font:700 34px/1.1 var(--sys);color:var(--ink)}
.nat-foot{margin:0 20px 10px;font:400 13px/1.35 var(--sys);color:var(--ink-3)}
.nat-list{list-style:none;margin:0 16px;padding:0;border-radius:24px;background:var(--raised);overflow:hidden}
.nat-list button{position:relative;width:100%;height:52px;display:flex;align-items:center;gap:14px;padding:0 16px;border:0;background:none;color:var(--ink);font:400 17px/1 var(--sys);text-align:left}
.nat-list li:not(:last-child) button::after{content:"";position:absolute;left:58px;right:0;bottom:0;height:.5px;background:var(--line)}
.nat-li-ic{width:28px;display:grid;place-items:center;color:var(--accent)}
.nat-li-t{flex:1}
.nat-list .nat-badge{position:static}
.nat-chev{display:grid;color:var(--ink-3);opacity:.7}
`;
