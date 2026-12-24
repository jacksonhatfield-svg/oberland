// Your checkpoint: one place at a time, chosen in the stamp book or on the map, with a signpost standing there and a fine line above it that shows from across the valley.
import * as THREE from 'three';
import { Kit, kitMaterial, PAINT, STEEL, pixelSize, trackPixelSize } from '../kit.js';
import { patchLit } from '../lighting.js';
import { nearestPlace } from '../places.js';
import { load, save } from '../settings.js';

const NEAR_GROUND = 60, LINGER = 6, ASK = 8, TALL = 300, REACH = { stamp: 0, line: 14, spot: 12, place: 45, station: 45, point: 25 }; // metres and seconds; REACH is how close counts, for what has no radius of its own
const CHOOSE = { id: 'checkpoint', key: 'J', text: 'Choose the next one' };
const _c = new THREE.Vector3();
/** What to call a bare spot. Some places are already named by where they lie: 'Above Mürren'. */
export const spotName = (x, z) => { const near = nearestPlace(x, z)?.name; return !near ? 'Open ground' : /^(Above|Below) /.test(near) ? near : `Near ${near}`; };

function signpost() {
  const k = new Kit().mat(STEEL, 0x8b8f92, { snow: false }).tube([0, -1, 0], [0, 3.35, 0], 0.045, 0.045, 8), diamond = (half, t, hex) => { // the yellow diamond of a Swiss footpath
    k.mat(PAINT, hex, { rough: 0.6, snow: false }); const a = [[0, 2.85 - half], [half, 2.85], [0, 2.85 + half], [-half, 2.85]];
    for (const s of [1, -1]) { const q = a.map(([x, y]) => [x, y, s * t]); k.quad(...(s > 0 ? q : q.reverse())); } for (let i = 0; i < 4; i++) { const [p, q] = [a[i], a[(i + 1) % 4]]; k.quad([...p, t], [...p, -t], [...q, -t], [...q, t]); }
  };
  diamond(0.5, 0.05, 0x111111); diamond(0.445, 0.056, 0xffcb05); k.mat(PAINT, 0xc8007a, { rough: 0.6, snow: false }).tube([0, 1.75, 0], [0, 2.0, 0], 0.056, 0.056, 8); return k.build();
}
/** A line of a few pixels whatever the distance, in the magenta of your own marks on the map, that thins out as it rises and is gone when you stand below it. */
function beacon(show) {
  const g = new THREE.BufferGeometry(), at = [], n = 6; for (let i = 0; i <= n; i++) at.push(-1, i / n, 0, 1, i / n, 0); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const idx = []; for (let i = 0; i < n * 2; i += 2) idx.push(i, i + 1, i + 3, i, i + 3, i + 2); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TALL / 2, 0), TALL / 2 + 4);
  const m = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, side: THREE.DoubleSide }), {
    key: 'beacon', uniforms: { uPx: pixelSize, uShow: show }, vertexPars: 'uniform float uPx; varying vec2 vAt;',
    vertex: `vec2 to_ = cameraPosition.xz - modelMatrix[3].xz; float far_ = sqrt( max( dot( to_, to_ ), 1e-4 ) ); vAt = position.xy; float wide_ = max( 0.05, uPx * 2.0 * length( cameraPosition - modelMatrix[3].xyz ) ); transformed = vec3( to_.y / far_ * position.x * wide_, 3.3 + position.y * ${TALL.toFixed(1)}, - to_.x / far_ * position.x * wide_ );`,
    fragmentPars: 'uniform float uShow; varying vec2 vAt; float core_;', fragmentColor: 'core_ = 1.0 - smoothstep( 0.42, 0.62, abs( vAt.x ) ); diffuseColor.rgb = mix( vec3( 1.0 ), vec3( 0.578, 0.0, 0.195 ), core_ ); diffuseColor.a = ( 0.3 + 0.6 * core_ ) * ( 1.0 - smoothstep( 0.12, 1.0, vAt.y ) ) * uShow; if ( diffuseColor.a < 0.01 ) discard;',
    fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * ( 0.12 + 0.1 * uNight );',
  });
  return new THREE.Mesh(g, m);
}

export class Checkpoint {
  constructor(game, scene, stamps, height) {
    this.game = game; this.stamps = stamps; this.height = height; this.at = null; this.done = 0; this.ask = 0; this.away = 0; this.show = { value: 0 }; // `done`: seconds since you got there, 0 while on the way
    this.post = new THREE.Mesh(signpost(), kitMaterial()); this.post.castShadow = true; this.line = beacon(this.show); this.line.renderOrder = 3; this.line.onBeforeRender = trackPixelSize; for (const m of [this.post, this.line]) { m.visible = false; m.position.y = -900; scene.add(m); }
    let s = null; try { s = JSON.parse(load('checkpoint')); } catch { /* nothing kept, or not ours */ } this.then = s?.then === 'stop' ? 'stop' : 'near'; if (s?.at) this._take(s.at);
  }
  /** What a stamp, line, bar, station, place or bare spot on the sheet looks like as a checkpoint. */
  about(kind, o) {
    const name = kind === 'point' ? spotName(o.x, o.z) : o.name, found = kind === 'stamp' && this.stamps.find((s) => s.id === o.id), x = found ? found.x : o.x, z = found ? found.z : o.z;
    return { kind, id: o.id ?? o.line?.id ?? null, name, x, z, y: found?.alt ?? this.height(x, z), r: found?.r ?? REACH[kind], stamp: found || null };
  }
  _take(o) { if (!(o.kind in REACH) || !Number.isFinite(o.x + o.z) || (o.kind === 'stamp' && !this.stamps.some((s) => s.id === o.id))) return; const at = this.about(o.kind, o); if (typeof at.name === 'string') this._stand(at); }
  _stand(at) {
    this.at = at; this.done = 0; this.ask = 0; const on = !!at && !at.over; this.post.visible = this.line.visible = on; if (!on) return; this.show.value = 0; const p = this.game.player.pos, y = this.height(at.x, at.z);
    this.post.position.set(at.x, y, at.z); this.line.position.copy(this.post.position); this.post.rotation.y = Math.atan2(p.x - at.x, p.z - at.z); this.post.updateMatrixWorld(); this.line.updateMatrixWorld();
  }
  _keep() { const { at, then, done } = this, on = at && !done && !at.over; save('checkpoint', JSON.stringify({ then, at: on ? { kind: at.kind, id: at.id, name: at.name, x: +at.x.toFixed(1), z: +at.z.toFixed(1) } : null })); }
  /** Make it the checkpoint. Any older one goes without asking. */
  set(kind, o) { this._stand(this.about(kind, o)); this._keep(); this.game.events.emit('checkpoint', { type: 'set', at: this.at }); }
  clear() { this._stand(null); this._keep(); this.game.events.emit('checkpoint', { type: 'clear' }); }
  is(kind, o) { const { at } = this; return !!at && !this.done && !at.over && at.kind === kind && (kind === 'point' ? Math.hypot(at.x - o.x, at.z - o.z) < 1 : at.id === (o.id ?? o.line?.id ?? null) && at.name === o.name); }
  after(then) { this.then = then; this._keep(); }
  /** The nearest stamp not found yet, as the crow flies. */
  nearest(p = this.game.player.pos, but = null) { let best = null, least = Infinity; for (const s of this.stamps) { const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (!s.got && s !== but && d < least) { least = d; best = s; } } return best; }

  /** After every physics step, wherever you are. */
  step(p, dt) {
    if (this.ask > 0) this.ask -= dt; const { at, game } = this; if (!at) return;
    if (at.over) { if ((this.done += dt) > LINGER) this._stand(null); return; }
    if (this.done) { if ((this.done += dt) > LINGER) this._next(); return; }
    const { x, y, z } = p.pos, dx = x - at.x, dz = z - at.z; if (at.stamp && !at.stamp.got) return; // the stamp comes first: it drops in, and then you have arrived
    if (dx * dx + dz * dz > at.r * at.r || y - this.height(x, z) > NEAR_GROUND) return;
    this.done = dt; this._keep(); if (at.kind !== 'stamp') game.audio?.chime(3); game.events.emit('checkpoint', { type: 'arrived', at });
  }
  _next() {
    const s = this.nearest(), all = !s && this.at.kind === 'stamp'; if (s && this.then === 'near') return this.set('stamp', s);
    this._stand(all ? { over: true, name: `All ${this.stamps.length} found`, x: 0, y: 0, z: 0 } : null); if (s) this.ask = ASK; this.game.events.emit('checkpoint', { type: 'clear' });
  }
  get prompt() { return this.ask > 0 ? CHOOSE : null; }

  /** Once per drawn frame: the line fades in from afar, draws up and away when you arrive, and the post turns to face you while it is too far off to be seen turning. */
  update(dt, camera) {
    const { at, line, post } = this; if (!at || at.over) return; _c.copy(camera.position).sub(post.position); const d = Math.hypot(_c.x, _c.z), want = this.done ? 0 : Math.max(0, Math.min(1, (d - 30) / 90));
    this.show.value += (want - this.show.value) * (1 - Math.exp(-dt * 5)); line.visible = this.show.value > 0.02; if (d > 400) { post.rotation.y = Math.atan2(_c.x, _c.z); post.updateMatrixWorld(); }
  }
}
