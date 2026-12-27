// Oberland: boot, game states, the main loop and the glue between systems.
import * as THREE from 'three';
import { letGo, loadLand, loadTrees, peopleArrived } from './data.js';
import { Progress } from './progress.js';
import { Loading } from './ui/loading.js';
import { Stats } from './ui/stats.js';
import { buildShaders, whenBuilt } from './shaders.js';
import { Terrain } from './terrain.js';
import { SkySystem } from './sky.js';
import { Post } from './post.js';
import { shared, makeNoiseTexture } from './lighting.js';
import { Trees } from './trees.js';
import { Buildings } from './buildings.js';
import { Lifts } from './lifts.js';
import { Water } from './water.js';
import { plant } from './hedges.js';
import { addCrossings, clearBridge } from './crossings.js';
import { loadCharacter } from './character.js';
import { stand } from './stand.js';
import { Input, blankStep } from './input.js';
import { FixedClock, STEP } from './clock.js';
import { AdaptiveResolution, displayPeriod } from './resolution.js';
import { load, save, number, choice, loadPosition, clock as clockText } from './settings.js';
import { ChaseCamera } from './camera.js';
import { PointOfView } from './pov.js';
import { Views } from './views.js';
import { PhotoMode } from './photo.js';
import { Photo } from './ui/photo.js';
import { Particles } from './particles.js';
import { GameAudio, makeNoise } from './audio.js';
import { Music } from './music.js';
import { Ui } from './ui/index.js';
import { Minimap } from './ui/minimap.js';
import { SPORTS, sportById, initWorld, afterStep, rewind } from './sports/index.js';
import { Fx } from './fx.js';
import { Hero } from './hero.js';
import { groundAt, keepInside } from './sports/common.js';
import { PLACES, nearestPlace } from './places.js';
import { Explore } from './explore.js';
import { Transit } from './transit.js';
import { Town } from './town/town.js';
import { prepareGroundGently } from './earth.js';
import { Pistes } from './pistes.js';
import { Village } from './village.js';
import { Life, loadLife } from './life.js';
import { loadArt } from './art.js';
import { Weather } from './weather.js';
import { Intro } from './intro.js';
import { Run } from './run.js';
import { Together } from './together.js';
import { Caves } from './caves/index.js';

// `ratio` is in canvas pixels per CSS pixel. A MacBook's own panel is 2, so medium starts at about 40% of its pixels.
const QUALITY = {
  low: { ratio: { min: 0.6, start: 0.8, max: 1 }, shadow: 1024, shadowExtent: 60, treeFar: 1500, treeHi: 150, meadow: 0.65, ao: null, smaa: false },
  medium: { ratio: { min: 0.8, start: 1.25, max: 1.5 }, shadow: 2048, shadowExtent: 90, treeFar: 2600, treeHi: 260, meadow: 1, ao: null, smaa: true },
  high: { ratio: { min: 1.1, start: 1.75, max: 2 }, shadow: 4096, shadowExtent: 120, treeFar: 3800, treeHi: 380, meadow: 1.3, ao: 'Medium', smaa: true },
};
const DAWN = 5, DUSK = 22, HOLD_TO_RESPAWN = 0.6, BATCHES = 6, SETTLE = 24; // in how many parts everything is drawn once behind the loading screen, and the frames before it goes
const clamp = THREE.MathUtils.clamp;

class Emitter {
  constructor() { this.h = {}; }
  on(type, fn) { (this.h[type] ||= []).push(fn); return () => { this.h[type] = this.h[type].filter((f) => f !== fn); }; }
  emit(type, detail) { for (const fn of this.h[type] || []) fn(detail); for (const fn of this.h['*'] || []) fn({ type, ...detail }); }
}

function hasWebGL2() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}
const breath = new MessageChannel(), waiting = []; breath.port1.onmessage = () => waiting.shift()?.(); // a timer would be held up to a second in a hidden tab
const nextTask = () => new Promise((r) => { waiting.push(r); breath.port2.postMessage(0); });

export async function start(host) {
  const params = new URLSearchParams(location.search);
  const game = { events: new Emitter(), state: 'loading', scripted: params.has('auto'), qualityName: choice(params.get('q'), Object.keys(QUALITY), choice(load('quality'), Object.keys(QUALITY), 'medium')) };
  const hud = (game.hud = new Ui(host, game));
  if (!hasWebGL2()) {
    await hud.ask('This browser cannot draw the valley', 'Oberland needs WebGL 2. Turn on graphics acceleration in the browser settings (in Chrome: Settings, System), or try another browser.', 'Try again');
    location.reload(); return { dispose() { hud.dispose(); } };
  }
  game.display = displayPeriod(); const screen = Loading.on(host), progress = (game.progress = new Progress((f, text, info) => screen.progress(f, text, info)));
  const need = async (fn) => { for (;;) try { return await progress.wait(fn()); } catch (err) { console.error(err); await hud.ask('The valley did not finish loading', 'Check your connection. Whatever has already arrived is kept.', 'Try again'); } };
  const land = await need(loadLand); progress.begin();
  try { return await run(host, params, game, land, need); }
  catch (err) {
    console.error(err); await hud.ask('The valley could not be built', `The graphics card or browser reported a problem: ${err.message}`, 'Reload');
    location.reload(); return { dispose() { hud.dispose(); } };
  }
}

/** Builds the valley a piece at a time, so that the loading screen keeps moving. */
async function run(host, params, game, data, need) {
  const { hud, events, progress } = game, built = (share, text, phase = 'build') => { progress.step(share, phase, text); return nextTask(); };
  let quality = QUALITY[game.qualityName];
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const resolution = new AdaptiveResolution(quality.ratio, window.devicePixelRatio || 1); game.display.then((period) => resolution.setDisplay(period));
  renderer.setPixelRatio(resolution.ratio); renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const canvas = renderer.domElement; host.prepend(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, host.clientWidth / Math.max(1, host.clientHeight), 0.4, 70000);
  shared.uNoise.value = makeNoiseTexture();

  clearBridge(data); for (const _ of prepareGroundGently(data)) await nextTask(); // stations and railways stand on levelled ground, and people have shaped the rest
  await built(0.09, 'Laying the ground');
  const terrain = (game.terrain = new Terrain(data, renderer)); scene.add(terrain.group);
  terrain.snowLine = shared.uSnowLine.value = number(params.get('snow') ?? load('snow'), 700, 2600, terrain.snowLine);
  await built(0.08, 'Planting the trees'); data.trees = await need(() => loadTrees(data.meta)); plant(data, terrain); data.earth.fell(data.trees);
  const trees = new Trees(data, terrain, quality); scene.add(trees.group);
  await built(0.05, 'Raising the houses');
  const buildings = new Buildings(data, terrain); scene.add(buildings.group); for (const _ of buildings.raise(data)) await nextTask();
  await built(0.18, 'Stringing the cables');
  const lifts = new Lifts(data, terrain); const pistes = new Pistes(data, terrain); scene.add(lifts.group, pistes.group);
  const town = (game.town = new Town(scene, terrain, buildings, lifts));
  await built(0.04, 'Filling the rivers');
  const water = (game.water = new Water(data, terrain)); scene.add(water.group);
  await built(0.05, 'Preparing the light');
  const cliffLip = (p) => { // walk east to the lip of the big wall
    let x = p.x;
    for (let i = 0; i < 300; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 40, p.z) > 55) break;
    for (let i = 0; i < 60; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 6, p.z) > 11) break;
    return x - 1.5;
  };
  // keep every arrival spot, and the camera behind it, out of the trees; before the collision grids are built from the same records
  trees.clearFor(water, lifts, PLACES.filter((p) => !p.alt).flatMap((p) => { const x = p.edge ? cliffLip(p) : p.x; return [{ x, z: p.z }, { x: x - Math.sin(p.yaw) * 6, z: p.z - Math.cos(p.yaw) * 6 }]; }).concat(town.spots));
  const particles = new Particles(); scene.add(particles.points);
  const sky = (game.sky = new SkySystem(scene, renderer, terrain)); sky.setQuality(quality);
  await built(0.03);
  const post = new Post(renderer, scene, camera, quality), [character] = await need(() => peopleArrived().then(() => Promise.all([loadCharacter(), loadLife(), loadArt()]))); letGo();
  await built(0.02);
  const early = [buildShaders(renderer, scene, camera, post.composer.inputBuffer)]; await built(0.05); early.push(post.compile()); for (const p of early) p.catch(() => {}); // the card gets on with these while the rest is built
  await built(0.02);
  scene.add(character.root);
  hud.buildMapImage(data, terrain);
  await built(0.03, 'Opening the village');

  const world = (game.world = { terrain, buildings, lifts, particles, events, groundNormal: new THREE.Vector3(0, 1, 0), camYaw: 0, camPitch: 0, agl: 0, glide: 0, carve: 0 });
  initWorld(world, data); world.collision.nets.add(pistes.nets.filter((n) => n.s == null)); addCrossings(world.collision, water.crossings);
  const fx = new Fx(scene, world, data);
  await built(0.04);
  const player = (game.player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, stun: 0, vis: {} });
  world.crowd = []; // places for people, filled by the village and the stations before life is made: { x, y, z, yaw, pose, prop }
  town.settle(world, sky);
  const transit = (game.transit = new Transit(scene, world, data, game)); await built(0.02);
  const village = (game.village = new Village(scene, world, data, game)); await built(0.05);
  const life = (game.life = new Life(scene, world, data, game)), weather = (game.weather = new Weather(scene, world, sky, game));
  const explore = (game.explore = new Explore(game, data, scene)); game.lines = explore.lines; game.startLine = (id) => explore.start(id);
  const tour = (game.run = new Run(game, { scene, world, fx })); // the run: Start on the title
  const minimap = (game.minimap = new Minimap(hud.hud.nook, game));
  for (const _ of makeNoise()) await nextTask();
  await built(0.03);
  // what is drawn: the player, with position and orientation interpolated between the last two physics steps
  const view = (game.view = Object.create(player)); view.pos = new THREE.Vector3(); view.quat = new THREE.Quaternion();
  const clock = new FixedClock(player, view);
  const chase = (game.chase = new ChaseCamera(camera, terrain)), pov = (game.pov = new PointOfView(camera, chase, terrain)), views = (game.views = new Views(camera, world, data.trees));
  const audio = (game.audio = new GameAudio(load('mute') === '1')); hud.setMuted(audio.muted);
  const hero = (game.hero = new Hero(game, scene, world, fx, water));
  audio.setVolume(game.settings.get('volume') / 100); events.on('setting', (s) => { if (s.name === 'volume') audio.setVolume(s.value / 100); });

  // --- game state: loading → title → playing ⇄ paused / map / photo
  let together = null, frozen = false, spawn = null, sinceSpawn = 0, menuFrom = 'title', stoppedAt = 0, clockT = 0, rHeld = -1, timeDir = 0, timeWait = 0, wantHour = null, mapStale = 0, lost = false, edgeT = 0, photoFrom = 'title', wanted = null, pace = 1;
  Object.defineProperty(game, 'paused', { get: () => frozen || game.state !== 'playing', set: (v) => { frozen = !!v; } }); // scripts freeze the physics with game.paused = true
  const go = (state) => {
    const from = game.state; if (from === state || lost) return;
    if (from === 'photo') photo.leave();
    if (state === 'photo') { photoFrom = from === 'loading' ? 'title' : from; photo.enter(); }
    game.state = state; input.enabled = state === 'playing'; input.releaseAll(); if (input.enabled) menuFrom = 'playing';
    if (state !== 'playing') input.unlock();
    audio.setActive(state === 'playing'); resolution.hold(1.5); hud.setState(state);
    if (from === 'playing') { persist(); stoppedAt = performance.now(); together?.flush(); }
    if (state === 'title') views.enterTitle(view.pos, sky.sunDir);
  };
  game.play = () => {
    if (lost || game.state === 'playing') return;
    if (game.state === 'title' || game.state === 'photo' || menuFrom === 'title') views.startGlide(view.pos);
    go('playing'); if (!input.usingPad && !game.scripted) input.lock(); audio.start();
  };
  game.pause = () => { if (game.state === 'playing' || game.state === 'photo') go(menuFrom === 'title' ? 'title' : 'paused'); };
  game.openMap = () => { if (game.state === 'map') return; if (game.state !== 'photo') menuFrom = game.state; go('map'); };
  const closeMap = (toMenu) => { if (menuFrom === 'title' || menuFrom === 'paused') go(menuFrom); else if (toMenu) go('paused'); else game.play(); };
  game.closeMap = () => closeMap(false);
  game.toTitle = () => { menuFrom = 'title'; go('title'); };
  game.openPhoto = () => command('photo', true);
  game.toggleMute = () => { audio.setMuted(!audio.muted); save('mute', audio.muted ? '1' : '0'); hud.setMuted(audio.muted); hud.toast(audio.muted ? 'Sound off' : 'Sound on'); };

  // --- commands from keyboard and gamepad
  const command = (name, down) => {
    if (name === 'cancel') { player.charge = 0; rHeld = -1; timeDir = 0; return; }
    if (name === 'padLost') return game.pause();
    if (game.caves?.takes(name)) return; // underground, the valley's keys rest
    if (name === 'reset') { if (down && game.state === 'playing') { if (!hud.hud.ofRun.again()) rHeld = 0; } else if (!down && rHeld >= 0) { rHeld = -1; goBack(); } return; }
    if (name === 'timeFwd' || name === 'timeBack') { timeDir = down ? (name === 'timeFwd' ? 1 : -1) : 0; timeWait = 0; return; }
    if (name === 'viewFirst' || name === 'viewSecond') { if (game.state === 'playing' && !village.viewKey(name === 'viewFirst', down)) pov.key(name === 'viewFirst' ? 'first' : 'second', down); return; }
    if (!down || game.state === 'loading' || game.state === 'intro' || (game.state === 'photo' && photoScreen.takes(name))) return;
    if ((name === 'menuBack' || name === 'pause') && hud.back()) return; // the interface closed a screen of its own
    if (name === 'menuBack') { if (game.state === 'map') closeMap(true); else if (game.state === 'paused') game.play(); return; }
    if (name.startsWith('menu')) return hud.nav(name);
    const state = game.state;
    if (name === 'pause') { if (state === 'map') closeMap(true); else if ((state === 'paused' && performance.now() - stoppedAt > 300) || (input.usingPad && state === 'title')) game.play(); else game.pause(); }
    else if (name === 'map') { if (state === 'map') closeMap(false); else game.openMap(); }
    else if (name === 'photo') { if (state === 'photo') { if (photoFrom === 'playing') game.play(); else go(photoFrom); } else if (state !== 'map') { if (state === 'title') menuFrom = 'title'; go('photo'); } }
    else if (name === 'mute') game.toggleMute();
    else if (name === 'shop') game.toShop();
    else if (name === 'time') { const h = (wantHour ?? sky.hour) + 1.5; game.setHour(h > DUSK ? 6 : h); hud.toast(clockText(wantHour)); events.emit('setting', { name: 'hour', value: wantHour }); }
    else if (name === 'sportNext' || name === 'sportPrev') game.setSport(SPORTS[(SPORTS.indexOf(game.sport) + (name === 'sportNext' ? 1 : SPORTS.length - 1)) % SPORTS.length].id);
    else if (name.startsWith('sport')) { const s = SPORTS.find((q) => q.key === name.slice(5)); if (s) game.setSport(s.id); }
  };
  const input = (game.input = new Input(canvas, command));

  // --- settings, applied live
  game.setHour = (h) => { wantHour = number(h, 0, 24, sky.hour); }; // applied once per frame, because every change re-bakes the light
  const applyHour = (h) => { sky.setHour(h); post.setSky(sky); };
  game.setSnowLine = (m) => { terrain.snowLine = shared.uSnowLine.value = m; mapStale = 0.2; };
  const applySize = () => {
    const w = host.clientWidth, h = Math.max(1, host.clientHeight); renderer.setPixelRatio(resolution.ratio); renderer.setSize(w, h); post.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  game.setQuality = (name) => {
    if (!QUALITY[name]) return; game.qualityName = name; quality = QUALITY[name]; save('quality', name);
    for (const s of [sky, trees, post, transit, town, village, life, weather, together]) s.setQuality(quality);
    resolution.setLimits(quality.ratio, window.devicePixelRatio || 1); applySize();
  };

  // --- photo mode
  const photo = (game.photo = new PhotoMode(game, { renderer, camera, post, pov, character, view, applySize })), photoScreen = new Photo(hud, canvas);

  // --- moving the player around
  const blank = blankStep();
  const settle = () => { world.camYaw = player.yaw; game.sport.update(player, blank, 1e-4, world); clock.reset(); };
  const switchSport = (next) => {
    const changed = game.sport !== next; if (changed) game.sport?.leave?.(player, world, next.id); game.sport = next; player.sport = next.id; player.stun = 0; player.vis = { gear: null }; world.agl = world.glide = world.carve = 0;
    player.mode = 'ground'; next.enter(player, world); if (changed) { hud.setSport(next.id); events.emit('sport', { id: next.id }); }
  };
  game.setSport = (id) => { const next = sportById(id); if (game.sport !== next) { switchSport(next); settle(); } };
  /** Start somewhere: { x, z, yaw, sport, alt?, speed? }. Remembered, so holding R comes back to it exactly. */
  const place = (game.place = (s, keep) => {
    const head = Math.sin(s.yaw), ahead = Math.cos(s.yaw), v = s.speed || 0, air = s.alt != null;
    player.pos.set(s.x, 0, s.z); player.pos.y = air ? s.alt : groundAt(world, player.pos); player.onGround = !air; player.yaw = s.yaw; player.charge = 0;
    player.vel.set(head * v, air ? -v * 0.65 : 0, ahead * v);
    switchSport(sportById(s.sport)); if (air) player.flyTime = 2; // the suit is already inflated
    settle(); chase.snap(view); chase.pitch = 0.2; if (!keep) spawn = s; sinceSpawn = 0; events.emit('spawn', {});
  });
  game.travel = (id) => {
    const p = PLACES.find((q) => q.id === id) || PLACES[0];
    place({ x: p.edge ? cliffLip(p) : p.x, z: p.z, yaw: p.yaw, sport: p.sport, alt: p.alt, speed: p.speed ?? (p.alt ? 30 : 0) });
  };
  game.travelTo = (x, z, alt, yaw = player.yaw) => place({ x: clamp(x, 60, terrain.size - 60), z: clamp(z, 60, terrain.size - 60), yaw, sport: game.sport.id, alt });
  /** On foot, on the step of the ski shop in Mürren, turned so that the terrace of the bar is in the picture as well. */
  game.toShop = () => { const s = game.village.spots.find((q) => q.id === 'shop'), c = Math.cos(s.yaw), n = Math.sin(s.yaw); place({ x: s.x + (n + c) * 1.2, z: s.z + (c - n) * 1.2, yaw: s.yaw + Math.PI + 0.95, sport: 'walk' }); hud.atShop(); };
  /** Start at a spot given in full, as `place` takes it: beside another rider, say. Kept inside the map. */
  game.placeAt = (s) => place({ ...s, x: clamp(s.x, 60, terrain.size - 60), z: clamp(s.z, 60, terrain.size - 60), sport: sportById(s.sport).id });
  game.respawn = () => place(spawn);
  const goBack = () => {
    if (tour.back()) return;
    const ago = sinceSpawn > 0.6 && rewind(player, world, Math.min(3, sinceSpawn - 0.1)); // never further back than the start of this run
    if (!ago) return game.respawn();
    if (player.sport !== game.sport.id) { game.sport = sportById(player.sport); hud.setSport(player.sport); }
    sinceSpawn = Math.max(0.2, sinceSpawn - ago); pace = 0; clock.reset(); chase.snap(view);
  };
  const persist = () => {
    if (game.scripted || !game.sport || intro.own) return;
    const flying = !player.onGround && world.agl > 20 && ['wingsuit', 'superman', 'supersonic'].includes(game.sport.id);
    save('position', JSON.stringify({ x: +player.pos.x.toFixed(1), z: +player.pos.z.toFixed(1), yaw: +player.yaw.toFixed(3), sport: game.sport.id, alt: flying ? Math.round(player.pos.y) : undefined, speed: flying ? Math.round(Math.hypot(player.vel.x, player.vel.z)) : 0 }));
    save('hour', photo.hour.toFixed(2)); save('snow', tour.snow ?? terrain.snowLine);
  };

  // --- events → feedback. This bus is also the hook for achievements, scoring or networking later.
  const shake = (v) => { chase.shake = Math.max(chase.shake, v * game.settings.get('shake') / 100); };
  const snowHere = () => terrain.snowAt(player.pos.x, player.pos.z, player.pos.y);
  events.on('trick', (t) => {
    audio.chime();
  });
  events.on('crash', (c) => { hud.offerRewind(); shake(0.5); audio.crash(c.speed, snowHere()); });
  events.on('land', (l) => {
    if (l.chute) { audio.touchdown(); return; }
    if (l.impact > 2) { audio.land(l.impact, snowHere()); shake(Math.min(0.3, l.impact * 0.012)); }
  });
  events.on('bounce', (b) => audio.boing(b.power));
  events.on('chute', () => { hud.toast('Parachute open'); audio.canopy(); });
  events.on('exit', () => audio.exit());
  events.on('jump', () => audio.leap());
  events.on('near', (n) => audio.near(n.distance));
  events.on('boost', (b) => audio.boost(b.on));
  events.on('roll', (r) => audio.roll(r.side));
  events.on('buffet', (b) => shake(b.power));
  events.on('net', (n) => { shake(Math.min(1.1, 0.3 + n.power * 0.07)); audio.land(Math.min(10, 3 + n.power * 0.7), 1); });
  events.on('carve', (c) => audio.carve(c.quality));
  events.on('link', () => audio.chime(2));
  events.on('run', (r) => { if (r.what === 'finish') audio.bank(); });
  events.on('rewind', () => audio.rewind());
  events.on('want', (w) => { wanted = w.sport; }); // a sport asks for another: F in a long fall opens the wingsuit

  // --- the window around the game
  const offs = [], listen = (t, ev, fn) => { t.addEventListener(ev, fn); offs.push(() => t.removeEventListener(ev, fn)); };
  const music = (game.music = new Music(game)); offs.push(() => music.dispose()); events.on('music', (t) => hud.toast(`Music: ${t.title} · ${t.by}`, 4200)); // the piece is named as it begins, and as what it is: a bare title and a name among the plates of the game say nothing
  let resized = true, hadLock = false, rescue;
  listen(window, 'resize', () => { resized = true; });
  listen(document, 'pointerlockchange', () => { const has = document.pointerLockElement === canvas; if (hadLock && !has && game.state === 'playing') game.pause(); hadLock = has; });
  const leave = () => { input.releaseAll(); if (!game.scripted && game.state !== 'photo') game.pause(); };
  listen(window, 'blur', leave);
  listen(document, 'visibilitychange', () => { if (document.hidden) { leave(); persist(); } else resolution.hold(2); });
  listen(window, 'pagehide', persist);
  // a gamepad press cannot start sound in every browser, so any click or key tries again
  const wakeSound = () => { if (game.state === 'playing') audio.start(); }; listen(window, 'pointerdown', wakeSound); listen(window, 'keydown', wakeSound);
  listen(canvas, 'webglcontextlost', () => {
    if (game.state === 'playing' || game.state === 'photo') game.pause();
    lost = true; hud.ask('Reconnecting to the graphics card', 'The system took it away for a moment. Your place is kept.');
    rescue = setTimeout(() => hud.ask('The graphics card has not come back', 'Reload to carry on from where you were.', 'Reload').then(() => location.reload()), 6000);
  });
  listen(canvas, 'webglcontextrestored', () => {
    clearTimeout(rescue); lost = false;
    // three.js uploads meshes and textures again by itself; anything rendered on the GPU has to be made again
    post.setQuality(quality); sky.rebuildEnvironment(); post.setSky(sky); applySize(); events.emit('restored', {}); resolution.hold(3); hud.closeMessage();
  });

  const caves = (game.caves = new Caves(game, { renderer, scene, camera, post, resolution, applySize }));

  // --- physics
  const step = (inp, dt) => {
    player.vis.sole = undefined; player.vis.squash = 1; world.carve = 0; sinceSpawn += dt;
    town.step(player, dt);
    if (!transit.step(player, inp, dt) && !village.step(player, inp, dt)) { game.sport.update(player, inp, dt, world); afterStep(player, world, dt); }
    explore.step(player, dt, inp); tour.step(player, dt, inp); caves.step(player, inp);
    if (wanted) { const id = wanted; wanted = null; game.setSport(id); }
    if (keepInside(world, player) && edgeT <= 0) { edgeT = 4; hud.toast('Edge of the map'); }
  };
  const liveStep = (dt) => step(input.nextStep(), dt);

  // --- frame loop
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), riderEase = {}, noLook = { lookX: 0, lookY: 0, wheel: 0 }, hints = {};
  const adaptive = !game.scripted, stats = params.has('stats') ? new Stats(host, () => [['Resolution', `${canvas.width} × ${canvas.height}`], ['Of the display', `${Math.round(resolution.ratio / (window.devicePixelRatio || 1) * 100)}% each way (${resolution.ratio.toFixed(2)})`], ['Quality', game.qualityName], ['Last picture', `${drawn.calls} draws, ${(drawn.triangles / 1e6).toFixed(2)}M triangles`], ['Shaders', String(renderer.info.programs.length)]]) : null, drawn = { calls: 0, triangles: 0 };
  let raf = 0, last = performance.now(), frame = 0, time = 0, saveT = 10, rest = 0, warm = false;
  const drawRider = (dt, who = view, place = world) => stand(character, who, place, terrain, time, dt, pov.active === 'first', riderEase);
  const followCamera = (dt, look) => {
    const cam = game.sport.camera, v = player.vel, hs = Math.hypot(v.x, v.z), auto = cam.follow && hs > 4;
    for (const k in hints) hints[k] = undefined;
    Object.assign(hints, cam, world.riding?.camera);
    const way = Math.atan2(v.x, v.z), slides = game.sport.id === 'ski' || game.sport.id === 'board'; hints.autoYaw = auto ? way + (slides && player.onGround && !player.halt ? 0.8 * clamp(Math.atan2(Math.sin(player.yaw - way), Math.cos(player.yaw - way)), -0.2, 0.2) : 0) : null; /* on the snow it looks where the tips point: what shows when the key is let go is the turn as it stands */ hints.autoRate = cam.follow; hints.autoPitch = auto ? clamp(0.2 - v.y / Math.max(hs, 10) * 0.55, -0.1, 0.9) : null;
    pov.hint(hints, player); chase.update(dt, view, look, hints, world); hero.camera(dt, view); tour.camera(dt, view, camera); pov.update(dt, view, world); views.glide(dt, view.pos);
    village.seats.frame(dt, camera); // before the terrain chooses what to draw
  };
  // the film before the title: only on a fresh visit, with its own riders in `intro.place`
  const intro = (game.intro = new Intro(game, { camera, world, fx, particles, character, drawRider, canvas, done: () => { drawRider(0); game.toTitle(); } })); offs.push(() => intro.dispose());
  const film = !game.scripted && !params.has('spawn') && !params.has('photo') && game.settings.get('intro') !== false;
  const loop = () => {
    raf = requestAnimationFrame(loop); if (lost) return;
    const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(raw, 0.1), state = game.state; last = now; frame++;
    input.rolls = !player.onGround && !world.riding && (game.sport.id === 'superman' || game.sport.id === 'supersonic');
    const running = state === 'playing' && !frozen, still = state === 'paused' || state === 'map' || state === 'photo' || intro.held, worldDt = still ? 0 : dt;
    const look = input.frame(dt), ease = game.settings.get('lookSpeed') / 50; look.lookX *= ease; look.lookY *= game.settings.get('invertLook') ? -ease : ease;

    if (resized) { resized = false; const dpr = window.devicePixelRatio || 1; if (Math.min(quality.ratio.max, dpr) !== resolution.max) resolution.setLimits(quality.ratio, dpr); applySize(); }
    else if (running && adaptive && resolution.sample(raw)) applySize();
    if (caves.frame(dt, raw, look, running)) { if (stats) { drawn.calls = renderer.info.render.calls; drawn.triangles = renderer.info.render.triangles; if (running) stats.frame(raw * 1000, performance.now() - now); stats.show(now); } together.update(dt, time, running, true); return; } // a cave has the picture; riders in the same room still hear from this one
    if (running && !tour.on && game.settings.get('clock') && !together.on && (clockT -= dt) <= 0) { clockT = 5; game.setHour(tour.tick(sky.hour)); }
    if (timeDir && (timeWait -= dt) <= 0) { timeWait = 0.12; game.setHour(clamp((wantHour ?? sky.hour) + timeDir * 0.15, DAWN, DUSK)); hud.toast(clockText(wantHour)); events.emit('setting', { name: 'hour', value: wantHour }); }
    if (wantHour != null) { applyHour(wantHour); wantHour = null; }
    if (mapStale > 0 && (mapStale -= dt) <= 0) { hud.buildMapImage(data, terrain); }
    if (rHeld >= 0) { rHeld += dt; if (rHeld >= HOLD_TO_RESPAWN) { rHeld = -1; game.respawn(); } }
    hud.setHold(rHeld > 0.12 ? rHeld / HOLD_TO_RESPAWN : 0);

    time += worldDt; edgeT -= dt; world.camYaw = chase.yaw; world.camPitch = chase.pitch;
    if (running) {
      pace = Math.min(1, pace + dt / 1.8); clock.advance(dt * (0.12 + 0.88 * pace * pace), liveStep); // after a rewind time picks up slowly, so there is a moment to steer
      if ((saveT -= dt) < 0) { saveT = 10; persist(); }
    } else clock.reset();
    if (film && state === 'loading' && frame > 3) intro.prepare(); else if (intro.on) intro.advance(dt);
    const who = intro.on ? intro.actor.view : view, place = intro.on ? intro.place : world; // may have ended just now
    drawRider(still ? 0 : dt, who, place);
    if (intro.on) intro.shoot(); else if (state === 'playing') followCamera(dt, running ? look : noLook); else if (state === 'title') { shared.uRush.value.z = 0; views.title(dt); } else if (state === 'photo') { photoScreen.update(dt); photo.update(dt, look); }

    shared.uTime.value = time; camera.updateMatrixWorld(); together.update(dt, time, running, !intro.on && state !== 'loading' && state !== 'title');
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    terrain.update(camera); trees.update(camera.position, frustum, who.pos, dt); lifts.update(time); transit.update(worldDt, time, view, camera); town.update(time, sky.hour, camera); village.update(worldDt, time, view, camera); life.update(worldDt, time, who, camera); weather.update(worldDt, time, view, camera);
    particles.update(worldDt, sky); fx.update(worldDt, who, place, sky, camera); hero.update(worldDt, who); sky.update(worldDt, who.pos, time, world.collision);
    if (intro.on && intro.loud) audio.update(dt, who, place, sky, camera, water.falls);
    if (running) { explore.update(dt, view, camera); tour.update(dt, player); audio.update(dt, player, world, sky, camera, water.falls); hud.update(dt); minimap.update(dt); }
    if (frame % 6 === 0) game.nearest = nearestPlace(player.pos.x, player.pos.z);
    // behind a menu nothing moves, and nobody is watching a window that is not in front: draw less and let the machine cool
    const lazy = !game.scripted ? (state === 'paused' && hud.sub !== 'shop' ? 0.066 : state !== 'playing' && state !== 'loading' && state !== 'intro' && !document.hasFocus() ? 0.12 : 0) : 0;
    if (!hud.covers && (state === 'photo' ? photo.draws(frame) : rest + raw >= lazy - 0.004)) { renderer.info.reset(); post.render(Math.min(rest + raw, 0.1)); rest = 0; } else rest += raw;
    if (state === 'photo') photo.shoot(photoScreen.print);

    if (stats) { drawn.calls = renderer.info.render.calls; drawn.triangles = renderer.info.render.triangles; if (running) stats.frame(raw * 1000, performance.now() - now); stats.show(now); }
    if (state === 'loading' && frame < (game.scripted ? 2 : SETTLE)) progress.step(0.04 / SETTLE, 'light');
    else if (state === 'loading' && (!film || intro.ready)) { progress.finish(); hud.reveal(film); if (film) { go('intro'); intro.start(); } else if (game.scripted) go('playing'); else if (params.has('photo')) { menuFrom = 'title'; go('photo'); } else go('title'); }
    if (frame === 30) window.__ready = true; if (frame > 120 && !warm && !intro.on) { warm = true; photo.warm(); }
  };

  // --- first scene
  applyHour(number(params.get('t') ?? load('hour'), DAWN, DUSK, PLACES[0].hour));
  const saved = !params.has('spawn') && !game.scripted && loadPosition(terrain.size, SPORTS.map((s) => s.id));
  if (saved) { place(saved); hud.setContinue(nearestPlace(saved.x, saved.z)?.name || `${Math.round(player.pos.y).toLocaleString('en-GB')} m up`, true); } else game.travel(params.get('spawn'));
  if (!game.scripted) tour.prepare();
  if (SPORTS.some((s) => s.id === params.get('sport'))) game.setSport(params.get('sport'));
  views.enterTitle(view.pos, sky.sunDir); views.title(0); await built(0.02, 'Letting the light in', 'light');

  together = game.together = new Together(game, { scene, character, terrain, camera, canvas, params, dawn: DAWN, dusk: DUSK }); // after the first scene: a room is told the hour it is here

  /** Step the physics without rendering, for scripted play-tests. `held` is a set of controls, plus camYaw and camPitch. */
  game.sim = (seconds, held = {}, press = [], release = []) => {
    const inp = Object.assign(blankStep(), held), n = Math.max(1, Math.round(seconds / STEP)); if (held.boost) inp.boostAmount = held.boostAmount ?? 1; if (held.brake) inp.brakeAmount = held.brakeAmount ?? 1;
    press.forEach((a) => inp.pressed.add(a)); release.forEach((a) => inp.released.add(a));
    for (let i = 0; i < n; i++) { world.camYaw = held.camYaw ?? chase.yaw; world.camPitch = held.camPitch ?? 0; step(inp, STEP); inp.pressed.clear(); inp.released.clear(); }
    clock.reset(); chase.snap(view);
    return { sport: game.sport.id, x: +player.pos.x.toFixed(0), y: +player.pos.y.toFixed(0), z: +player.pos.z.toFixed(0), kmh: +(player.vel.length() * 3.6).toFixed(0), vy: +player.vel.y.toFixed(1), ground: player.onGround, mode: player.mode, agl: +(player.pos.y - terrain.height(player.pos.x, player.pos.z)).toFixed(1), stun: +player.stun.toFixed(1) };
  };

  /** Build every shader behind the loading screen, so none is built mid-run: one object of each material, hidden or out of view included, is compiled and then drawn once with its shadow. */
  let gone = false;
  const warmUp = async () => {
    const seen = new Set(), was = [], first = [];
    scene.updateMatrixWorld(); scene.traverse((o) => {
      was.push([o, o.visible, o.frustumCulled]); if (!o.material || o.isScene) { o.visible = true; return; }
      const key = `${[].concat(o.material).map((m) => m.uuid)} ${o.isInstancedMesh ? !!o.instanceColor : ''} ${o.isSkinnedMesh} ${o.castShadow} ${o.receiveShadow}`;
      o.visible = !seen.has(key) || o.children.length > 0; o.frustumCulled = false; if (!seen.has(key) && !o.children.length) first.push(o); seen.add(key);
    });
    await whenBuilt(renderer, [...early, buildShaders(renderer, scene, camera, post.composer.inputBuffer), post.compile()], (share) => progress.step(share * 0.1, 'light', 'Letting the light in')); if (gone) return;
    // a few of them at a time, because the page stands still while a card draws something for the first time
    const each = Math.ceil(first.length / BATCHES); for (const o of first) o.visible = false;
    for (let i = 0; i < BATCHES; i++) {
      progress.step(0.06 / BATCHES, 'light', 'Drawing the first picture'); await new Promise((r) => setTimeout(r, 20)); if (gone) return;
      const some = first.slice(i * each, (i + 1) * each); for (const o of some) o.visible = true; renderer.info.reset(); post.render(0); for (const o of some) o.visible = false;
    }
    for (const [o, visible, culled] of was) { o.visible = visible; o.frustumCulled = culled; }
    last = performance.now(); window.__game = game; loop();
  };
  warmUp().catch((err) => { console.error(err); hud.ask('The valley could not be built', `The graphics card or browser reported a problem: ${err.message}`, 'Reload').then(() => location.reload()); });

  return {
    dispose() {
      gone = true; cancelAnimationFrame(raf); clearTimeout(rescue); offs.forEach((f) => f()); input.dispose(); audio.dispose(); hud.dispose(); together.dispose(); stats?.dispose(); fx.dispose(); hero.dispose(); renderer.dispose(); canvas.remove(); delete window.__game;
    },
  };
}
