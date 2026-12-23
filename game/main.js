// Oberland — boot, main loop and the glue between systems.
import * as THREE from 'three';
import { loadWorldData } from './data.js';
import { Terrain } from './terrain.js';
import { SkySystem } from './sky.js';
import { Post } from './post.js';
import { shared, makeNoiseTexture } from './lighting.js';
import { Trees } from './trees.js';
import { Buildings, Lifts } from './buildings.js';
import { Water } from './water.js';
import { loadCharacter } from './character.js';
import { Input } from './input.js';
import { ChaseCamera } from './camera.js';
import { Particles } from './particles.js';
import { GameAudio } from './audio.js';
import { Hud } from './hud.js';
import { SPORTS, sportById, initWorld, afterStep } from './sports/index.js';
import { Fx } from './fx.js';
import { groundAt, keepInside } from './sports/common.js';
import { PLACES, nearestPlace } from './places.js';

const QUALITY = {
  low: { pixelRatio: 0.8, shadow: 1024, shadowExtent: 60, treeFar: 1500, treeHi: 150, ao: null, smaa: false },
  medium: { pixelRatio: 1.25, shadow: 2048, shadowExtent: 90, treeFar: 2600, treeHi: 260, ao: null, smaa: true },
  high: { pixelRatio: 2, shadow: 4096, shadowExtent: 120, treeFar: 3800, treeHi: 380, ao: 'Medium', smaa: true },
};

class Emitter {
  constructor() { this.h = {}; }
  on(type, fn) { (this.h[type] ||= []).push(fn); return () => { this.h[type] = this.h[type].filter((f) => f !== fn); }; }
  emit(type, detail) { for (const fn of this.h[type] || []) fn(detail); for (const fn of this.h['*'] || []) fn({ type, ...detail }); }
}

export async function start(host) {
  const params = new URLSearchParams(location.search);
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem('oberland.' + k); localStorage.setItem('oberland.' + k, v); } catch { return null; } };
  const game = { events: new Emitter(), paused: true };
  game.qualityName = params.get('q') || store('quality') || 'medium'; if (!QUALITY[game.qualityName]) game.qualityName = 'medium';
  const quality = QUALITY[game.qualityName];

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, host.clientWidth / host.clientHeight, 0.4, 70000);
  shared.uNoise.value = makeNoiseTexture();

  const input = (game.input = new Input(renderer.domElement));
  const hud = (game.hud = new Hud(host, game));
  const audio = new GameAudio();

  let data, character;
  try {
    [data, character] = await Promise.all([loadWorldData((f) => hud.setProgress(f * 0.9)), loadCharacter()]);
  } catch (err) {
    hud.setProgress(0, 'The valley data could not be loaded. Check your connection and reload.'); console.error(err);
    return { dispose() { renderer.dispose(); renderer.domElement.remove(); hud.dispose(); } };
  }
  hud.setProgress(0.93, 'Building terrain…');
  await new Promise((r) => setTimeout(r, 30));

  const terrain = (game.terrain = new Terrain(data, renderer)); scene.add(terrain.group);
  const savedSnow = +params.get('snow') || +store('snow'); if (savedSnow) { terrain.snowLine = savedSnow; shared.uSnowLine.value = savedSnow; }
  const trees = new Trees(data, terrain, quality); scene.add(trees.group); terrain.uniforms.uTreeFar.value = quality.treeFar;
  const buildings = new Buildings(data, terrain); scene.add(buildings.group);
  const lifts = new Lifts(data, terrain); scene.add(lifts.group);
  const water = (game.water = new Water(data, terrain)); scene.add(water.group);
  const particles = new Particles(); scene.add(particles.points);
  const sky = (game.sky = new SkySystem(scene, renderer, terrain)); sky.setShadowQuality(quality.shadow, quality.shadowExtent);
  const post = new Post(renderer, scene, camera, quality);
  scene.add(character.root);
  hud.buildMapImage(data, terrain);

  const world = (game.world = { terrain, buildings, particles, events: game.events, groundNormal: new THREE.Vector3(0, 1, 0), camYaw: 0, camPitch: 0, agl: 0, glide: 0, carve: 0 });
  initWorld(world, data);
  const fx = new Fx(scene, world, data);
  const player = (game.player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, stun: 0, vis: {} });
  const chase = (game.chase = new ChaseCamera(camera, terrain));
  let spawn = null;

  game.setHour = (h) => { sky.setHour(h); post.setSky(sky); water.setSky(sky); store('hour', sky.hour); };
  game.setSnowLine = (m) => { terrain.snowLine = m; shared.uSnowLine.value = m; store('snow', m); hud.buildMapImage(data, terrain); };
  game.setQuality = (name) => { store('quality', name); const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.toString(); };
  game.setSport = (id) => {
    const next = sportById(id); if (game.sport === next) return;
    game.sport = next; player.stun = 0; player.vis = { gear: null };
    next.enter(player, world); settle(); hud.setSport(next.id); game.events.emit('sport', { id: next.id }); store('sport', next.id);
  };
  const idle = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false, lookX: 0, lookY: 0, wheel: 0, pressed: new Set(), released: new Set() };
  const settle = () => { if (game.sport) { world.camYaw = player.yaw; game.sport.update(player, idle, 1e-4, world); } };
  game.travelTo = (x, z, alt, yaw) => {
    player.pos.set(x, 0, z); player.vel.set(0, 0, 0); player.pos.y = groundAt(world, player.pos);
    player.onGround = !alt; if (alt) player.pos.y = alt;
    if (yaw != null) player.yaw = yaw; player.stun = 0;
    spawn = { x, z, alt, yaw: player.yaw };
    game.sport?.enter(player, world); settle(); chase.snap(player); chase.pitch = 0.2;
  };
  game.travel = (id) => {
    const p = PLACES.find((q) => q.id === id) || PLACES[0];
    let x = p.x;
    if (p.edge) { // walk east to the lip of the big wall
      for (let i = 0; i < 300; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 40, p.z) > 55) break;
      for (let i = 0; i < 60; i++, x++) if (terrain.height(x, p.z) - terrain.height(x + 6, p.z) > 11) break;
      x -= 1.5;
    }
    game.travelTo(x, p.z, p.alt, p.yaw); game.setSport(p.sport); game.sport.enter(player, world);
    if (p.alt) { player.vel.set(Math.sin(p.yaw) * 30, -20, Math.cos(p.yaw) * 30); player.mode = 'fly'; player.flyTime = 2; }
    settle(); hud.toast(p.name);
  };
  game.resume = () => { if (hud.mapOpen) return; game.paused = false; input.enabled = true; hud.showStart(false); input.lock(); audio.start(); };

  // events → feedback. This bus is also the hook for achievements, scoring or networking later.
  game.events.on('trick', (t) => {
    const bits = [];
    if (t.height) bits.push(`${Math.round(t.height)} m bounce`); else if (t.air) bits.push(`${t.air.toFixed(1)} s air`);
    if (t.spin >= 180) bits.push(`${t.spin}°`); if (t.flips) bits.push(t.flips === 1 ? 'flip' : `${t.flips} flips`);
    hud.toast(bits.join(' · '));
  });
  game.events.on('crash', () => { hud.toast('Wipeout'); chase.shake = 0.5; audio.thump(2); });
  game.events.on('land', (l) => { if (l.impact > 4) { audio.thump(Math.min(2, l.impact / 10)); chase.shake = Math.min(0.3, l.impact * 0.012); } });
  game.events.on('bounce', (b) => audio.boing(b.power));
  game.events.on('chute', () => { hud.toast('Canopy open — A/D steer, S flare'); audio.whoosh(); });
  game.events.on('exit', () => audio.whoosh());

  if (params.get('t') || store('hour')) sky.setHour(+(params.get('t') || store('hour')));
  post.setSky(sky); water.setSky(sky);
  game.sport = null;
  const startPlace = params.get('spawn') || 'allmendhubel';
  game.travel(startPlace);
  if (params.get('sport')) game.setSport(params.get('sport'));
  hud.ready();
  if (params.get('auto')) { game.paused = false; input.enabled = true; hud.showStart(false); }
  if (params.get('photo')) hud.setPhoto(true);

  const onResize = () => { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h); post.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  window.addEventListener('resize', onResize);
  const onLock = () => { if (!document.pointerLockElement && !game.paused && !hud.mapOpen && !params.get('auto')) { game.paused = true; input.enabled = false; hud.showStart(true); } };
  document.addEventListener('pointerlockchange', onLock);

  let raf, last = performance.now(), frame = 0, time = 0, fpsAcc = 0, fpsN = 0, photo = false, muted = false;
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), focus = new THREE.Vector3(), pivot = new THREE.Vector3();
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now(); let dt = (now - last) / 1000; last = now;
    fpsAcc += dt; fpsN++; dt = Math.min(dt, 0.05); time += dt; frame++;
    const inp = input.frame(dt);
    // global keys
    for (const s of SPORTS) if (inp.pressed.has('sport' + s.key)) game.setSport(s.id);
    if (inp.pressed.has('sportNext') || inp.pressed.has('sportPrev')) { const i = SPORTS.indexOf(game.sport) + (inp.pressed.has('sportNext') ? 1 : SPORTS.length - 1); game.setSport(SPORTS[i % SPORTS.length].id); }
    if (inp.pressed.has('map')) { hud.showMap(!hud.mapOpen); if (!hud.mapOpen) game.resume(); else { game.paused = true; input.enabled = false; } }
    if (inp.pressed.has('reset') && spawn) { game.travelTo(spawn.x, spawn.z, spawn.alt, spawn.yaw); }
    if (inp.pressed.has('photo')) { photo = !photo; hud.setPhoto(photo); }
    if (inp.pressed.has('mute')) { muted = !muted; audio.setMuted(muted); hud.toast(muted ? 'Sound off' : 'Sound on'); }
    if (inp.pressed.has('time')) { game.setHour(sky.hour + 1.5 > 19.25 ? 6 : sky.hour + 1.5); hud.toast(`Time ${Math.floor(sky.hour)}:${String(Math.round((sky.hour % 1) * 60)).padStart(2, '0')}`); }
    if (frame % 4 === 0 && (input.held.has('timeFwd') || input.held.has('timeBack'))) game.setHour(THREE.MathUtils.clamp(sky.hour + (input.held.has('timeFwd') ? 0.1 : -0.1), 5.5, 19.25));

    world.camYaw = chase.yaw; world.camPitch = chase.pitch;
    if (!game.paused) {
      // fixed sub-steps keep the physics stable at low frame rates and at very high speeds
      const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
      for (let i = 0; i < steps; i++) {
        const sub = i === 0 ? inp : { ...inp, pressed: new Set(), released: new Set() };
        player.vis.sole = undefined; player.vis.squash = 1;
        game.sport.update(player, sub, dt / steps, world); afterStep(player, world, dt / steps);
        if (keepInside(world, player) && frame % 120 === 0) hud.toast('Edge of the map');
      }
    }
    const v = player.vis; v.time = time; v.speed = player.vel.length();
    character.root.position.copy(player.pos); character.root.quaternion.copy(player.quat);
    if (v.anchor === 'hips' && v.pose) character.root.position.y += player.onGround ? 0.9 : 0;
    // flips and spins turn around the body, not the feet
    if (v.pivot) { pivot.set(0, v.pivot, 0); character.root.position.y += v.pivot; character.root.position.sub(pivot.applyQuaternion(player.quat)); }
    character.update(dt, v);

    const cam = game.sport.camera, hs = Math.hypot(player.vel.x, player.vel.z);
    chase.update(dt, player, game.paused ? { lookX: 0, lookY: 0, wheel: 0 } : inp, {
      ...cam, autoYaw: cam.follow && hs > 4 ? Math.atan2(player.vel.x, player.vel.z) : null, autoRate: cam.follow,
      autoPitch: cam.follow && hs > 4 ? THREE.MathUtils.clamp(0.2 - player.vel.y / Math.max(hs, 10) * 0.55, -0.1, 0.9) : null,
    }, world);
    if (game.paused && !hud.mapOpen) { chase.yaw += dt * 0.05; }

    shared.uTime.value = time;
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    terrain.update(camera); trees.update(camera.position, frustum); lifts.update(time);
    particles.update(dt, sky); fx.update(dt, player, world, sky, camera); sky.update(dt, focus.copy(player.pos), time); sky.sky.position.copy(camera.position);
    audio.update(player.vel.length(), world.carve || 0);
    if (frame % 6 === 0) game.nearest = nearestPlace(player.pos.x, player.pos.z);
    hud.update(dt, frame);
    post.render(dt);

    // if the machine cannot keep up, say so once and offer the lighter setting
    if (fpsAcc > 6) { const fps = fpsN / fpsAcc; fpsAcc = fpsN = 0; game.fps = fps; if (fps < 22 && game.qualityName !== 'low' && !game.warned && !params.get('auto')) { game.warned = true; hud.toast('Running slowly — press M and set Graphics to Low', 6000); } }
    if (frame === 30) window.__ready = true;
  };
  loop();
  /** Step the physics without rendering — used by the scripted play-tests in tools/. */
  game.sim = (seconds, held = {}, pressOnce = []) => {
    const dt = 1 / 90; let first = true;
    for (let t = 0; t < seconds; t += dt) {
      const inp = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false, lookX: 0, lookY: 0, wheel: 0, ...held, pressed: new Set(first ? pressOnce : []), released: new Set() };
      first = false; world.camYaw = held.camYaw ?? chase.yaw; world.camPitch = held.camPitch ?? 0;
      player.vis.sole = undefined; player.vis.squash = 1;
      game.sport.update(player, inp, dt, world); afterStep(player, world, dt); keepInside(world, player);
    }
    chase.snap(player);
    return { sport: game.sport.id, x: +player.pos.x.toFixed(0), y: +player.pos.y.toFixed(0), z: +player.pos.z.toFixed(0), kmh: +(player.vel.length() * 3.6).toFixed(0), vy: +player.vel.y.toFixed(1), ground: player.onGround, mode: player.mode, agl: +(player.pos.y - terrain.height(player.pos.x, player.pos.z)).toFixed(1), stun: +player.stun.toFixed(1) };
  };
  window.__game = game;

  return {
    dispose() {
      cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); document.removeEventListener('pointerlockchange', onLock);
      input.dispose(); audio.dispose(); hud.dispose(); renderer.dispose(); renderer.domElement.remove(); delete window.__game;
    },
  };
}
