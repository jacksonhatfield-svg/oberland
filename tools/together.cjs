// Two riders in one room, each in a browser of their own: node tools/together.cjs [outdir] [quality]
// Needs the site on http://localhost:3000, or at SITE (npm run build, then serve ./out), and the room server on ws://127.0.0.1:8787, or at ROOMS (npm run dev in server/).
const { chromium } = require('playwright');
(async () => {
  const [out = '.', quality = 'low'] = process.argv.slice(2), room = `test-${Math.random().toString(36).slice(2, 8)}`, rooms = process.env.ROOMS || 'ws://127.0.0.1:8787', site = process.env.SITE || 'http://localhost:3000';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failed = 0; const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); if (!ok) failed++; };
  const open = async (name, more = '') => {
    const context = await browser.newContext({ viewport: { width: +(process.env.W || 800), height: +(process.env.H || 450) } }); await context.addInitScript(([n, outfit]) => { try { localStorage.setItem('oberland.name', n); if (outfit) localStorage.setItem('oberland.outfit', outfit); } catch { /* no storage */ } }, [name, name === 'Anna' ? JSON.stringify({ jacket: 'glacier', trousers: 'sand', helmet: 'yellow' }) : '']);
    const page = await context.newPage(); page.on('pageerror', (e) => { console.log(`[${name} pageerror]`, e.message.slice(0, 500)); failed++; }); page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name} error]`, m.text().slice(0, 300)); });
    await page.goto(`${site}/?auto=1&q=${quality}&spawn=above-murren&sport=ski&rooms=${encodeURIComponent(rooms)}&room=${room}${more}`, { waitUntil: 'load' }); await page.waitForFunction('window.__ready === true', null, { timeout: 900000 }); return page;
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
  check('in the clothes she chose', await b.evaluate('(() => { const p = __game.together.list[0], w = p.model.wardrobe.worn; return p.colour === 0x4f9ab8 && w.jacket === "glacier" && w.trousers === "sand" && w.helmet === "yellow" && __game.village.wardrobe.worn.jacket === "clay"; })()'), await b.evaluate('__game.together.list[0].look'));
  await b.screenshot({ path: `${out}/together-near.png` });
  const pieces = '(() => { const r = __game.together.list[0].model.rider, d = r.dress; return { ...d.worn, drawn: d.whole[0].g.drawRange.count, mine: __game.village.wardrobe.rider.dress.whole[0].g.drawRange.count, own: d.whole[0].g.index !== __game.village.wardrobe.rider.dress.whole[0].g.index }; })()';
  const shell = await b.evaluate(pieces); check('cut as a shell, straight trousers and a helmet, beside his own hoodie', shell.top === 'shell' && shell.legs === 'straight' && shell.hat === 'helmet' && shell.own && shell.drawn !== shell.mine && shell.drawn > 9000, JSON.stringify(shell));
  await a.evaluate('(() => { const w = __game.village.wardrobe; w.wear("jacket", "pine"); w.wear("trousers", "dune"); w.wear("helmet", "mustard"); w.wear("suit", "jay"); })()');
  check('she changes into a hoodie, baggy trousers and a beanie, and he sees it', await until(b, '(() => { const p = __game.together.list[0], w = p.model.rider.dress.worn; return p.colour === 0x2e4438 && w.top === "hoodie" && w.legs === "baggy" && w.hat === "beanie"; })()'), JSON.stringify(await b.evaluate(pieces)));
  await b.waitForTimeout(1500); await b.screenshot({ path: `${out}/together-hoodie.png` });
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
  // Anna flies the wingsuit and goes over backwards; Ben hangs in the air beside her
  const air = await a.evaluate('(() => { const g = __game; g.paused = true; g.placeAt({ x: 4290, z: 3720, yaw: 3.0, sport: "wingsuit", alt: 2300, speed: 45 }); g.sim(2.5, {}); const p = g.player; return [p.pos.x, p.pos.y, p.pos.z, p.yaw]; })()');
  const beside = async () => b.evaluate(`(() => { const g = __game, w = g.together.list[0].who, s = w.yaw - 0.5; g.paused = true; g.player.pos.set(w.pos.x - Math.sin(s) * 7, w.pos.y + 1.5, w.pos.z - Math.cos(s) * 7); g.player.vel.set(0, 0, 0); g.chase.yaw = Math.atan2(w.pos.x - g.player.pos.x, w.pos.z - g.player.pos.z); g.chase.pitch = 0.2; g.chase.snap(g.view); })()`);
  await b.evaluate(`(() => { const g = __game; g.paused = true; g.placeAt({ x: ${air[0]}, z: ${air[2]}, yaw: ${air[3]}, sport: 'wingsuit', alt: ${air[1]} + 3, speed: 0 }); })()`); await until(b, `Math.hypot(__game.together.list[0].who.pos.x - ${air[0]}, __game.together.list[0].who.pos.z - ${air[2]}) < 1`); await beside(); await b.waitForTimeout(2500);
  check('Ben sees her in the wingsuit she chose', await b.evaluate('(() => { const p = __game.together.list[0], r = p.model?.rider; return !!r && p.who.vis.pose === "wing" && r.gear.wing.mesh.visible && p.model.wardrobe.worn.suit === "jay" && r.dress.dyes[0].getHex() === 0x2f7ea6; })()')); await b.screenshot({ path: `${out}/together-wing.png` });
  await a.evaluate('__game.sim(0.42, { sink: true }, ["sink"])'); const over = await a.evaluate('(() => { const v = __game.player.vis, q = __game.player.quat; return { trick: v.trick, kind: v.kind, q: [q.x, q.y, q.z, q.w] }; })()');
  const turned = await until(b, `(() => { const { vis: v, quat: q } = __game.together.list[0].who, o = ${JSON.stringify(over)}; return v.kind === o.kind && Math.abs(v.trick - o.trick) < 0.02 && Math.abs(q.x * o.q[0] + q.y * o.q[1] + q.z * o.q[2] + q.w * o.q[3]) > 0.999; })()`);
  check('and half way through a backflip, folded and turned as she is', turned && over.kind === -1 && over.trick > 0.3, JSON.stringify(over)); await beside(); await b.waitForTimeout(2500); await b.screenshot({ path: `${out}/together-flip.png` });
  // the run belongs to whoever rides it, the light and the snow to the room
  // Anna stands in the snow meanwhile, playing, so that her light goes on with the room's clock; `kept` asks whether a page shows the hour that clock has reached, and the snow line it began with
  await a.evaluate('(() => { const g = __game; g.placeAt({ x: 2940, z: 5505, yaw: 1.57, sport: "walk" }); g.paused = false; })()');
  const valley = (page) => page.evaluate('({ hour: +__game.sky.hour.toFixed(2), due: +__game.together._hour().toFixed(2), snow: Math.round(__game.terrain.snowLine), run: __game.run.on, room: __game.together.shared && { ...__game.together.shared } })'), a0 = await valley(a);
  const kept = (page) => until(page, `__game.together.on && Math.abs(__game.sky.hour - __game.together._hour()) < 0.04 && Math.round(__game.terrain.snowLine) === ${a0.snow}`, 40000), both = async () => (await kept(a)) && (await kept(b)) && Math.abs(await b.evaluate('__game.together._hour()') - await a.evaluate('__game.together._hour()')) < 0.04, now = async () => JSON.stringify([await valley(a), await valley(b)]);
  await b.evaluate('(() => { const g = __game; g.paused = true; g.run.start(); g.sim(4, { moveY: 1 }); g.paused = false; })()'); await b.waitForTimeout(6000); const a1 = await valley(a), b1 = await valley(b);
  check('Ben starts the run in the room and rides it', b1.run && !a1.run); check('and the hour and the snow line stay the room\'s, for him and for her', a1.hour >= a0.hour && b1.hour >= a0.hour && b1.snow === a0.snow && (await both()), await now());
  await b.evaluate('__game.settings.set("weather", "clear")'); check('what he then changes takes nothing of the run with it', (await until(a, '__game.settings.get("weather") === "clear"', 40000)) && (await both()), await now());
  await b.evaluate('(() => { const g = __game; g.paused = true; g.together.leave(); g.run.start(); g.paused = false; })()'); check('alone again, the run brings its own morning and its own snow', await until(b, '__game.run.on && Math.abs(__game.sky.hour - 7.75) < 0.2 && __game.terrain.snowLine === 1350', 40000), JSON.stringify(await valley(b)));
  await b.evaluate(`__game.together.join('${room}')`); check('and joining in the middle of it brings the room\'s back', (await until(b, '__game.together.on', 40000)) && (await both()) && (await b.evaluate('__game.run.on')), await now());
  await b.evaluate('__game.together.leave()'); await b.evaluate('__game.run.start()'); await until(b, '__game.terrain.snowLine === 1350'); await b.evaluate(`__game.together.join('${room}-b')`); check('a room begun during the run gets the snow line the player had', await until(b, `__game.together.on && __game.together.shared?.snow === ${a0.snow} && Math.round(__game.terrain.snowLine) === ${a0.snow}`, 40000), JSON.stringify(await valley(b)));
  await b.evaluate(`__game.together.join('${room}')`); await until(a, '__game.together.list.length === 1', 30000);
  // leaving
  await a.evaluate('__game.together.leave()'); check('leaving empties the other\'s room', await until(b, '__game.together.list.length === 0', 30000)); check('and clears the address', !(await a.evaluate('location.search')).includes('room='));
  console.log(failed ? `${failed} failed` : 'all passed'); await browser.close(); process.exit(failed ? 1 : 0);
})();
