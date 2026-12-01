// PROTOTYPE TOOL. Screenshots every step of one direction.
// usage (from the scratchpad pw dir that has playwright-core):
//   node <this file> <direction file, e.g. a-home.html> <out dir> [steps comma list] [themes comma list]
// Size: SHOT_W / SHOT_H env (default 1180×760). Unknown step ids are numbered by their place in the list.
// Needs the static server: python3 -m http.server 8761 --bind 127.0.0.1 (from prototypes/desktop-directions)
const path = require('path');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));
const STEPS = ['launch','setup','provider','first','return','new','approval','files','preview','bot','pair','err-engine','err-conn','err-send'];
(async () => {
  const [file, out, stepList, themeList] = process.argv.slice(2);
  const steps = stepList ? stepList.split(',') : STEPS;
  const themes = themeList ? themeList.split(',') : ['light'];
  const browser = await chromium.launch({ executablePath: '/Users/sree/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' });
  require('fs').mkdirSync(out, { recursive: true });
  for (const theme of themes) for (const step of steps) {
    const page = await browser.newPage({ viewport: { width: +(process.env.SHOT_W || 1180), height: +(process.env.SHOT_H || 760) }, deviceScaleFactor: 2, colorScheme: theme });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
    await page.goto(`http://127.0.0.1:8761/${file}?step=${step}&theme=${theme}&still=1`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const n = String((STEPS.includes(step) ? STEPS.indexOf(step) : steps.indexOf(step)) + 1).padStart(2, '0');
    const p = path.join(out, `${n}-${step}-${theme}.png`);
    await page.screenshot({ path: p });
    console.log(p, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
    await page.close();
  }
  await browser.close();
})();
