// Scripted play-test: node tools/play.cjs "<query>" "key:ms,key+key:ms,shot:name,eval:js" outdir
const { chromium } = require('playwright');
(async () => {
  const [q = '', steps = '', out = '.', w = '1280', h = '720'] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 600)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 400)); });
  await page.goto('http://localhost:3000/?auto=1&' + q, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 180000 });
  const state = () => page.evaluate(() => { const g = window.__game, p = g.player; return `${g.sport.id} pos ${p.pos.x.toFixed(0)},${p.pos.y.toFixed(0)},${p.pos.z.toFixed(0)} speed ${(p.vel.length() * 3.6).toFixed(0)}km/h vy ${p.vel.y.toFixed(1)} ground ${p.onGround} mode ${p.mode || ''} agl ${(p.pos.y - g.terrain.height(p.pos.x, p.pos.z)).toFixed(1)} fps ${(g.fps || 0).toFixed(1)}`; });
  for (const step of steps.split(',').filter(Boolean)) {
    const [a, b] = [step.slice(0, step.indexOf(':')), step.slice(step.indexOf(':') + 1)];
    if (a === 'shot') await page.screenshot({ path: `${out}/${b}.png` });
    else if (a === 'eval') console.log('eval', JSON.stringify(await page.evaluate(b)));
    else if (a === 'wait') await page.waitForTimeout(+b);
    else { const keys = a.split('+'); for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(+b); for (const k of keys) await page.keyboard.up(k); }
    console.log(step.slice(0, 40).padEnd(40), await state());
  }
  await browser.close();
})();
