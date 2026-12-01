// PROTOTYPE TOOL. Screenshots phone screens of one direction at iPhone size (393×852 @3x; SHOT_W / SHOT_H env override, e.g. 390×844).
// usage (from the scratchpad pw dir): node <this file> <phone file> <out dir> <screen ids comma list> [themes comma list]
const path = require('path');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));
(async () => {
  const [file, out, screenList, themeList] = process.argv.slice(2);
  const themes = themeList ? themeList.split(',') : ['light'];
  const browser = await chromium.launch({ executablePath: '/Users/sree/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' });
  require('fs').mkdirSync(out, { recursive: true });
  const screens = screenList.split(',');
  for (const theme of themes) for (const [i, screen] of screens.entries()) {
    const page = await browser.newPage({ viewport: { width: +(process.env.SHOT_W || 393), height: +(process.env.SHOT_H || 852) }, deviceScaleFactor: 3, colorScheme: theme, isMobile: true, hasTouch: true });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|sandbox|Blocked/.test(m.text())) errs.push(m.text()); });
    await page.goto(`http://127.0.0.1:8761/${file}#screen=${screen}&theme=${theme}&still=1`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const p = path.join(out, `phone-${i + 1}-${screen}-${theme}.png`);
    await page.screenshot({ path: p });
    console.log(p, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
    await page.close();
  }
  await browser.close();
})();
