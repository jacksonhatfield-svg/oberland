// Screenshots of set-piece moments: node tools/tour.cjs outdir [names]
const { chromium } = require('playwright');
const SHOTS = {
  wingsuit: [`t=9.5`, `g.travel('murren-edge'); g.sim(0.1, {camYaw:1.57}, ['jump']); g.sim(5.5, {moveX: 0.25});`],
  pogo: [`t=11`, `g.travel('lauterbrunnen'); g.sim(2.6, {jump:true}); g.sim(0.9, {});`],
  falls: [`t=10.5`, `g.travel('staubbach'); g.chase.yaw = -1.5; g.chase.pitch = -0.45; g.chase.sinceLook = -99;`],
  board: [`t=15.5`, `g.travel('birg'); g.sim(9, {moveX: 0.25});`],
  murren: [`t=17.6`, `g.travel('murren'); g.chase.yaw = 1.2; g.chase.sinceLook = -99;`],
  fly: [`t=8`, `g.travel('trummelbach'); g.setSport('superman'); g.sim(1.5, {jump:true}); g.sim(4, {moveY:1, camYaw: 0, camPitch: -0.15}); g.chase.yaw = 0.3; g.chase.sinceLook=-99;`],
  ski: [`t=10.75`, `g.travel('allmendhubel'); g.sim(6, {});`],
  start: [`x=1`, `g.paused = true; g.hud.showStart(true);`],
  map: [`x=1`, `g.hud.showMap(true);`],
  overview: [`t=10.75`, `g.travel('trummelbach'); g.setSport('superman'); g.player.pos.y = 1750; g.player.onGround = false; g.sim(0.2, {camYaw: 0}); g.chase.yaw = 3.14; g.chase.pitch = 0.1; g.chase.sinceLook = -99;`],
  night: [`t=19`, `g.travel('wengen'); g.chase.yaw = 3.9; g.chase.pitch = 0.05; g.chase.sinceLook = -99;`],
};
(async () => {
  const out = process.argv[2] || '.', names = (process.argv[3] || Object.keys(SHOTS).join(',')).split(',');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const name of names) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: +process.env.DSF || 1 });
    page.on('pageerror', (e) => console.log('[pageerror]', name, e.message.slice(0, 600)));
    page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', name, m.text().slice(0, 300)); });
    await page.goto(`http://localhost:3000/?auto=1&q=${process.env.Q || 'medium'}&${SHOTS[name][0]}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
    await page.evaluate(`{ const g = window.__game; g.paused = true; ${SHOTS[name][1]} }`);
    await page.waitForTimeout(+process.env.WAIT || 9000);
    await page.screenshot({ path: `${out}/tour_${name}.png` });
    await page.close();
  }
  await browser.close();
})();
