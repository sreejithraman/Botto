// PROTOTYPE TOOL. Drives A · Home's Mac Space switchers with the keyboard only and checks each step:
// W6-D2 Safari tabs and rail, W6-D3 sidebar, W6-D6 the centred rail and its morph (a-home-dock.html), and iPad's shell.
// usage (from the scratchpad pw dir that has playwright-core): node <this file>
// Needs the static server on 127.0.0.1:8761 (from prototypes/desktop-directions).
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));
const EXE = '/Users/sree/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

async function journey(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|sandbox|Blocked/.test(m.text())) errs.push(m.text()); });
  // The page tells its parent which step it is on; at top level that parent is itself.
  await page.addInitScript(() => { window.__steps = []; addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-step') window.__steps.push(e.data.step); }); });
  await page.goto(`http://127.0.0.1:8761/a-home-${mode}.html?step=sw-home&still=1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  let fails = 0, n = 0;
  const step = () => page.evaluate(() => window.__steps.at(-1));
  const title = () => page.evaluate(() => document.querySelector('.tb-head-t b')?.textContent || null);
  const focus = () => page.evaluate(() => { const a = document.activeElement; return { id: a.id, sw: a.dataset?.sw || null, rail: a.dataset?.rail || null, visible: a.matches(':focus-visible'), text: (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) }; });
  const check = async (label, want, extra) => {
    await page.waitForTimeout(120);
    const got = await step(); const more = extra ? await extra() : [true, ''];
    const ok = got === want && more[0]; n++; if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(6)} ${String(n).padStart(2)}. ${label.padEnd(44)} step=${got}${more[1] ? '  ' + more[1] : ''}`);
  };
  const key = (k) => page.keyboard.press(k);

  await check('Home is the grid', 'sw-home', async () => { const c = await page.locator('.swc').count(); return [c === 6, `${c} cards`]; });

  // Open a Space: ⌘K to the field, ↓ into the grid, ↓ again to the second row (Japan trip), Return.
  await key('Meta+K'); await key('ArrowDown'); await key('ArrowDown');
  const f1 = await focus();
  await check('⌘K, ↓↓ reaches Japan trip with visible focus', 'sw-home', async () => [f1.sw === 'japan' && f1.visible, `focus=${f1.sw} visible=${f1.visible}`]);
  await key('Enter');
  await check('Return opens Japan trip', 'sw-space', async () => { const t = await title(); return [t === 'Japan trip', `title=${t}`]; });

  // Next Space: Safari uses ⌃Tab; the rail uses ⌥5 (Chrome keeps ⌘5 for its tabs).
  if (mode === 'safari') await key('Control+Tab'); else await key('Alt+Digit5');
  await check(`${mode === 'safari' ? '⌃Tab' : '⌥5'} moves to the next Space`, 'sw-swipe', async () => {
    const t = await title();
    const where = mode === 'safari' ? await page.locator('.sw-pos').textContent() : await page.evaluate(() => document.querySelector('.rail-item[aria-current="page"]')?.dataset.rail);
    return [t === 'Running plan' && (mode === 'safari' ? /5 of 6/.test(where) : where === 'running'), `title=${t} at=${where}`];
  });
  // …and ⌥[ goes back and ⌥] forward again (the shortcuts Chrome leaves alone).
  await key('Alt+BracketLeft'); const back = await title(); await key('Alt+BracketRight');
  await check('⌥[ then ⌥] round-trips', 'sw-swipe', async () => { const t = await title(); return [back === 'Japan trip' && t === 'Running plan', `back=${back} now=${t}`]; });

  // The grid: ⌘⇧\ with the Space you came from focused.
  await key('Meta+Shift+Backslash');
  const f2 = await focus();
  await check('⌘⇧\\ shows every Space, current focused', 'sw-grid', async () => [f2.sw === 'running' && f2.visible, `focus=${f2.sw} visible=${f2.visible}`]);

  // Filter: ⌘K and type "ja".
  await key('Meta+K'); await page.keyboard.type('ja');
  await check('⌘K, "ja" filters', 'sw-filter', async () => { const c = await page.locator('.swc[data-sw]').count(); const t = await page.locator('.swc[data-sw] .swc-t').allTextContents(); return [c === 1 && t[0] === 'Japan trip', `matches=${t.join(',')}`]; });

  // Create: a name with no match, then Return.
  await key('Meta+A'); await page.keyboard.type('Garden');
  await check('"Garden" offers to start a Space', 'sw-create', async () => { const t = (await page.locator('.swc-new.only .swc-t').textContent()) || ''; return [/Garden/.test(t), t]; });
  await key('Enter');
  await check('Return starts Garden, appended last', 'sw-space', async () => {
    const t = await title();
    const order = await page.evaluate((m) => m === 'safari' ? document.querySelector('.sw-pos')?.textContent : [...document.querySelectorAll('.rail-item[data-rail]')].map((x) => x.querySelector('.rail-name').textContent).join(' › '), mode);
    return [t === 'Garden' && (mode === 'safari' ? /7 of 7/.test(order) : /› Garden$/.test(order)), `title=${t} order=${order}`];
  });

  // Back to the grid, then to Kitchen (needs you). Safari: the field; rail: ⌥2.
  await key('Meta+Shift+Backslash');
  await check('Back to the grid', 'sw-grid', async () => { const f = await focus(); return [f.sw && f.sw.startsWith('x'), `focus=${f.sw} cards=${await page.locator('.swc').count()}`]; });
  if (mode === 'safari') { await key('Meta+K'); await page.keyboard.type('kit'); await key('Enter'); } else await key('Alt+Digit2');
  await check(`${mode === 'safari' ? '⌘K "kit" Return' : '⌥2'} reaches Kitchen, card showing`, 'sw-needs', async () => {
    const t = await title(); const req = await page.locator('.room .req').count(); const vis = req && await page.locator('.room .req').last().isVisible();
    return [t === 'Kitchen renovation' && req > 0 && vis, `title=${t} requests=${req} visible=${vis}`];
  });
  // Esc from the grid returns to where you were.
  await key('Meta+Shift+Backslash'); await key('Escape');
  await check('Esc in the grid returns to Kitchen', 'sw-needs', async () => { const t = await title(); return [t === 'Kitchen renovation', `title=${t}`]; });

  if (errs.length) { fails++; console.log(`FAIL  ${mode} console: ${errs.join(' | ')}`); }
  await page.close();
  return fails;
}

// A·3 (W6-D3): the Mac sidebar. One search (⌘K), Pinned then Spaces, ⌘1–9 follows the sidebar order.
async function sidebarJourney(browser) {
  const mode = 'sidebar';
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|sandbox|Blocked/.test(m.text())) errs.push(m.text()); });
  await page.addInitScript(() => { window.__steps = []; addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-step') window.__steps.push(e.data.step); }); });
  await page.goto('http://127.0.0.1:8761/a-home-sidebar.html?step=sw-home&still=1', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  let fails = 0, n = 0;
  const step = () => page.evaluate(() => window.__steps.at(-1));
  const title = () => page.evaluate(() => document.querySelector('.one-name b')?.textContent || null);
  const focus = () => page.evaluate(() => { const a = document.activeElement; return { id: a.id || null, row: a.dataset?.row || null, visible: a.matches(':focus-visible'), text: (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 30) }; });
  const rows = (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].map((x) => x.querySelector('.one-t')?.textContent), sel);
  const check = async (label, want, extra) => {
    await page.waitForTimeout(120);
    const got = await step(); const more = extra ? await extra() : [true, ''];
    const ok = (want === null || got === want) && more[0]; n++; if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(7)} ${String(n).padStart(2)}. ${label.padEnd(46)} step=${got}${more[1] ? '  ' + more[1] : ''}`);
  };
  const key = (k) => page.keyboard.press(k);

  await check('Home in the pane; Pinned then Spaces', 'sw-home', async () => {
    const p = await rows('.one-pinned .one-row'); const o = await rows('.one-others .one-row');
    return [p.join() === 'Pip,Kitchen renovation,Taxes 2026' && o[0] === 'Japan trip' && o.at(-1) === 'Create a space', `pinned=${p.join(' › ')} | spaces=${o.join(' › ')}`];
  });
  await key('Meta+K');
  await check('⌘K focuses the sidebar search', 'sw-home', async () => { const f = await focus(); return [f.id === 'one-search', `focus=${f.id}`]; });
  await page.keyboard.type('ja');
  await check('"ja" filters the list', 'sw-filter', async () => { const m = await rows('.one-list .one-row[data-row]'); return [m.join() === 'Japan trip', `matches=${m.join(',')}`]; });
  await key('Enter');
  await check('Return opens Japan trip', 'sw-space', async () => { const t = await title(); return [t === 'Japan trip', `header=${t}`]; });
  await key('Control+Tab');
  await check('⌃Tab moves to the next Space', 'sw-swipe', async () => { const t = await title(); const cur = await page.evaluate(() => document.querySelector('.one-row[aria-current="page"]')?.dataset.row); return [t === 'Running plan' && cur === 'running', `header=${t} sidebar=${cur}`]; });
  await key('Meta+K'); await page.keyboard.type('Garden');
  await check('"Garden" offers to start a Space', 'sw-create', async () => { const t = await page.locator('.one-create.strong .one-t').textContent().catch(() => ''); return [/Garden/.test(t), t]; });
  await key('Enter');
  await check('Return starts Garden, appended last', 'sw-space', async () => { const t = await title(); const o = await rows('.one-others .one-row'); return [t === 'Garden' && o.at(-2) === 'Garden', `header=${t} spaces=${o.join(' › ')}`]; });
  await key('Meta+K'); await page.keyboard.type('kit'); await key('Enter');
  await check('⌘K "kit" Return: Kitchen, request card shows', 'sw-needs', async () => {
    const t = await title(); const req = await page.locator('.room .req').count(); const vis = req > 0 && await page.locator('.room .req').last().isVisible();
    return [t === 'Kitchen renovation' && vis, `header=${t} requests=${req} visible=${vis}`];
  });
  await key('Alt+Digit3');
  await check('⌥3 follows the pinned order: Taxes 2026', null, async () => { const t = await title(); return [t === 'Taxes 2026', `header=${t}`]; });

  // Keyboard through the sidebar: ⌘K, ↓ into the list, ↓, then Tab — every stop shows focus.
  await key('Meta+K'); await key('ArrowDown');
  const a = await focus(); await key('ArrowDown'); const b = await focus(); await key('Tab'); const c = await focus();
  await check('↓ ↓ Tab move through rows with visible focus', null, async () => [a.row === 'main' && b.row === 'kitchen' && c.row === 'taxes' && a.visible && b.visible && c.visible, `${a.row}/${a.visible} › ${b.row}/${b.visible} › ${c.row}/${c.visible}`]);
  // Reorder from the keyboard: ⌥⌘↑ on Taxes moves it above Kitchen; ⌘2 now goes to Taxes.
  await key('Alt+Meta+ArrowUp');
  await check('⌥⌘↑ reorders the pinned Spaces', null, async () => { const p = await rows('.one-pinned .one-row'); const f = await focus(); return [p.join() === 'Pip,Taxes 2026,Kitchen renovation' && f.row === 'taxes' && f.visible, `pinned=${p.join(' › ')} focus=${f.row}`]; });
  // The row menu from the keyboard: ⇧F10 opens it on Japan trip with Pin first; Pin adds it to the pinned group.
  await key('Meta+K'); await page.keyboard.type('japan'); await key('ArrowDown'); await key('Shift+F10');
  const m = await page.evaluate(() => ({ items: [...document.querySelectorAll('.one-menu-pop [role=menuitem]')].map((x) => x.textContent.trim()), focus: document.activeElement.textContent.trim() }));
  await key('Enter'); await key('Escape'); await key('Meta+K'); await key('Escape');
  await check('⇧F10 menu: Pin first; Pin adds Japan to Pinned', null, async () => { const p = await rows('.one-pinned .one-row'); return [m.items[0] === 'Pin' && m.focus === 'Pin' && p.at(-1) === 'Japan trip', `menu=${m.items.join('/')} pinned=${p.join(' › ')}`]; });

  if (errs.length) { fails++; console.log(`FAIL  ${mode} console: ${errs.join(' | ')}`); }
  await page.close();
  return fails;
}

/** A·5 Mac: the floating rail, centred. ⌘1–9 follow the rail; ⌘K opens the sidebar for one pick; ⇧F10 → Pin puts a Space in the rail. */
async function railJourney(browser) {
  const mode = 'rail5';
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|sandbox|Blocked/.test(m.text())) errs.push(m.text()); });
  await page.addInitScript(() => { window.__steps = []; addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-step') window.__steps.push(e.data.step); }); });
  await page.goto('http://127.0.0.1:8761/a-home-dock.html?step=r-home&still=1', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  let fails = 0, n = 0;
  const step = () => page.evaluate(() => window.__steps.at(-1));
  const title = () => page.evaluate(() => document.querySelector('.one-name b')?.textContent || null);
  const rail = () => page.evaluate(() => [...document.querySelectorAll('.r4-item')].map((b) => b.dataset.pin).join(' '));
  const current = () => page.evaluate(() => document.querySelector('.r4-item[aria-current="page"]')?.dataset.pin || null);
  const open = () => page.evaluate(() => document.querySelector('.five-mac').classList.contains('open'));
  const focus = () => page.evaluate(() => { const a = document.activeElement; const tip = a.querySelector?.('.r4-tip');
    return { id: a.id || null, pin: a.dataset?.pin || null, row: a.dataset?.row || null, side: a.classList.contains('r4-side'), visible: a.matches(':focus-visible'),
      outline: getComputedStyle(a).outlineStyle, tip: tip ? +getComputedStyle(tip).opacity > 0.5 && tip.textContent.trim() : null }; });
  const check = async (label, want, extra) => {
    await page.waitForTimeout(160);
    const got = await step(); const more = extra ? await extra() : [true, ''];
    const ok = (want === null || got === want) && more[0]; n++; if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(7)} ${String(n).padStart(2)}. ${label.padEnd(46)} step=${got}${more[1] ? '  ' + more[1] : ''}`);
  };
  const key = (k) => page.keyboard.press(k);

  await check('Home; the rail alone holds Main and four pins', 'r-home', async () => { const r = await rail(); const o = await open(); return [r === 'main kitchen japan taxes running' && !o, `rail=${r} sidebar=${o ? 'open' : 'closed'}`]; });
  const centred = (h) => page.evaluate((H) => { const q = document.querySelector('.five-rail').getBoundingClientRect(); return { mid: q.top + q.height / 2, left: q.left, ok: Math.abs(q.top + q.height / 2 - H / 2) < 1.5 }; }, h);
  const c900 = await centred(900); await page.setViewportSize({ width: 1440, height: 700 }); await page.waitForTimeout(150); const c700 = await centred(700); await page.setViewportSize({ width: 1440, height: 900 });
  await check('The rail is centred on the left edge, at any height', null, async () => [c900.ok && c700.ok && c900.left === 12, `900px: middle at ${c900.mid} · 700px: middle at ${c700.mid} · left=${c900.left}`]);
  await key('Tab'); if ((await page.evaluate(() => document.activeElement === document.body))) await key('Tab'); // headless Chrome spends the first Tab on the page itself
  const f0 = await focus(); await key('ArrowDown'); await key('ArrowDown'); const f1 = await focus();
  await check('Tab, ↓↓: rail focus is visible, with its tooltip', null, async () => [f0.side && f0.visible && f1.pin === 'kitchen' && f1.visible && f1.outline === 'solid' && /⌘2/.test(f1.tip || ''),
    `first=${f0.side ? 'sidebar button' : f0.pin}/${f0.visible} › ${f1.pin}/${f1.visible} outline=${f1.outline} tip="${f1.tip}"`]);
  await key('Enter');
  await check('Return on a rail icon opens Kitchen', 'r-needs', async () => { const t = await title(); return [t === 'Kitchen renovation', `header=${t}`]; });
  await key('Meta+K');
  await check('⌘K opens the sidebar with search focused', 'r-sidebar', async () => { const f = await focus(); const o = await open(); return [o && f.id === 'one-search', `sidebar=${o} focus=${f.id}`]; });
  await page.keyboard.type('tax');
  await check('"tax" filters', 'r-search', async () => { const m = await page.evaluate(() => [...document.querySelectorAll('.one-list .one-row[data-row]')].map((x) => x.dataset.row).join()); return [m === 'taxes', `matches=${m}`]; });
  await key('Enter');
  await check('Return opens Taxes; the sidebar closes again', 'r-space', async () => { const t = await title(); const o = await open(); const c = await current(); return [t === 'Taxes 2026' && !o && c === 'taxes', `header=${t} sidebar=${o ? 'open' : 'closed'} rail=${c}`]; });
  await key('Control+Tab');
  await check('⌃Tab moves to the next Space', null, async () => { const t = await title(); const c = await current(); return [t === 'Running plan' && c === 'running', `header=${t} rail=${c}`]; });
  await key('Alt+Digit1'); const t1 = await title(); await key('Alt+Digit3'); await page.waitForTimeout(100); const t3 = await title(); const c3 = await current();
  await check('⌥1 / ⌥3 follow the rail: Pip, Japan trip', null, async () => [t1 === 'Pip' && t3 === 'Japan trip' && c3 === 'japan', `⌥1=${t1} ⌥3=${t3} rail=${c3}`]);
  await key('Meta+K'); await page.keyboard.type('book'); await key('ArrowDown'); await key('Shift+F10');
  const m = await page.evaluate(() => ({ items: [...document.querySelectorAll('.one-menu-pop [role=menuitem]')].map((x) => x.textContent.trim()), focus: document.activeElement.textContent.trim() }));
  await key('Enter');
  await check('⇧F10 on Book club: Pin first; Pin adds it to the rail', null, async () => { const r = await rail(); const a = await page.locator('.five-side .sr').textContent(); return [m.items[0] === 'Pin' && m.focus === 'Pin' && r.endsWith('books'), `menu=${m.items.join('/')} rail=${r} said="${a}"`]; });
  await key('Escape'); await key('Escape');
  await check('Esc clears, Esc closes; focus back on the rail', null, async () => { const o = await open(); const f = await focus(); return [!o && f.side && f.visible, `sidebar=${o ? 'open' : 'closed'} focus=${f.side ? 'sidebar button' : f.id || f.pin}/${f.visible}`]; });
  await key('Alt+Digit6');
  await check('⌥6 opens the new pin, Book club', null, async () => { const t = await title(); const c = await current(); return [t === 'Book club' && c === 'books', `header=${t} rail=${c}`]; });
  await page.focus('.r4-item[data-pin="books"]'); await key('Shift+F10');
  const m2 = await page.evaluate(() => ({ items: [...document.querySelectorAll('.one-menu-pop [role=menuitem]')].map((x) => x.textContent.trim()) }));
  await key('Escape');
  await check('⇧F10 on a rail icon: menu, Esc returns focus', null, async () => { const back = await focus(); return [m2.items[0] === 'Unpin' && back.pin === 'books', `menu=${m2.items.join('/')} focus=${back.pin}`]; });
  await key('Control+Meta+KeyS');
  await check('⌃⌘S opens the sidebar to stay', 'r-sidebar', async () => { const o = await open(); return [o, `sidebar=${o}`]; });
  await key('Control+Meta+KeyS');
  await check('⌃⌘S again collapses it to the rail', 'r-space', async () => { const o = await open(); return [!o, `sidebar=${o ? 'open' : 'closed'}`]; });

  if (errs.length) { fails++; console.log(`FAIL  ${mode} console: ${errs.join(' | ')}`); }
  await page.close();
  return fails;
}

/** A·5 Mac, with motion on: the morph runs (and is mid-way part way through), then settles; focus lands where it should. */
async function morphJourney(browser) {
  const mode = 'morph';
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { window.__steps = []; addEventListener('message', (e) => { if (e.data?.type === 'botto-proto-step') window.__steps.push(e.data.step); }); });
  await page.goto('http://127.0.0.1:8761/a-home-dock.html?step=r-space', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
  let fails = 0, n = 0;
  const state = () => page.evaluate(() => { const r = document.querySelector('.five-mac'); const a = document.activeElement;
    return { open: r.classList.contains('open'), morph: r.classList.contains('morphing'), p: +r.style.getPropertyValue('--p') || 0, focus: a.id || a.className || a.tagName, visible: a.matches(':focus-visible') }; });
  const check = (label, ok, info) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(7)} ${String(n).padStart(2)}. ${label.padEnd(46)} ${info}`); };
  const key = (k) => page.keyboard.press(k);
  const mid = async () => { await page.waitForTimeout(110); return state(); };
  await key('Control+Meta+KeyS'); let m = await mid(); await page.waitForTimeout(600); let e = await state();
  check('⌃⌘S: the rail morphs open, then settles', m.morph && m.p > 0.05 && m.p < 0.98 && e.open && !e.morph, `at 110 ms: morphing=${m.morph} p=${m.p.toFixed(2)} · settled: open=${e.open} morphing=${e.morph}`);
  await key('Control+Meta+KeyS'); m = await mid(); await page.waitForTimeout(600); e = await state();
  check('⌃⌘S: the sidebar morphs back to the rail', m.morph && m.p > 0.02 && m.p < 0.95 && !e.open && !e.morph, `at 110 ms: morphing=${m.morph} p=${m.p.toFixed(2)} · settled: open=${e.open} morphing=${e.morph}`);
  await key('Meta+K'); m = await mid(); await page.waitForTimeout(600); e = await state();
  check('⌘K morphs open with search focused', m.morph && e.open && e.focus === 'one-search', `at 110 ms: morphing=${m.morph} · settled: open=${e.open} focus=${e.focus}`);
  await key('Escape'); m = await mid(); await page.waitForTimeout(600); e = await state();
  check('Esc morphs it closed; focus back on the rail', m.morph && !e.open && /r4-side/.test(e.focus) && e.visible, `at 110 ms: morphing=${m.morph} · settled: open=${e.open} focus=${e.focus} visible=${e.visible}`);
  await key('Control+Meta+KeyS'); await page.waitForTimeout(150); await key('Control+Meta+KeyS'); await page.waitForTimeout(700); e = await state();
  check('Interrupted mid-way, it reverses from where it is', !e.open && !e.morph, `open then close 150 ms apart · settled: open=${e.open} morphing=${e.morph}`);
  if (errs.length) { fails++; console.log(`FAIL  ${mode} console: ${errs.join(' | ')}`); }
  await page.close(); return fails;
}

/** A·5 iPad: the Mac's rail and morph at touch sizes. Placement, targets, the morph, Escape, pinning, touch, compact. */
async function ipadJourney(browser) {
  const mode = 'ipad';
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('http://127.0.0.1:8761/a-home-ipad.html?step=i-space', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
  let fails = 0, n = 0;
  const check = (label, ok, info) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(7)} ${String(n).padStart(2)}. ${label.padEnd(46)} ${info}`); };
  const key = (k) => page.keyboard.press(k);
  const state = () => page.evaluate(() => { const r = document.querySelector('.five-mac'); const a = document.activeElement;
    return { open: r.classList.contains('open'), morph: r.classList.contains('morphing'), p: +r.style.getPropertyValue('--p') || 0, focus: a.id || a.className || a.tagName, visible: a.matches(':focus-visible') }; });
  const mid = async () => { await page.waitForTimeout(110); return state(); };
  const rail = () => page.evaluate(() => [...document.querySelectorAll('.five-rail .r4-item')].map((b) => b.dataset.pin).join(' '));
  const minSize = (sel) => page.evaluate((sel) => { const r = [...document.querySelectorAll(sel)].map((x) => x.getBoundingClientRect()).filter((q) => q.width > 0);
    return { n: r.length, w: Math.min(...r.map((q) => q.width)), h: Math.min(...r.map((q) => q.height)) }; }, sel);

  const g = await page.evaluate(() => { const r = document.querySelector('.five-rail').getBoundingClientRect(); return { left: r.left, mid: r.top + r.height / 2 }; });
  const r0 = await rail();
  check('Rail centred on the left edge, under the status bar', Math.abs(g.mid - (24 + (820 - 24) / 2)) < 1.5 && Math.abs(g.left - 12) < 0.5 && r0.startsWith('main '), `left ${g.left} · middle ${g.mid} (want 422) · rail=${r0}`);
  const t = await minSize('.five-rail .r4-side, .five-rail .r4-item');
  check('Every rail item is at least 44 pt', t.w >= 44 && t.h >= 44, `${t.n} items, smallest ${t.w}×${t.h}`);
  await page.click('.r4-side'); let m = await mid(); await page.waitForTimeout(600); let e = await state();
  check('Rail button: the rail morphs open, then settles', m.morph && m.p > 0.05 && m.p < 0.98 && e.open && !e.morph, `at 110 ms: morphing=${m.morph} p=${m.p.toFixed(2)} · settled: open=${e.open}`);
  const rows = await minSize('.five-side .one-row, .five-side .one-home, .five-side .five-toggle, .five-side .one-round, .five-side .one-search');
  check('Every sidebar row and button is at least 44 pt', rows.h >= 44 && rows.w >= 44, `${rows.n} targets, smallest ${rows.w}×${rows.h}`);
  await key('Escape'); m = await mid(); await page.waitForTimeout(600); e = await state();
  check('Esc morphs it closed; focus back on the rail', m.morph && !e.open && /r4-side/.test(e.focus), `at 110 ms: morphing=${m.morph} · settled: open=${e.open} focus=${e.focus}`);
  await key('Meta+KeyK'); m = await mid(); await page.waitForTimeout(600); e = await state();
  check('⌘K (hardware keyboard) morphs open at search', m.morph && e.open && e.focus === 'one-search', `at 110 ms: morphing=${m.morph} · settled: open=${e.open} focus=${e.focus}`);
  await page.keyboard.type('book'); await key('ArrowDown'); await key('Shift+F10');
  const items = await page.evaluate(() => [...document.querySelectorAll('.one-menu-pop [role=menuitem]')].map((x) => x.textContent.trim()));
  await key('Enter'); await page.waitForTimeout(100); const r1 = await rail();
  check('Pin from the menu adds Book club to the rail', items[0] === 'Pin' && r1.endsWith('books'), `menu=${items.join('/')} rail=${r1}`);
  await key('Escape'); await key('Escape'); await page.waitForTimeout(600);
  await key('Control+Meta+KeyS'); await page.waitForTimeout(600); e = await state();
  check('⌃⌘S opens the sidebar to stay', e.open, `open=${e.open}`);
  // Drag Garden beds from Spaces into Pinned (pointer).
  const src = await page.locator('.five-side [data-row="garden"]').boundingBox(); const dst = await page.locator('.five-side .one-pinned [data-row="japan"]').boundingBox();
  await page.mouse.move(src.x + 80, src.y + src.height / 2); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(src.x + 80, src.y + src.height / 2 + (dst.y + 4 - src.y - src.height / 2) * i / 12);
  await page.mouse.up(); await page.waitForTimeout(100); const r2 = await rail();
  check('Drag Garden beds into Pinned: pinned before Japan', /garden japan/.test(r2), `rail=${r2}`);
  await key('Control+Meta+KeyS'); await page.waitForTimeout(600);
  // Touch: a long-press on a rail icon opens its menu; a swipe in from the left edge opens the sidebar.
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const tb = await page.locator('.r4-item[data-pin="taxes"]').boundingBox();
  await touch('touchStart', tb.x + 26, tb.y + 26); await page.waitForTimeout(650); await touch('touchEnd');
  await page.waitForTimeout(100);
  const lp = await page.evaluate(() => [...document.querySelectorAll('.one-menu-pop [role=menuitem]')].map((x) => x.textContent.trim()).join('/'));
  check('Long-press a rail icon: its menu, with Unpin', lp.startsWith('Unpin'), `menu=${lp || 'none'}`);
  await key('Escape'); await page.waitForTimeout(100);
  await touch('touchStart', 4, 700); for (let x = 14; x <= 94; x += 16) { await touch('touchMove', x, 702); await page.waitForTimeout(16); } await touch('touchEnd');
  await page.waitForTimeout(700); e = await state();
  check('Swipe in from the left edge opens the sidebar', e.open, `open=${e.open}`);
  await key('Control+Meta+KeyS'); await page.waitForTimeout(600);
  // Portrait: the sidebar overlays the content, with a scrim that closes it.
  await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(200);
  const before = await page.evaluate(() => document.querySelector('.five-pane').getBoundingClientRect().left);
  await page.click('.r4-side'); await page.waitForTimeout(700);
  const ov = await page.evaluate(() => ({ pane: document.querySelector('.five-pane').getBoundingClientRect().left, scrim: !!document.querySelector('.five-scrim') }));
  await page.mouse.click(700, 600); await page.waitForTimeout(700); e = await state();
  check('Portrait: overlays with a scrim; the scrim closes it', ov.scrim && ov.pane === before && !e.open, `pane left ${before}→${ov.pane} scrim=${ov.scrim} · after tap open=${e.open}`);
  // Compact width: under 600 pt the iPhone's bottom tabs take over.
  await page.setViewportSize({ width: 560, height: 820 }); await page.waitForTimeout(200);
  const c = await page.evaluate(() => ({ bar: !!document.querySelector('.nat-bar'), rail: !!document.querySelector('.five-rail') }));
  check('Under 600 pt it falls back to bottom tabs', c.bar && !c.rail, `tab bar=${c.bar} rail=${c.rail}`);
  if (errs.length) { fails++; console.log(`FAIL  ${mode} console: ${errs.join(' | ')}`); }
  await ctx.close(); return fails;
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  let fails = 0;
  for (const mode of ['safari', 'rail']) fails += await journey(browser, mode);
  fails += await sidebarJourney(browser);
  fails += await railJourney(browser);
  fails += await morphJourney(browser);
  fails += await ipadJourney(browser);
  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
