// PROTOTYPE ONLY. A · Home, Space switching (W6-D2): the grid, the Safari-style bar and the live rail.
// Same tokens as style.js; loaded only by the four switcher pages.
export const SW_CSS = String.raw`
.sw-still *,.sw-still *::before,.sw-still *::after{animation:none!important;transition:none!important}

/* ---- Home = the grid (Mac) ---- */
.sw-home .home-in{max-width:1040px}
.sw-hero{padding-top:2px}
.sw-hero .hero-pair{gap:24px;margin-right:24px}
.sw-hero .hero-face{width:140px;height:140px}
.sw-field-wrap{position:sticky;top:-22px;z-index:6;margin:16px -8px 0;padding:14px 8px 4px;background:linear-gradient(var(--paper) 78%,color-mix(in srgb,var(--paper) 0%,transparent))}
.sw-field{display:flex;align-items:center;gap:10px;max-width:640px;height:50px;margin:0 auto;padding:0 10px 0 17px;border-radius:17px;background:var(--raised);box-shadow:var(--sh-2);color:var(--ink-3)}
.sw-field>svg{flex:none;width:16px;height:16px}
.sw-field:focus-within{box-shadow:var(--sh-2),0 0 0 2px var(--accent)}
.sw-field input{flex:1;min-width:0;height:100%;border:0;background:transparent;font-size:16px;color:var(--ink)}
.sw-field input::placeholder{color:var(--ink-3)}
.sw-field input:focus-visible{outline:none}
.sw-clear{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--surface);color:var(--ink-2)}
.sw-field-note{min-height:18px;max-width:640px;margin:7px auto 0;padding-left:17px;font-size:12.5px;color:var(--ink-3)}
.sw-field-note b{color:var(--ink);font-weight:650}
.sw-sec{margin-top:22px}
.sw-need-list{grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}
.sw-grid-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.count.quiet{background:var(--surface-2);color:var(--ink-2)}
.sw-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.swc{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:3px;min-width:0;min-height:176px;padding:15px 16px 13px;border:0;border-radius:22px;background:var(--surface);text-align:left;transition:background .15s}
.swc:hover{background:var(--surface-2)}
.swc:focus-visible{outline:2.5px solid var(--accent);outline-offset:3px;border-radius:22px}
.swc.needs{box-shadow:inset 0 0 0 1.5px var(--peach-line)}
.swc.current{background:var(--raised);box-shadow:var(--sh-2),inset 0 0 0 1.5px var(--line)}
.swc.current.needs{box-shadow:var(--sh-2),inset 0 0 0 1.5px var(--peach-line)}
.swc-top{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:8px}
.swc-face{display:grid;place-items:center;width:50px;height:50px;margin:-4px 0 0 -5px;border-radius:50%}
.swc-face.ring,.rail-face.ring{box-shadow:inset 0 0 0 2.5px var(--accent)}
.swc-num{margin-top:2px;opacity:.85}
.swc-now{padding:4px 9px;border-radius:99px;background:var(--surface);color:var(--ink-2);font:650 11.5px/1 var(--display)}
.swc-kicker{font-size:12px;font-weight:650;color:var(--accent)}
.swc-t{font:750 16px/1.25 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.swc-pre{font-size:13px;line-height:1.4;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.swc-pre.waiting{display:flex;align-items:flex-start;gap:6px;color:var(--peach-ink)}
.swc-pre.waiting svg{flex:none;margin-top:2px}
.swc-pre.waiting span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.swc-foot{display:flex;align-items:center;gap:8px;margin-top:auto;padding-top:8px;font-size:12px;color:var(--ink-3)}
.swc-cue{color:var(--accent);font-weight:600}
.swc-pin{display:inline-flex;color:var(--ink-3)}
.swc-new{border:1.5px dashed var(--line);background:transparent}
.swc-new:hover{background:var(--surface)}
.swc-new.only{border:1.5px solid var(--peach-line);background:var(--sel)}
.swc-new .swc-t{white-space:normal}
.phone .swc-new.only{grid-column:1/-1;min-height:0}
.swc-plus{display:grid;place-items:center;width:42px;height:42px;margin-bottom:10px;border-radius:50%;background:var(--raised);color:var(--accent);box-shadow:var(--sh-1)}

/* ---- Safari-style: the Space bar above the composer (Mac) ---- */
.sw-dock{padding:0 32px 18px}
.sw-dock .cmp-wrap{padding:0}
.sw-bar{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto;align-items:center;gap:8px;max-width:720px;height:34px;margin:0 auto 8px}
.sw-nb{display:flex;align-items:center;gap:5px;justify-self:start;max-width:100%;height:30px;padding:0 11px 0 8px;border:0;border-radius:99px;background:transparent;color:var(--ink-2);font:650 13px/1 var(--display)}
.sw-nb span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-nb svg{flex:none}
.sw-nb.next{justify-self:end;padding:0 8px 0 11px}
.sw-nb:hover:not(:disabled){background:var(--surface);color:var(--ink)}
.sw-nb:disabled{opacity:.35}
.sw-pos{display:flex;align-items:center;gap:9px;font-size:12px;color:var(--ink-3);font-variant-numeric:tabular-nums;white-space:nowrap}
.sw-dots{display:flex;align-items:center;gap:5px}
.sw-dots i{width:6px;height:6px;border-radius:3px;background:var(--line)}
.sw-dots i.on{width:16px;background:var(--ink-2)}
.sw-dots i.needs{background:var(--accent)}
.sw-spaces{display:flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--line);border-radius:99px;background:transparent;color:var(--ink-2);font:650 13px/1 var(--display)}
.sw-spaces:hover{background:var(--surface);color:var(--ink)}
.sw .tb-head{height:48px}
.sw-pos.moved,.sw-ph-pos.moved{background:var(--sel);color:var(--peach-ink)}
.sw-pos{padding:5px 10px;border-radius:99px}
.sw-ph-pos{width:max-content;margin-left:auto;margin-right:auto;padding:3px 10px;border-radius:99px}
.rail-item.moved .rail-tip{display:flex}

/* ---- Live rail (Mac): one face per Space down the left edge ---- */
.body.with-rail{grid-template-columns:64px minmax(0,1fr)}
.rail-mac{position:relative;z-index:12;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 0;border-right:1px solid var(--line-2);background:var(--paper)}
.rail-item{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;flex:none;width:56px;padding:5px 0 5px;border:0;border-radius:14px;background:transparent}
.rail-item:hover{background:var(--surface)}
.rail-item.on{background:var(--surface)}
.rail-mac .rail-item.on::before{content:"";position:absolute;left:-4px;top:14px;width:3px;height:22px;border-radius:2px;background:var(--ink)}
.rail-face{position:relative;display:grid;place-items:center;width:40px;height:40px;border-radius:50%}
.rail-dot{position:absolute;top:2px;right:1px;width:9px;height:9px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--paper)}
.rail-item:hover .rail-dot,.rail-item.on .rail-dot{box-shadow:0 0 0 2px var(--surface)}
.rail-name{max-width:54px;font:650 10.5px/1.15 var(--display);color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rail-item.on .rail-name,.rail-item:hover .rail-name{color:var(--ink)}
.rail-item.needs .rail-name{color:var(--peach-ink)}
.rail-all{margin-top:6px}
.rail-mac .rail-all::after{content:"";position:absolute;top:-5px;left:14px;right:14px;height:1px;background:var(--line)}
.rail-all-face{background:var(--surface);color:var(--ink-2)}
.rail-all.on .rail-all-face,.rail-all:hover .rail-all-face{background:var(--surface-2);color:var(--ink)}
.rail-tip{position:absolute;left:calc(100% + 10px);top:50%;transform:translateY(-50%);display:none;align-items:center;gap:8px;padding:7px 8px 7px 11px;border-radius:11px;background:var(--raised);box-shadow:var(--sh-2);font-size:12.5px;white-space:nowrap;pointer-events:none}
.rail-tip b{font:700 13px/1 var(--display)}
.rail-tip span{color:var(--ink-3)}
.rail-tip .w{color:var(--peach-ink);font-weight:600}
.rail-tip kbd:empty{display:none}
.rail-item:hover .rail-tip,.rail-item:focus-visible .rail-tip{display:flex}
.rail-item:focus-visible{outline-offset:0;border-radius:14px}

/* ---- iPhone ---- */
.phone .sw-home{padding-top:6px}
.phone .sw-home .ph-hero{margin-top:2px}
.phone .sw-field-wrap{top:-6px;margin:14px -20px 0;padding:10px 20px 4px}
.phone .sw-field{height:46px;border-radius:15px;padding:0 8px 0 15px}
.phone .sw-field input{font-size:17px}
.phone .sw-field-note{padding-left:15px;font-size:13px}
.phone .sw-sec{margin-top:18px}
.phone .sw-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.phone .swc{min-height:158px;padding:12px 13px 11px;border-radius:20px}
.phone .swc-face{width:46px;height:46px;margin:-3px 0 0 -4px}
.phone .swc-t{font-size:15.5px}
.phone .swc-pre{font-size:13px}
.phone .sw-grid-head .sec{margin-bottom:12px}
.phone .sw-grid-sec{scroll-margin-top:98px;min-height:calc(100dvh - 210px)}

/* Safari-style bottom bar: the Space's name (swipe it), position and the grid, then the composer */
.sw-ph-room{padding-top:6px}
.sw-ph-dock{flex:none;padding:6px 10px 0;background:var(--paper);border-top:1px solid var(--line-2)}
.sw-ph-dock .cmp-wrap{padding:6px 0 2px}
.sw-ph-name{display:flex;align-items:center;gap:6px}
.sw-ph-swipe{flex:1;min-width:0;height:56px;overflow:hidden;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab}
.sw-ph-track{display:flex;gap:6px;height:100%;transition:transform .3s cubic-bezier(.3,.7,.2,1)}
.sw-ph-track.dragging{transition:none}
.sw-ph-slot{position:relative;flex:0 0 calc(100% - 36px);display:flex;align-items:center;gap:9px;min-width:0;padding:0 12px 0 6px;border-radius:17px;background:var(--surface)}
.sw-ph-slot.prev,.sw-ph-slot.next{opacity:.55}
.sw-ph-slot.empty{background:transparent}
.sw-ph-t{display:flex;flex-direction:column;gap:2px;min-width:0}
.sw-ph-t b{font:750 16px/1.15 var(--display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-ph-t small{font-size:12px;color:var(--ink-3)}
.sw-ph-slot.cur .sw-ph-t small{color:var(--accent)}
.sw-ph-need{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.sw-ph-grid,.sw-ph-files{flex:none;width:44px;height:44px;border-radius:22px}
.sw-ph-files{display:flex;align-items:center;justify-content:center;gap:3px;width:auto;padding:0 10px;font-size:13px;font-weight:650}
.sw-ph-files svg{width:15px;height:15px}
.sw-ph-pos{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:6px;font-size:11.5px;color:var(--ink-3);font-variant-numeric:tabular-nums}

/* Live rail on iPhone: a scrollable row of faces under the status bar */
.rail-ph{flex:none;display:flex;gap:0;overflow-x:auto;padding:0 7px 6px;border-bottom:1px solid var(--line-2);scrollbar-width:none}
.rail-ph::-webkit-scrollbar{display:none}
.rail-ph .rail-item{width:53px;padding:4px 0 5px}
.rail-ph .rail-face{width:42px;height:42px}
.rail-ph .rail-name{max-width:50px;font-size:11px}
.rail-ph .rail-all{margin:0}
.rail-ph .rail-item.on{background:var(--surface)}
.sw-ph-head{max-width:240px}
`;
