// Oberland: boot, game states, the main loop and the glue between systems.
import * as THREE from 'three';
import { loadWorldData } from './data.js';
import { Terrain } from './terrain.js';
import { SkySystem } from './sky.js';
import { Post } from './post.js';
import { shared, makeNoiseTexture } from './lighting.js';
import { Trees } from './trees.js';
import { Buildings } from './buildings.js';
import { Lifts } from './lifts.js';
import { Water } from './water.js';
import { loadCharacter } from './character.js';
import { Input, blankStep } from './input.js';
import { FixedClock, STEP } from './clock.js';
import { AdaptiveResolution } from './resolution.js';
import { load, save, number, choice, loadPosition, clock as clockText } from './settings.js';
import { ChaseCamera } from './camera.js';
import { PointOfView } from './pov.js';
import { Views } from './views.js';
import { Particles } from './particles.js';
import { GameAudio } from './audio.js';
import { Ui } from './ui/index.js';
import { SPORTS, sportById, initWorld, afterStep, rewind } from './sports/index.js';
import { Fx } from './fx.js';
import { groundAt, keepInside } from './sports/common.js';
import { PLACES, nearestPlace } from './places.js';
import { Explore } from './explore.js';
import { Transit } from './transit.js';
import { groundworks } from './transit/track.js';
import { Village } from './village.js';
import { Life, loadLife } from './life.js';
import { Weather } from './weather.js';
import { Intro } from './intro.js';

// `ratio` is in canvas pixels per CSS pixel. A MacBook's own panel is 2, so medium starts at about 40% of its pixels.
const QUALITY = {
  low: { ratio: { min: 0.6, start: 0.8, max: 1 }, shadow: 1024, shadowExtent: 60, treeFar: 1500, treeHi: 150, ao: null, smaa: false },
  medium: { ratio: { min: 0.8, start: 1.25, max: 1.5 }, shadow: 2048, shadowExtent: 90, treeFar: 2600, treeHi: 260, ao: null, smaa: true },
  high: { ratio: { min: 1.1, start: 1.75, max: 2 }, shadow: 4096, shadowExtent: 120, treeFar: 3800, treeHi: 380, ao: 'Medium', smaa: true },
};
const DAWN = 5, DUSK = 22, HOLD_TO_RESPAWN = 0.6;
const clamp = THREE.MathUtils.clamp;

class Emitter {
  constructor() { this.h = {}; }
  on(type, fn) { (this.h[type] ||= []).push(fn); return () => { this.h[type] = this.h[type].filter((f) => f !== fn); }; }
  emit(type, detail) { for (const fn of this.h[type] || []) fn(detail); for (const fn of this.h['*'] || []) fn({ type, ...detail }); }
}

function hasWebGL2() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}
const nextTask = () => new Promise((r) => setTimeout(r, 30));

export async function start(host) {
  const params = new URLSearchParams(location.search);
  const game = { events: new Emitter(), state: 'loading', scripted: params.has('auto'), qualityName: choice(params.get('q'), Object.keys(QUALITY), choice(load('quality'), Object.keys(QUALITY), 'medium')) };
  const hud = (game.hud = new Ui(host, game));
  if (!hasWebGL2()) {
    await hud.ask('This browser cannot draw the valley', 'Oberland needs WebGL 2. Turn on graphics acceleration in the browser settings (in Chrome: Settings, System), or try another browser.', 'Try again');
    location.reload(); return { dispose() { hud.dispose(); } };
  }
  let data, character;
  while (!data || !character) {
    try { [data, character] = await Promise.all([data || loadWorldData((f) => hud.setProgress(f * 0.92)), character || loadCharacter(), loadLife()]); }
    catch (err) { console.error(err); await hud.ask('The valley did not finish loading', 'Check your connection. Whatever has already arrived is kept.', 'Try again'); }
  }
  hud.setProgress(0.95, 'Building the terrain'); await nextTask();
  try { return run(host, params, game, data, character); }
  catch (err) {
    console.error(err); await hud.ask('The valley could not be built', `The graphics card or browser reported a problem: ${err.message}`, 'Reload');
    location.reload(); return { dispose() { hud.dispose(); } };
  }
}

function run(host, params, game, data, character) {
  const { hud, events } = game;
  let quality = QUALITY[game.qualityName];
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const resolution = new AdaptiveResolution(quality.ratio, window.devicePixelRatio || 1);
  renderer.setPixelRatio(resolution.ratio); renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const canvas = renderer.domElement; host.prepend(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, host.clientWidth / Math.max(1, host.clientHeight), 0.4, 70000);
  shared.uNoise.value = makeNoiseTexture();

  groundworks(data); // stations and railways stand on levelled ground
  const terrain = (game.terrain = new Terrain(data, renderer)); scene.add(terrain.group);
  terrain.snowLine = shared.uSnowLine.value = number(params.get('snow') ?? load('snow'), 700, 2600, terrain.snowLine);
  const trees = new Trees(data, terrain, quality); scene.add(trees.group);
  const buildings = new Buildings(data, terrain); scene.add(buildings.group);
  const lifts = new Lifts(data, terrain); scene.add(lifts.group);
  const water = (game.water = new Water(data, terrain)); scene.add(water.group);
  const cliffLip = (p) => { // walk east to the lip of the big wall
    let x = p.x;
    for (let i = 0; i < 300; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 40, p.z) > 55) break;
    for (let i = 0; i < 60; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 6, p.z) > 11) break;
    return x - 1.5;
  };
  // keep every arrival spot, and the camera behind it, out of the trees; before the collision grids are built from the same records
  trees.clearFor(water, lifts, PLACES.filter((p) => !p.alt).flatMap((p) => { const x = p.edge ? cliffLip(p) : p.x; return [{ x, z: p.z }, { x: x - Math.sin(p.yaw) * 6, z: p.z - Math.cos(p.yaw) * 6 }]; }));
  const particles = new Particles(); scene.add(particles.points);
  const sky = (game.sky = new SkySystem(scene, renderer, terrain)); sky.setQuality(quality);
  const post = new Post(renderer, scene, camera, quality);
  scene.add(character.root);
  hud.buildMapImage(data, terrain);

  const world = (game.world = { terrain, buildings, lifts, particles, events, groundNormal: new THREE.Vector3(0, 1, 0), camYaw: 0, camPitch: 0, agl: 0, glide: 0, carve: 0 });
  initWorld(world, data);
  const fx = new Fx(scene, world, data);
  const player = (game.player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, stun: 0, vis: {} });
  world.crowd = []; // places for people, filled by the village and the stations before life is made: { x, y, z, yaw, pose, prop }
  const transit = (game.transit = new Transit(scene, world, data, game)), village = (game.village = new Village(scene, world, data, game)), life = (game.life = new Life(scene, world, data, game)), weather = (game.weather = new Weather(scene, world, sky, game));
  const explore = (game.explore = new Explore(game, data, scene)); game.lines = explore.lines; game.startLine = (id) => explore.start(id);
  // what is drawn: the player, with position and orientation interpolated between the last two physics steps
  const view = (game.view = Object.create(player)); view.pos = new THREE.Vector3(); view.quat = new THREE.Quaternion();
  const clock = new FixedClock(player, view);
  const chase = (game.chase = new ChaseCamera(camera, terrain)), pov = (game.pov = new PointOfView(camera, chase, terrain)), views = (game.views = new Views(camera, world, data.trees));
  const audio = (game.audio = new GameAudio(load('mute') === '1')); hud.setMuted(audio.muted);
  audio.setVolume(game.settings.get('volume') / 100); events.on('setting', (s) => { if (s.name === 'volume') audio.setVolume(s.value / 100); });

  // --- game state: loading → title → playing ⇄ paused / map / photo
  let frozen = false, spawn = null, sinceSpawn = 0, menuFrom = 'title', stoppedAt = 0, clockT = 0, rHeld = -1, timeDir = 0, timeWait = 0, wantHour = null, mapStale = 0, lost = false, edgeT = 0, snapPicture = false, wanted = null, pace = 1;
  Object.defineProperty(game, 'paused', { get: () => frozen || game.state !== 'playing', set: (v) => { frozen = !!v; } }); // scripts freeze the physics with game.paused = true
  const go = (state) => {
    const from = game.state; if (from === state || lost) return;
    game.state = state; input.enabled = state === 'playing'; input.releaseAll(); if (input.enabled) menuFrom = 'playing';
    if (state !== 'playing' && state !== 'photo') input.unlock();
    audio.setActive(state === 'playing'); resolution.hold(1.5); hud.setState(state);
    if (from === 'playing') { persist(); stoppedAt = performance.now(); }
    if (state === 'photo') views.enterPhoto(view.pos);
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
    if (name === 'reset') { if (down && game.state === 'playing') rHeld = 0; else if (!down && rHeld >= 0) { rHeld = -1; goBack(); } return; }
    if (name === 'timeFwd' || name === 'timeBack') { timeDir = down ? (name === 'timeFwd' ? 1 : -1) : 0; timeWait = 0; return; }
    if (name === 'viewFirst' || name === 'viewSecond') { if (game.state === 'playing') pov.key(name === 'viewFirst' ? 'first' : 'second', down); return; }
    if (!down || game.state === 'loading' || game.state === 'intro') return;
    if ((name === 'menuBack' || name === 'pause') && hud.back()) return; // the interface closed a screen of its own
    if (name === 'menuBack') { if (game.state === 'map') closeMap(true); else if (game.state === 'paused') game.play(); return; }
    if (name.startsWith('menu')) return hud.nav(name);
    const state = game.state;
    if (name === 'pause') { if (state === 'map') closeMap(true); else if ((state === 'paused' && performance.now() - stoppedAt > 300) || (input.usingPad && state === 'title')) game.play(); else game.pause(); }
    else if (name === 'map') { if (state === 'map') closeMap(false); else game.openMap(); }
    else if (name === 'photo') { if (state === 'photo') { if (menuFrom === 'title') go('title'); else game.play(); } else if (state !== 'map') { if (state === 'title') menuFrom = 'title'; go('photo'); } }
    else if (name === 'mute') game.toggleMute();
    else if (name === 'shop') game.toShop();
    else if (name === 'time') { const h = (wantHour ?? sky.hour) + 1.5; game.setHour(h > DUSK ? 6 : h); hud.toast(clockText(wantHour)); }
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
    for (const s of [sky, trees, post, transit, village, life, weather]) s.setQuality(quality);
    resolution.setLimits(quality.ratio, window.devicePixelRatio || 1); applySize();
  };

  // --- moving the player around
  const blank = blankStep();
  const settle = () => { world.camYaw = player.yaw; game.sport.update(player, blank, 1e-4, world); clock.reset(); };
  const switchSport = (next) => {
    const changed = game.sport !== next; game.sport = next; player.sport = next.id; player.stun = 0; player.vis = { gear: null }; world.agl = world.glide = world.carve = 0;
    player.mode = 'ground'; next.enter(player, world); if (changed) { hud.setSport(next.id); events.emit('sport', { id: next.id }); }
  };
  game.setSport = (id) => { const next = sportById(id); if (game.sport !== next) { switchSport(next); settle(); } };
  /** Start somewhere: { x, z, yaw, sport, alt?, speed? }. Remembered, so holding R comes back to it exactly. */
  const place = (s) => {
    const head = Math.sin(s.yaw), ahead = Math.cos(s.yaw), v = s.speed || 0, air = s.alt != null;
    player.pos.set(s.x, 0, s.z); player.pos.y = air ? s.alt : groundAt(world, player.pos); player.onGround = !air; player.yaw = s.yaw; player.charge = 0;
    player.vel.set(head * v, air ? -v * 0.65 : 0, ahead * v);
    switchSport(sportById(s.sport)); if (air) player.flyTime = 2; // the suit is already inflated
    settle(); chase.snap(view); chase.pitch = 0.2; spawn = s; sinceSpawn = 0; events.emit('spawn', {});
  };
  game.travel = (id) => {
    const p = PLACES.find((q) => q.id === id) || PLACES[0];
    place({ x: p.edge ? cliffLip(p) : p.x, z: p.z, yaw: p.yaw, sport: p.sport, alt: p.alt, speed: p.speed ?? (p.alt ? 30 : 0) });
  };
  game.travelTo = (x, z, alt, yaw = player.yaw) => place({ x: clamp(x, 60, terrain.size - 60), z: clamp(z, 60, terrain.size - 60), yaw, sport: game.sport.id, alt });
  /** On foot, on the step of the ski shop in Mürren, turned so that the terrace of the bar is in the picture as well. */
  game.toShop = () => { const s = game.village.spots.find((q) => q.id === 'shop'), c = Math.cos(s.yaw), n = Math.sin(s.yaw); place({ x: s.x + (n + c) * 1.2, z: s.z + (c - n) * 1.2, yaw: s.yaw + Math.PI + 0.95, sport: 'walk' }); hud.atShop(); };
  game.respawn = () => place(spawn);
  const goBack = () => {
    const ago = sinceSpawn > 0.6 && rewind(player, world, Math.min(3, sinceSpawn - 0.1)); // never further back than the start of this run
    if (!ago) return game.respawn();
    if (player.sport !== game.sport.id) { game.sport = sportById(player.sport); hud.setSport(player.sport); }
    sinceSpawn = Math.max(0.2, sinceSpawn - ago); pace = 0; clock.reset(); chase.snap(view);
  };
  const persist = () => {
    if (game.scripted || !game.sport || intro.own) return;
    const flying = !player.onGround && world.agl > 20 && (game.sport.id === 'wingsuit' || game.sport.id === 'superman');
    save('position', JSON.stringify({ x: +player.pos.x.toFixed(1), z: +player.pos.z.toFixed(1), yaw: +player.yaw.toFixed(3), sport: game.sport.id, alt: flying ? Math.round(player.pos.y) : undefined, speed: flying ? Math.round(Math.hypot(player.vel.x, player.vel.z)) : 0 }));
    save('hour', sky.hour.toFixed(2)); save('snow', terrain.snowLine);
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
  events.on('carve', (c) => audio.carve(c.quality));
  events.on('link', () => audio.chime(2));
  events.on('bank', (b) => { if (b.points > 0) audio.bank(); });
  events.on('rewind', () => audio.rewind());
  events.on('want', (w) => { wanted = w.sport; }); // a sport asks for another: F in a long fall opens the wingsuit

  // --- the window around the game
  const offs = [], listen = (t, ev, fn) => { t.addEventListener(ev, fn); offs.push(() => t.removeEventListener(ev, fn)); };
  let resized = false, hadLock = false, rescue;
  listen(window, 'resize', () => { resized = true; });
  listen(document, 'pointerlockchange', () => { const has = document.pointerLockElement === canvas; if (hadLock && !has) game.pause(); hadLock = has; });
  const leave = () => { input.releaseAll(); if (!game.scripted) game.pause(); };
  listen(window, 'blur', leave);
  listen(document, 'visibilitychange', () => { if (document.hidden) { leave(); persist(); } else resolution.hold(2); });
  listen(window, 'pagehide', persist);
  // a gamepad press cannot start sound in every browser, so any click or key tries again
  const wakeSound = () => { if (game.state === 'playing') audio.start(); }; listen(window, 'pointerdown', wakeSound); listen(window, 'keydown', wakeSound);
  listen(window, 'keydown', (e) => { if (game.state === 'photo' && e.key === 'Enter' && !e.repeat) snapPicture = true; });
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

  // --- physics
  const step = (inp, dt) => {
    player.vis.sole = undefined; player.vis.squash = 1; world.carve = 0; sinceSpawn += dt;
    if (!transit.step(player, inp, dt) && !village.step(player, inp, dt)) { game.sport.update(player, inp, dt, world); afterStep(player, world, dt); }
    explore.step(player, dt, inp);
    if (wanted) { const id = wanted; wanted = null; game.setSport(id); }
    if (keepInside(world, player) && edgeT <= 0) { edgeT = 4; hud.toast('Edge of the map'); }
  };
  const liveStep = (dt) => step(input.nextStep(), dt);

  // --- frame loop
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), pivot = new THREE.Vector3(), snow = new THREE.Vector3(), noLook = { lookX: 0, lookY: 0, wheel: 0 }, hints = {};
  const adaptive = !game.scripted, stats = params.has('stats') ? { times: [], cpu: 0, next: 0 } : null;
  let raf = 0, last = performance.now(), frame = 0, time = 0, pivotY = 0, saveT = 10;
  const drawRider = (dt, who = view, place = world) => {
    const v = who.vis, r = character.root; v.time = time; v.speed = who.vel.length(); v.eyes = pov.active === 'first';
    r.position.copy(who.pos); r.quaternion.copy(who.quat); v.snow = null;
    if (who.onGround && !place.onRoof && (v.pose === 'ski' || v.pose === 'board')) { // lay the skis along the drawn snow, bridging a dip as long as they are
      const { x, z } = who.pos, s = Math.sin(who.yaw), c = Math.cos(who.yaw), a = terrain.height(x + s * 0.8, z + c * 0.8), b = terrain.height(x - s * 0.8, z - c * 0.8), along = (a - b) / 1.6, across = (terrain.height(x + c * 0.4, z - s * 0.4) - terrain.height(x - c * 0.4, z + s * 0.4)) / 0.8;
      v.snow = snow.set(-along * s - across * c, 1, -along * c + across * s).normalize(); r.position.y += clamp((a + b) / 2 - terrain.height(x, z), 0, 0.2) * 0.8;
    }
    if (v.pose === 'board' && who.onGround) r.position.y += Math.abs(Math.sin(v.edge || 0)) * 0.13; // a tilted board stands on its edge, not on its middle
    // these poses hang from the hips: near the ground, lift them by whatever the body needs under it
    if (v.anchor === 'hips' && v.pose) r.position.y += v.pose === 'tumble' ? 0.9 : Math.max(0, (v.pose === 'hover' ? 0.9 : 0.35) - Math.max(0, place.agl));
    // flips and spins turn around the body, not the feet; eased, so taking off or landing on a slope never jolts it sideways
    pivotY += ((v.pivot || 0) - pivotY) * (1 - Math.exp(-14 * dt));
    if (pivotY > 0.005) { r.position.y += pivotY; r.position.sub(pivot.set(0, pivotY, 0).applyQuaternion(who.quat)); }
    character.update(dt, v);
  };
  const followCamera = (dt, look) => {
    const cam = game.sport.camera, v = player.vel, hs = Math.hypot(v.x, v.z), auto = cam.follow && hs > 4;
    for (const k in hints) hints[k] = undefined;
    Object.assign(hints, cam, world.riding?.camera);
    hints.autoYaw = auto ? Math.atan2(v.x, v.z) : null; hints.autoRate = cam.follow; hints.autoPitch = auto ? clamp(0.2 - v.y / Math.max(hs, 10) * 0.55, -0.1, 0.9) : null;
    pov.hint(hints, player); chase.update(dt, view, look, hints, world); pov.update(dt, view, world); views.glide(dt, view.pos);
  };
  // the film before the title: only on a fresh visit, with its own riders in `intro.place`
  const intro = (game.intro = new Intro(game, { camera, world, fx, particles, character, drawRider, canvas, done: () => { drawRider(0); game.toTitle(); } })); offs.push(() => intro.dispose());
  const film = !game.scripted && !params.has('spawn') && !params.has('photo') && game.settings.get('intro') !== false;
  const loop = () => {
    raf = requestAnimationFrame(loop); if (lost) return;
    const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(raw, 0.1), state = game.state; last = now; frame++;
    const running = state === 'playing' && !frozen, still = state === 'paused' || state === 'map' || state === 'photo' || intro.held, worldDt = still ? 0 : dt;
    const look = input.frame(dt), ease = game.settings.get('lookSpeed') / 50; look.lookX *= ease; look.lookY *= game.settings.get('invertLook') ? -ease : ease;

    if (resized) { resized = false; const dpr = window.devicePixelRatio || 1; if (Math.min(quality.ratio.max, dpr) !== resolution.max) resolution.setLimits(quality.ratio, dpr); applySize(); }
    else if (running && adaptive && resolution.sample(raw)) applySize();
    if (running && game.settings.get('clock') && (clockT -= dt) <= 0) { clockT = 5; const h = sky.hour + 1 / 60; game.setHour(h > DUSK ? DAWN : h); }
    if (timeDir && (timeWait -= dt) <= 0) { timeWait = 0.12; game.setHour(clamp((wantHour ?? sky.hour) + timeDir * 0.15, DAWN, DUSK)); hud.toast(clockText(wantHour)); }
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
    if (intro.on) intro.shoot(); else if (state === 'playing') followCamera(dt, running ? look : noLook); else if (state === 'title') views.title(dt); else if (state === 'photo') views.photo(dt, look);

    shared.uTime.value = time; camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    terrain.update(camera); trees.update(camera.position, frustum, who.pos, dt); lifts.update(time); transit.update(worldDt, time, view, camera); village.update(worldDt, time, view, camera); life.update(worldDt, time, who, camera); weather.update(worldDt, time, view, camera);
    particles.update(worldDt, sky); fx.update(worldDt, who, place, sky, camera); sky.update(worldDt, who.pos, time, world.collision);
    if (intro.on && intro.loud) audio.update(dt, who, place, sky, camera, water.falls);
    if (running) { explore.update(dt, view, camera); audio.update(dt, player, world, sky, camera, water.falls); hud.update(dt); }
    if (frame % 6 === 0) game.nearest = nearestPlace(player.pos.x, player.pos.z);
    // behind a menu nothing moves, so draw it at a quarter of the rate and let the machine cool
    if (!hud.covers && (state !== 'paused' || hud.sub === 'shop' || frame % 4 === 0)) { renderer.info.reset(); post.render(dt); }
    if (snapPicture) { snapPicture = false; canvas.toBlob(savePicture, 'image/png'); }

    if (stats) showStats(now, raw);
    if (state === 'loading' && frame >= (game.scripted ? 2 : 24) && (!film || intro.ready)) { hud.reveal(); if (film) { go('intro'); intro.start(); } else if (game.scripted) go('playing'); else if (params.has('photo')) { menuFrom = 'title'; go('photo'); } else go('title'); }
    if (frame === 30) window.__ready = true;
  };
  const savePicture = (blob) => {
    if (!blob) return; const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = `oberland-${clockText(sky.hour).replace(':', '')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const showStats = (now, raw) => {
    const s = stats, i = renderer.info; s.times.push(raw * 1000); s.cpu += (performance.now() - now - s.cpu) * 0.1; if (now < s.next) return;
    s.next = now + 500; const t = s.times.sort((a, b) => a - b), mean = t.reduce((a, b) => a + b, 0) / t.length;
    hud.showStats(`${(1000 / mean).toFixed(0)} fps   ${mean.toFixed(1)} ms   worst ${t[t.length - 1].toFixed(0)} ms\nscript ${s.cpu.toFixed(1)} ms\n${i.render.calls} draws   ${(i.render.triangles / 1e6).toFixed(2)}M triangles\n${game.qualityName}   ${canvas.width}×${canvas.height}   ratio ${resolution.ratio.toFixed(2)}\n${i.memory.textures} textures   ${i.memory.geometries} meshes   ${i.programs.length} shaders`); s.times.length = 0;
  };

  // --- first scene
  applyHour(number(params.get('t') ?? load('hour'), DAWN, DUSK, PLACES[0].hour));
  const saved = !params.has('spawn') && !game.scripted && loadPosition(terrain.size, SPORTS.map((s) => s.id));
  if (saved) { place(saved); hud.setContinue(nearestPlace(saved.x, saved.z)?.name || `${Math.round(player.pos.y).toLocaleString('en-GB')} m up`); } else game.travel(params.get('spawn'));
  if (SPORTS.some((s) => s.id === params.get('sport'))) game.setSport(params.get('sport'));
  views.enterTitle(view.pos, sky.sunDir); views.title(0); hud.setProgress(0.97, 'Preparing the light');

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
    const seen = new Set(), was = [];
    scene.updateMatrixWorld(); scene.traverse((o) => {
      was.push([o, o.visible, o.frustumCulled]); if (!o.material || o.isScene) { o.visible = true; return; }
      const key = `${[].concat(o.material).map((m) => m.uuid)} ${o.isInstancedMesh ? !!o.instanceColor : ''} ${o.isSkinnedMesh} ${o.castShadow} ${o.receiveShadow}`;
      o.visible = !seen.has(key) || o.children.length > 0; o.frustumCulled = false; seen.add(key);
    });
    renderer.setRenderTarget(post.composer.inputBuffer); // shaders for a buffer differ from those for the screen
    const built = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); await built; if (gone) return;
    renderer.info.reset(); post.render(0); for (const [o, visible, culled] of was) { o.visible = visible; o.frustumCulled = culled; }
    hud.setProgress(1); last = performance.now(); window.__game = game; loop();
  };
  warmUp().catch((err) => { console.error(err); hud.ask('The valley could not be built', `The graphics card or browser reported a problem: ${err.message}`, 'Reload').then(() => location.reload()); });

  return {
    dispose() {
      gone = true; cancelAnimationFrame(raf); clearTimeout(rescue); offs.forEach((f) => f()); input.dispose(); audio.dispose(); hud.dispose(); fx.dispose(); renderer.dispose(); canvas.remove(); delete window.__game;
    },
  };
}
