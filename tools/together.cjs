// Two riders in one room, each in a browser of their own: node tools/together.cjs [outdir] [quality]
// Needs the site on http://localhost:3000 (npm run build, then serve ./out) and the room server on ws://127.0.0.1:8787 (npm run dev in server/).
const { chromium } = require('playwright');
(async () => {
  const [out = '.', quality = 'low'] = process.argv.slice(2), room = `test-${Math.random().toString(36).slice(2, 8)}`, rooms = process.env.ROOMS || 'ws://127.0.0.1:8787';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failed = 0; const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); if (!ok) failed++; };
  const open = async (name, more = '') => {
    const context = await browser.newContext({ viewport: { width: +(process.env.W || 800), height: +(process.env.H || 450) } }); await context.addInitScript(([n, outfit]) => { try { localStorage.setItem('oberland.name', n); if (outfit) localStorage.setItem('oberland.outfit', outfit); } catch { /* no storage */ } }, [name, name === 'Anna' ? JSON.stringify({ jacket: 'glacier', trousers: 'sand', helmet: 'yellow' }) : '']);
    const page = await context.newPage(); page.on('pageerror', (e) => { console.log(`[${name} pageerror]`, e.message.slice(0, 500)); failed++; }); page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name} error]`, m.text().slice(0, 300)); });
    await page.goto(`http://localhost:3000/?auto=1&q=${quality}&spawn=above-murren&sport=ski&rooms=${encodeURIComponent(rooms)}&room=${room}${more}`, { waitUntil: 'load' }); await page.waitForFunction('window.__ready === true', null, { timeout: 900000 }); return page;
  };
  const [a, b] = await Promise.all([open('Anna'), open('Ben')]); // side by side: drawing without a graphics card is slow
  const until = (page, js, ms = 20000) => page.waitForFunction(js, null, { timeout: ms }).then(() => true, () => false);
  check('both are in the room', (await until(a, '__game.together.on && __game.together.list.length === 1')) && (await until(b, '__game.together.on && __game.together.list.length === 1')));
  check('each knows the other by name', (await a.evaluate('__game.together.list[0].name')) === 'Ben' && (await b.evaluate('__game.together.list[0].name')) === 'Anna');
  check('the address carries the room', (await a.evaluate('location.search')).includes(`room=${room}`));
  // Ben stands eight metres down the slope from Anna and turns to look at her
  await a.evaluate('(() => { const g = __game; g.paused = true; })()');
  const at = await a.evaluate('(() => { const p = __game.player.pos; return [p.x, p.y, p.z, __game.player.yaw]; })()');
  await b.evaluate(`(() => { const g = __game, [x, y, z, yaw] = ${JSON.stringify(at)}; g.paused = true; g.placeAt({ x: x + Math.sin(yaw) * 8, z: z + Math.cos(yaw) * 8, yaw: yaw + Math.PI, sport: 'walk' }); g.chase.yaw = yaw + Math.PI; g.chase.pitch = 0.1; g.chase.snap(g.view); })()`);
  check('Ben sees Anna where she is', await until(b, `(() => { const p = __game.together.list[0]; return p.seen && Math.hypot(p.who.pos.x - ${at[0]}, p.who.pos.z - ${at[2]}) < 0.5; })()`), JSON.stringify(await b.evaluate('(() => { const p = __game.together.list[0]; return [p.seen, +p.who.pos.x.toFixed(1), +p.who.pos.z.toFixed(1), p.who.vis.pose, p.who.vis.gear]; })()')));
  await b.waitForTimeout(2500);
  check('as a full rider, on skis', await b.evaluate('(() => { const p = __game.together.list[0]; return !!p.model && p.model.rider.root.visible && p.who.vis.gear === "ski" && p.model.rider.gear.skiL.visible; })()'));
  check('in the clothes she chose', await b.evaluate('(() => { const p = __game.together.list[0], w = p.model.wardrobe.worn; return p.colour === 0x4f9ab8 && w.jacket === "glacier" && w.trousers === "sand" && w.helmet === "yellow" && __game.village.wardrobe.worn.jacket === "signal"; })()'), await b.evaluate('__game.together.list[0].look'));
  await b.screenshot({ path: `${out}/together-near.png` });
  // Anna skis off; Ben watches her go
  const before = await b.evaluate('__game.together.list[0].who.pos.clone()');
  await a.evaluate('(() => { __game.paused = false; })()'); for (let i = 0; i < 24; i++) { await a.evaluate('__game.sim(0.25, { moveY: 1, boost: true })'); await a.waitForTimeout(250); } // a quarter of a second of riding at a time, as fast as it is drawn
  const gone = await a.evaluate('(() => { const p = __game.player; __game.paused = true; return { x: p.pos.x, y: p.pos.y, z: p.pos.z, kmh: p.vel.length() * 3.6 }; })()'); await until(b, `(() => { const p = __game.together.list[0].who.pos; return Math.hypot(p.x - ${gone.x}, p.z - ${gone.z}) < 1; })()`, 60000);
  const seen = await b.evaluate('(() => { const p = __game.together.list[0]; return { x: p.who.pos.x, y: p.who.pos.y, z: p.who.pos.z, range: p.range, model: !!p.model, figure: !!p.figure?.visible }; })()');
  check('Anna has moved', Math.hypot(gone.x - before.x, gone.z - before.z) > 5, `${Math.hypot(gone.x - before.x, gone.z - before.z).toFixed(0)} m at ${gone.kmh.toFixed(0)} km/h`);
  check('and Ben saw her go there', Math.hypot(seen.x - gone.x, seen.y - gone.y, seen.z - gone.z) < 1.5, `${Math.hypot(seen.x - gone.x, seen.y - gone.y, seen.z - gone.z).toFixed(2)} m off`);
  await b.screenshot({ path: `${out}/together-gone.png` });
  // the valley is one valley
  await a.evaluate('__game.settings.set("hour", 18.5)'); check('a change of hour reaches the other', await until(b, 'Math.abs(__game.sky.hour - 18.5) < 0.02', 40000), String(await b.evaluate('__game.sky.hour')));
  await b.evaluate('__game.settings.set("weather", "snow")'); check('and of weather', await until(a, '__game.settings.get("weather") === "snow"', 40000));
  // Ben goes to Anna
  const went = await b.evaluate(`(() => { const g = __game, p = g.together.list[0]; g.paused = true; g.together.goTo(p); const me = g.player.pos; return { dist: Math.hypot(me.x - ${gone.x}, me.z - ${gone.z}), seen: Math.hypot(p.who.pos.x - ${gone.x}, p.who.pos.z - ${gone.z}), sport: g.sport.id, yaw: p.who.yaw }; })()`); check('"Go to" lands beside her, on skis too', went.dist < 8 && went.sport === 'ski', JSON.stringify(went));
  await b.evaluate('(() => { const g = __game, p = g.together.list[0].who.pos, me = g.player.pos; g.chase.yaw = Math.atan2(p.x - me.x, p.z - me.z); g.chase.pitch = 0.15; g.paused = false; })()'); await b.waitForTimeout(2500); await b.screenshot({ path: `${out}/together-joined.png` });
  check('her name is over her head', await until(b, '(() => { const t = __game.together.list[0].tag; return !!t && t.root.classList.contains("on") && t.name.textContent === "Anna"; })()', 15000));
  check('and she is a dot on the minimap', await b.evaluate('(() => { const d = document.querySelector(".mini-rider"); return !!d && !d.classList.contains("gone"); })()'));
  await b.evaluate('__game.openMap()'); check('the map has a pin for her', await until(b, '!!document.querySelector(".pin.rider:not([hidden])")', 15000)); await b.waitForTimeout(6000); await b.evaluate('document.querySelector(".pin.rider").focus()'); await b.waitForTimeout(4000); await b.screenshot({ path: `${out}/together-map.png` });
  await b.evaluate('(() => { __game.closeMap(); __game.pause(); __game.hud.open("together"); })()'); await b.waitForTimeout(2500); check('the page lists her', (await b.evaluate('document.querySelector(".riders b")?.textContent')) === 'Anna'); await b.screenshot({ path: `${out}/together-page.png` });
  await b.evaluate('(() => { __game.hud.back(); __game.play(); })()');
  // leaving
  await a.evaluate('__game.together.leave()'); check('leaving empties the other\'s room', await until(b, '__game.together.list.length === 0', 30000)); check('and clears the address', !(await a.evaluate('location.search')).includes('room='));
  console.log(failed ? `${failed} failed` : 'all passed'); await browser.close(); process.exit(failed ? 1 : 0);
})();
