// Contact sheet of the rider in each sport: node tools/poses.cjs outdir
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || '.';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 600)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 400)); });
  await page.goto('http://localhost:3000/?auto=1&t=11&q=low&photo=1', { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 180000 });
  const shots = (process.argv[3] || 'walk,ski,board,wingsuit,superman,pogo').split(',');
  for (const s of shots) {
    await page.evaluate((s) => {
      const g = window.__game; g.paused = true;
      g.travelTo(2600, 5200); g.setSport(s); g.player.yaw = 1.8; g.sport.enter(g.player, g.world);
      if (s === 'wingsuit') { g.player.pos.y += 60; g.player.mode = 'fly'; g.player.flyTime = 3; g.player.vel.set(30, -12, 0); g.player.onGround = false; }
      if (s === 'superman') { g.player.pos.y += 60; g.player.vel.set(40, 0, 0); g.player.onGround = false; }
      g.paused = false; g.chase.zoom = 0.5; g.chase.yaw = 1.8 + 2.2; g.chase.pitch = 0.15; g.chase.sinceLook = -100;
    }, s);
    await page.waitForTimeout(s === 'pogo' ? 2500 : 1800);
    await page.evaluate(() => { const g = window.__game; g.paused = true; g.chase.yaw = g.player.yaw + 2.3; g.chase.sinceLook = -100; });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/pose_${s}.png` });
  }
  await browser.close();
})();
