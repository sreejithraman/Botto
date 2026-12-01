// PROTOTYPE TOOL. Motion proof with real pointer input (no still=1): a frame about every 50 ms, a webm per gesture
// and a PNG contact sheet.
//   one  (W6-D3, A·3 on iPhone): slide, rubber band, edge panel, panel pick.
//   four (W6-D4, A·4): iPhone tab slide and rubber band; Mac sidebar opening from the rail; drag a Space into the rail.
//   five (W6-D6, A·5): the Mac rail ⇄ sidebar morph, iPad's tab bar ⇄ sidebar, and the reduced-motion crossfade. Springs
//     run 4× slower (window.BOTTO_TIME_SCALE; the CSS crossfade via CDP) so every frame is caught; a real-time webm is kept too.
//     Each run also saves 8 chosen frames (open 0, ⅓, ⅔, 1; close 1, ⅔, ⅓, 0) as <name>-sequence/01–08.png.
// usage (from the scratchpad pw dir that has playwright-core): node <this file> [out dir] [one|four|five] [only these five runs, comma list]
// Needs the static server on 127.0.0.1:8761 and python3 with PIL (for the contact sheets).
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));
const EXE = '/Users/sree/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const SET = process.argv[3] || 'one';
const OUT = process.argv[2] || path.join(__dirname, '..', 'shots', SET, 'motion');
const PHONE = { url: `http://127.0.0.1:8761/${SET === 'four' ? 'a-home-tabbar-phone.html' : 'a-home-tabs-phone.html'}`, vp: { width: 390, height: 844 }, key: 'screen' };
const MAC = { url: 'http://127.0.0.1:8761/a-home-dock.html', vp: { width: 1440, height: 900 }, key: 'step' };

const SHEET = `
import sys, json
from PIL import Image, ImageDraw
out, title, items = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
ims = [(Image.open(p).convert('RGB'), lab) for p, lab in items]
w, h = ims[0][0].size; s = 0.42; W, H = int(w * s), int(h * s); cols = min(8, len(ims)); rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (W + 8) + 8, rows * (H + 30) + 44), (250, 248, 243))
d = ImageDraw.Draw(sheet); d.text((10, 12), title, fill=(40, 40, 40))
for i, (im, lab) in enumerate(ims):
    x = 8 + (i % cols) * (W + 8); y = 40 + (i // cols) * (H + 30)
    sheet.paste(im.resize((W, H)), (x, y)); d.text((x + 2, y + H + 6), lab, fill=(90, 90, 90))
sheet.save(out)
`;

async function gesture(browser, name, title, setup, act, where = PHONE) {
  const { url: URL, vp: VP, key } = where;
  const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 1, recordVideo: { dir: path.join(OUT, '_video'), size: VP } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${URL}#${key}=${setup}&theme=light`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const frames = []; const t0 = Date.now();
  const shot = async (note = '') => { const p = path.join(dir, `f-${String(frames.length).padStart(2, '0')}.png`); await page.screenshot({ path: p }); frames.push([p, `${Date.now() - t0} ms${note ? ' ' + note : ''}`]); };
  /** Frames for `ms`, one about every 50 ms (a screenshot itself takes some of that). */
  const settle = async (ms, note) => { const end = Date.now() + ms; while (Date.now() < end) { const a = Date.now(); await shot(note); const left = 50 - (Date.now() - a); if (left > 0) await page.waitForTimeout(left); } };
  await act(page, shot, settle);
  const info = await page.evaluate(() => ({ title: (document.querySelector('.one-page.cur .one-name b') || document.querySelector('.one-name b'))?.textContent,
    panel: document.querySelector('.one-phone')?.classList.contains('open') || document.querySelector('.four-mac')?.classList.contains('side-open'),
    rail: [...document.querySelectorAll('.r4-item')].map((b) => b.dataset.pin).join(' ') }));
  const video = page.video(); await ctx.close();
  const webm = path.join(OUT, `${name}.webm`); fs.renameSync(await video.path(), webm);
  const sheet = path.join(OUT, `${name}-sheet.png`);
  execFileSync('python3', ['-I', '-c', SHEET, sheet, `${title} — ${frames.length} frames`, JSON.stringify(frames)]);
  console.log(`${name.padEnd(18)} ${String(frames.length).padStart(3)} frames  ends on: ${info.title}${info.panel ? ' (panel open)' : ''}${info.rail ? `  rail: ${info.rail}` : ''}  ${errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'}`);
  console.log(`  ${sheet}\n  ${webm}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EXE });
  if (SET === 'four') { await four(browser); await browser.close(); fs.rmSync(path.join(OUT, '_video'), { recursive: true, force: true }); return; }
  if (SET === 'five') { await five(browser); await browser.close(); return; }
  const pill = async (page) => page.locator('.one-page.cur .one-zone .cmp').boundingBox();

  // (a) A slow slide of the message pill to the next pinned Space, then release and the spring settles.
  await gesture(browser, 'a-swipe-next', '(a) Slow slide from Pip to Kitchen renovation, release, settle', 'sw-home', async (page, shot, settle) => {
    const b = await pill(page); const y = b.y + b.height / 2;
    await shot('start'); await page.mouse.move(b.x + b.width - 60, y); await page.mouse.down();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(b.x + b.width - 60 - i * 11, y); await page.waitForTimeout(25); await shot(`drag ${i * 11}px`); }
    await page.mouse.up(); await settle(750, 'settle');
  });

  // (b) The rubber band past the last pinned Space: resistance while held, a spring back on release.
  await gesture(browser, 'b-rubber-band', '(b) Rubber band at Taxes 2026, the last pinned Space', 'sw-home', async (page, shot, settle) => {
    await page.click('.one-pins .one-pin:nth-child(3)'); await page.waitForTimeout(500);
    const b = await pill(page); const y = b.y + b.height / 2;
    await shot('on Taxes'); await page.mouse.move(b.x + b.width - 60, y); await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(b.x + b.width - 60 - i * 24, y); await page.waitForTimeout(25); await shot(`finger ${i * 24}px`); }
    await page.mouse.up(); await settle(650, 'spring back');
  });

  // (c) Swipe in from the left edge: the side panel follows the finger, then settles open.
  await gesture(browser, 'c-panel-edge', '(c) Edge swipe opens the side panel', 'sw-home', async (page, shot, settle) => {
    const y = 420; await shot('start'); await page.mouse.move(6, y); await page.mouse.down();
    for (let i = 1; i <= 14; i++) { await page.mouse.move(6 + i * 16, y); await page.waitForTimeout(25); await shot(`drag ${i * 16}px`); }
    await page.mouse.up(); await settle(650, 'settle');
  });

  // (d) Tap a Space in the open panel: the panel closes and the Space slides in from its side.
  await gesture(browser, 'd-panel-pick', '(d) Menu button opens the panel; tapping Japan trip closes it and slides the Space in', 'sw-home', async (page, shot, settle) => {
    await shot('start'); await page.click('.one-page.cur .one-menu'); await settle(450, 'open');
    await page.click('.one-panel [data-row="japan"]'); await settle(650, 'pick');
  });

  await browser.close();
  fs.rmSync(path.join(OUT, '_video'), { recursive: true, force: true });
})();

async function four(browser) {
  const bar = async (page) => page.locator('.t4-bar').boundingBox();

  // (a) Drag the tab bar itself from Pip toward Kitchen renovation: the page and the tab mark travel with the finger.
  await gesture(browser, 'a-tab-slide', '(a) Slow drag on the tab bar from Pip to Kitchen renovation, release, settle', 't-main', async (page, shot, settle) => {
    const b = await bar(page); const y = b.y + b.height / 2;
    await shot('start'); await page.mouse.move(b.x + 300, y); await page.mouse.down();
    for (let i = 1; i <= 14; i++) { await page.mouse.move(b.x + 300 - i * 11, y); await page.waitForTimeout(25); await shot(`drag ${i * 11}px`); }
    await page.mouse.up(); await settle(750, 'settle');
  });

  // (b) Past the last tab (Running plan): resistance while held, a spring back on release.
  await gesture(browser, 'b-rubber-band', '(b) Rubber band at Running plan, the last tab', 't-main', async (page, shot, settle) => {
    await page.click('.t4-tab:nth-last-of-type(1)'); await page.waitForTimeout(500);
    const z = await page.locator('.one-page.cur .t4-zone .cmp').boundingBox(); const y = z.y + z.height / 2;
    await shot('on Running'); await page.mouse.move(z.x + z.width - 60, y); await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(z.x + z.width - 60 - i * 24, y); await page.waitForTimeout(25); await shot(`finger ${i * 24}px`); }
    await page.mouse.up(); await settle(650, 'spring back');
  });

  // (c) The rail's sidebar button: the sidebar slides in and the rail rides along its edge.
  await gesture(browser, 'c-sidebar-open', '(c) Mac: the rail button opens the sidebar', 'r-space', async (page, shot, settle) => {
    await shot('rail alone'); await page.click('.r4-side'); await settle(520, 'opening');
  }, MAC);

  // (d) Drag Book club from the sidebar into the rail between Kitchen and Japan; a slot opens, release pins it there.
  await gesture(browser, 'd-drag-pin', '(d) Mac: drag Book club from the sidebar into the rail', 'r-sidebar', async (page, shot, settle) => {
    const r = await page.locator('.four-side [data-row="books"]').boundingBox();
    const k = await page.locator('.r4 [data-pin="kitchen"]').boundingBox();
    const from = { x: r.x + 60, y: r.y + r.height / 2 }; const to = { x: k.x + k.width / 2, y: k.y + k.height + 4 };
    await shot('start'); await page.mouse.move(from.x, from.y); await page.mouse.down();
    const n = 14;
    for (let i = 1; i <= n; i++) { const t = i / n; const e = 1 - (1 - t) ** 2;
      await page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e); await page.waitForTimeout(20); await shot(i === n ? 'over the slot' : 'dragging'); }
    await settle(200, 'held');
    await page.mouse.up(); await settle(400, 'dropped');
  }, MAC);
}

/** A·5: open then close a morph, slowed 4×. `metric` reads how far along it is (0 closed … 1 open) for the labels. */
async function morph(browser, { out, name, title, url, vp, open, close, metric, reduce = false }) {
  if (process.argv[4] && !process.argv[4].split(',').includes(name)) return;
  const SCALE = 4;
  const dir = path.join(out, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const vid = path.join(out, '_video');
  const run = async (slow) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: reduce ? 'reduce' : 'no-preference', recordVideo: { dir: vid, size: vp } });
    if (slow && !reduce) await ctx.addInitScript((s) => { window.BOTTO_TIME_SCALE = s; }, SCALE); // the spring's clock
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(url, { waitUntil: 'networkidle' }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
    // The CSS crossfade's clock. It also slows rAF time, so it is never used for the springs.
    if (slow && reduce) { const cdp = await ctx.newCDPSession(page); await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SCALE }); }
    const frames = []; const t0 = Date.now();
    const shot = async (phase) => {
      const p = path.join(dir, `f-${String(frames.length).padStart(2, '0')}.png`); await page.screenshot({ path: p });
      const m = await page.evaluate(metric);
      frames.push({ p, phase, m, label: `${phase} ${Math.round((Date.now() - t0) / (slow ? SCALE : 1))} ms  ${m.toFixed(2)}` });
    };
    const settle = async (phase, ms) => { const end = Date.now() + ms; while (Date.now() < end) await shot(phase); };
    if (slow) { await shot('open'); await open(page); await settle('open', 1900); await close(page); await settle('close', 1900); }
    else { await page.waitForTimeout(300); await open(page); await page.waitForTimeout(800); await close(page); await page.waitForTimeout(800); }
    const video = page.video(); await ctx.close();
    const webm = path.join(out, `${name}${slow ? '-4x-slower' : ''}.webm`); fs.renameSync(await video.path(), webm);
    return { frames, errs, webm };
  };
  const real = await run(false);
  const slow = await run(true);
  const frames = slow.frames;
  const sheet = path.join(out, `${name}-sheet.png`);
  execFileSync('python3', ['-I', '-c', SHEET, sheet, `${title} — ${frames.length} frames, 4× slower (ms are real time; the number is progress)`, JSON.stringify(frames.map((f) => [f.p, f.label]))]);
  // The decision sequence: the frames nearest each target, open then close.
  const seq = path.join(out, `${name}-sequence`); fs.rmSync(seq, { recursive: true, force: true }); fs.mkdirSync(seq, { recursive: true });
  const pick = (phase, want) => frames.filter((f) => f.phase === phase).reduce((a, f) => (Math.abs(f.m - want) < Math.abs(a.m - want) ? f : a));
  const chosen = [...[0, 1 / 3, 2 / 3, 1].map((v) => pick('open', v)), ...[1, 2 / 3, 1 / 3, 0].map((v) => pick('close', v))];
  chosen.forEach((f, i) => fs.copyFileSync(f.p, path.join(seq, `${String(i + 1).padStart(2, '0')}.png`)));
  const errs = [...real.errs, ...slow.errs];
  console.log(`${name.padEnd(16)} ${String(frames.length).padStart(3)} frames  chosen: ${chosen.map((f) => f.m.toFixed(2)).join(' ')}  ${errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'}`);
  console.log(`  ${sheet}\n  ${seq}/01–08.png\n  ${real.webm}\n  ${slow.webm}`);
}

async function five(browser) {
  const out = OUT; const base = 'http://127.0.0.1:8761';
  const mac = path.join(out, 'mac', 'motion'), ipad = path.join(out, 'ipad', 'motion');
  for (const d of [mac, ipad]) fs.mkdirSync(d, { recursive: true });
  const macP = () => { const r = document.querySelector('.five-mac'); return r.classList.contains('morphing') ? +r.style.getPropertyValue('--p') : r.classList.contains('open') ? 1 : 0; };
  const fadeP = () => +getComputedStyle(document.querySelector('.five-side')).opacity;
  await morph(browser, { out: mac, name: 'mac-morph', title: 'Mac: the rail morphs into the sidebar (button), then back (⌃⌘S)', url: `${base}/a-home-dock.html#step=r-space&theme=light`, vp: { width: 1440, height: 900 },
    open: (p) => p.click('.r4-side'), close: (p) => p.keyboard.press('Control+Meta+KeyS'), metric: macP });
  await morph(browser, { out: ipad, name: 'ipad-morph', title: 'iPad: the rail morphs into the sidebar (rail button), then back (sidebar button)', url: `${base}/a-home-ipad.html#step=i-space&theme=light`, vp: { width: 1180, height: 820 },
    open: (p) => p.click('.r4-side'), close: (p) => p.click('.five-toggle'), metric: macP });
  await morph(browser, { out: mac, name: 'mac-reduced', title: 'Mac, Reduce Motion on: the rail and sidebar crossfade in place', url: `${base}/a-home-dock.html#step=r-space&theme=light`, vp: { width: 1440, height: 900 },
    open: (p) => p.click('.r4-side'), close: (p) => p.keyboard.press('Control+Meta+KeyS'), metric: fadeP, reduce: true });
  fs.rmSync(path.join(mac, '_video'), { recursive: true, force: true }); fs.rmSync(path.join(ipad, '_video'), { recursive: true, force: true });
}
