// Screenshot helper: node tools/shot.cjs "<query>" out.png [waitMs] [w] [h]
const { chromium } = require('playwright');
(async () => {
const [q = '', out = 'shot.png', wait = '4000', w = '1280', h = '720'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 800)));
await page.goto('http://localhost:3000/?' + q, { waitUntil: 'load' });
try { await page.waitForFunction('window.__ready === true', null, { timeout: 180000 }); } catch { console.log('timeout waiting for ready'); }
await page.waitForTimeout(+wait);
if (process.env.KEYS) { for (const k of process.env.KEYS.split(',')) { const [key, ms] = k.split(':'); await page.keyboard.down(key); await page.waitForTimeout(+ms || 100); await page.keyboard.up(key); } await page.waitForTimeout(500); }
if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
await page.screenshot({ path: out });
await browser.close();
})();
