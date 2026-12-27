// The roads of game/ways.js as they are built: tarmac with its markings, kerbs of granite, a pavement of slabs, and what stands along it. One mesh for all of
// them, laid just over the levelled ground; lamps and benches go in with the furniture of the houses.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { batch } from '../horizon.js';
import { ORDER } from '../terrain.js';
import { along, laid, nearWay } from '../ways.js';
import { lamp } from './furniture.js';

const KERB = 0.12, OVER = 0.03, SKIRT = 0.55; // metres: the step up to the pavement, the tarmac over the ground, and how far its edges go down into it
const TARMAC = 0, GRANITE = 1, SLABS = 2, VERGE = 3, LONG = 24; // surfaces, and rows in one piece that is culled as one

/** The pavement on one side of a road at s metres, or null: it breaks off where another road comes in. */
function walkAt(r, side, s) {
  const w = r.walks?.find((q) => q.side === side && s >= q.from && s <= q.to); if (!w) return null;
  for (const m of mouths(r)) if (m.side === side && Math.abs(s - m.s) < m.half) return null; return w;
}
/** Where side roads join: metres along, the side, and half the gap they need. */
function mouths(r) {
  return (r.mouths ||= [...(r.joins || []).map(([a, b, half]) => [a, b, half]), ...laid.roads.filter((o) => o !== r && !o.foot).map((o) => [[o.x[0], o.z[0]], [o.x[6], o.z[6]], o.half])].flatMap(([a, b, half]) => {
    const q = nearWay([r], ...a, r.half + 3); if (!q.way) return []; const k = q.k; return [{ s: k * r.gap, side: (b[0] - r.x[k]) * -r.tz[k] + (b[1] - r.z[k]) * r.tx[k] < 0 ? -1 : 1, half: half + 1.1 }]; }));
}

/** Metres of a road that lie within the one it starts from; 0 if it starts from none. */
function joined(r) { const { way } = nearWay(laid.roads.filter((o) => o !== r), r.x[0], r.z[0], 1.5); return way ? way.half + 0.1 : 0; }

export function streets(terrain) {
  const parts = [], p = {};
  for (const r of laid.roads) {
    if (r.foot) continue; const stops = new Set(); for (let k = 0; k < r.n; k++) stops.add(k * r.gap); for (const w of r.walks || []) { stops.add(w.from); stops.add(w.to); } for (const z of r.zebra || []) for (const d of [-1.8, 1.8]) stops.add(z + d);
    for (const m of mouths(r)) for (const d of [-1, 1]) { stops.add(m.s + d * m.half); stops.add(m.s + d * (m.half + 0.7)); } const S = [...stops].concat(joined(r)).filter((s) => s >= joined(r) - 0.01 && s <= r.length).sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 0.05), from0 = joined(r), yields = from0 ? from0 + 0.8 : 1e3;
    for (let from = 0; from < S.length - 1; from += LONG) {
      const to = Math.min(S.length - 1, from + LONG), pos = [], nrm = [], way = [], mark = [], idx = []; let n = 0;
      for (let i = from; i <= to; i++) {
        const s = S[i]; along(r, s, p); const sink = -0.09 * Math.max(0, 1 - Math.min(from0 ? 9 : s, r.length - s) / 5), zebra = Math.max(-40, Math.min(40, (r.zebra || []).reduce((a, z) => (Math.abs(s - z) < Math.abs(a) ? s - z : a), 1e3))), first = n;
        const put = (u, y, kind, nx = 0, ny = 1) => { pos.push(p.x - p.tz * u, p.y + y + sink, p.z + p.tx * u); nrm.push(-p.tz * nx, ny, p.tx * nx); way.push(u, s, kind, r.half); mark.push(zebra, s - yields); n++; };
        for (const side of [-1, 1]) { // each side has the same eight points, so that rows join up whatever stands there
          const h = r.half * side, w = walkAt(r, side, s), lift = w ? KERB : 0, out = w ? h + side * w.wide : h + side * 0.16;
          put(0, OVER + 0.035, TARMAC); put(h, OVER, TARMAC); put(h, OVER, GRANITE, -side, 0.4); put(h + side * 0.02, OVER + lift, GRANITE); put(h + side * 0.16, OVER + lift, GRANITE);
          put(h + side * 0.16, OVER + lift, w ? SLABS : VERGE); put(out, OVER + lift, w ? SLABS : VERGE); put(out + side * (w ? 0.05 : 0.4), OVER - SKIRT, w ? GRANITE : VERGE, side, w ? 0.2 : 0.8);
        }
        if (i > from) for (const [o, flip] of [[0, true], [8, false]]) for (const c of [0, 2, 3, 5, 6]) { const a = first + o + c, b = a - 16, q = flip ? [b, a, a + 1, b, a + 1, b + 1] : [b, a + 1, a, b, b + 1, a + 1]; idx.push(...q); }
      }
      const g = new THREE.BufferGeometry(); for (const [name, a, size] of [['position', pos, 3], ['normal', nrm, 3], ['aWay', way, 4], ['aMark', mark, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size)); g.setIndex(idx); parts.push({ geo: g, range: 900 });
    }
  }
  const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), {
    key: 'street', vertexPars: 'attribute vec4 aWay; attribute vec2 aMark; varying vec4 vWay; varying vec2 vMark;', // drawn a little towards the lens, like the water: far off the ground is coarser than the road
    vertex: '{ vWay = aWay; vMark = aMark; vec3 d = cameraPosition - transformed; float l = max( length( d ), 0.01 ); transformed += d / l * min( 0.02 + l * 0.006, l * 0.25 ); }',
    fragmentPars: 'varying vec4 vWay; varying vec2 vMark; float sRough;',
    fragmentColor: /* glsl */ `
      { float kind = floor( vWay.z + 0.5 ), u = vWay.x, s = vWay.y, h = vWay.w, au = abs( u ), px = max( fwidth( u ) + fwidth( s ), 0.002 ), near = 1.0 - smoothstep( 0.02, 0.12, px );
        float a = texture2D( uNoise, vWPos.xz * 0.9 / 256.0 ).r, b = texture2D( uNoise, vWPos.zx * 7.0 / 256.0 ).g, c = texture2D( uFbm, vWPos.xz * 26.0 / 64.0 ).r; vec3 col; sRough = 0.92;
        if ( kind < 0.5 ) { // tarmac: chippings, wheel tracks worn smooth, a long seam where one half was laid after the other, and squares that were dug up and closed again
          float rut = smoothstep( 0.42, 0.1, abs( au - h * 0.46 ) ); col = vec3( 0.108, 0.107, 0.105 ) * ( 0.82 + 0.36 * a ) * mix( 1.0, 0.62 + 0.76 * c, near ) * ( 1.0 - 0.14 * rut );
          vec2 cell = vec2( floor( s / 9.0 ), step( 0.0, u ) ); float dig = fract( sin( dot( cell, vec2( 12.99, 78.23 ) ) ) * 4375.85 ); vec2 q = vec2( fract( s / 9.0 ) * 9.0 - 1.0 - dig * 3.0, au - h * 0.5 ); float hole = step( 0.8, dig ) * step( 0.0, q.x ) * step( q.x, 1.5 + 9.0 * ( dig - 0.8 ) ) * step( abs( q.y ), h * 0.32 ); col *= 1.0 - 0.3 * hole;
          col = mix( col, vec3( 0.03 ), 0.6 * smoothstep( 0.02 + px, 0.0, abs( u + 0.05 * ( a - 0.5 ) - 0.02 ) ) * near ); col = mix( col, vec3( 0.13, 0.12, 0.095 ) * ( 0.6 + 0.8 * c ), 0.55 * smoothstep( 0.45, 0.0, h - au + ( b - 0.5 ) * 0.3 ) ); // grit gathers along the edge
          float worn = 0.62 + 0.38 * smoothstep( 0.32, 0.55, a * 0.5 + c * 0.5 ), zeb = smoothstep( 1.75 + px, 1.75 - px, abs( vMark.x ) ), aa = clamp( px, 0.005, 0.25 );
          float bar = smoothstep( 0.25 + aa, 0.25 - aa, abs( fract( u ) - 0.5 ) ) * step( au, h - 0.12 ); col = mix( col, vec3( 0.62, 0.40, 0.035 ), zeb * bar * worn * 0.92 );
          float t = fract( s / 6.0 ) * 6.0, dash = smoothstep( 0.07 + aa, 0.07 - aa * 0.5, au ) * smoothstep( 1.0 + aa, 1.0 - aa, abs( t - 3.0 ) ) * smoothstep( 6.0, 7.0, abs( vMark.x ) ) * step( 2.3, h ); col = mix( col, vec3( 0.60, 0.60, 0.57 ), dash * worn * 0.85 );
          float tooth = step( 0.0, vMark.y ) * step( vMark.y, 0.62 ) * smoothstep( 0.0, aa, 0.5 - vMark.y * 0.8 - abs( fract( u / 0.95 ) - 0.5 ) * 0.95 - 0.12 ); col = mix( col, vec3( 0.62, 0.62, 0.59 ), tooth * worn ); sRough = 0.88 - 0.1 * rut; }
        else if ( kind < 1.5 ) { float g = fract( s / 0.95 ), joint = smoothstep( 0.012 + px, 0.0, min( g, 1.0 - g ) * 0.95 ) * near; col = vec3( 0.27, 0.265, 0.25 ) * ( 0.72 + 0.56 * mix( 0.5, c, near ) ) * ( 0.85 + 0.3 * fract( sin( floor( s / 0.95 ) * 12.99 ) * 437.5 ) ) * ( 1.0 - 0.6 * joint ); }
        else if ( kind < 2.5 ) { vec2 g = vec2( s, au - h - 0.16 ) / vec2( 0.6, 0.48 ); g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 f = min( fract( g ), 1.0 - fract( g ) ) * vec2( 0.6, 0.48 ); float joint = smoothstep( 0.008 + px * 0.7, 0.0, min( f.x, f.y ) ) * near;
          col = vec3( 0.235, 0.228, 0.212 ) * ( 0.82 + 0.3 * fract( sin( dot( floor( g ), vec2( 12.99, 78.23 ) ) ) * 4375.85 ) * near ) * ( 0.7 + 0.6 * mix( 0.5, c, near ) ) * ( 0.88 + 0.24 * a ) * ( 1.0 - 0.62 * joint ); }
        else col = mix( vec3( 0.16, 0.148, 0.125 ) * ( 0.45 + 1.1 * c ), vec3( 0.075, 0.10, 0.035 ), smoothstep( 0.5, 0.68, a * 0.6 + b * 0.4 ) * 0.7 );
        float white = smoothstep( uSnowLine - 160.0, uSnowLine + 40.0, vWPos.y ); // in deep winter the plough leaves the tracks grey and the edges white
        col = mix( col, vec3( 0.86, 0.885, 0.92 ), white * ( kind < 0.5 ? smoothstep( 0.35, 0.75, 0.25 + a * 0.6 - 0.35 * smoothstep( 0.6, 0.2, abs( au - h * 0.46 ) ) ) * 0.7 : 0.92 ) ); diffuseColor.rgb = col; }`,
    fragmentRough: 'roughnessFactor = sRough;',
  });
  const mesh = batch(terrain, parts, mat, { order: ORDER.houses }); mesh.name = 'streets'; return mesh;
}

/** What there is to stand on: the pavements (decks), and the tarmac (floors) itself where a wall close by kept the ground from being levelled. Quads like those of the bridges. */
export function streetFloors() {
  const floors = [], decks = [], a = {}, b = {}; for (const r of laid.roads) if (!r.foot) for (let s = 0; s < r.length - 0.1; s += 4) {
    const e = Math.min(r.length, s + 4), k = Math.min(r.n - 1, Math.round((s + 2) / r.gap)); along(r, s, a); along(r, e, b); const quad = (list, u, v, y) => list.push([[a, u], [b, u], [b, v], [a, v]].map(([q, o]) => [q.x - q.tz * o, q.y + y, q.z + q.tx * o]));
    for (const side of [-1, 1]) if (walkAt(r, side, s) && walkAt(r, side, e)) quad(decks, side * r.half, side * (r.half + r.walks.find((w) => w.side === side).wide), OVER + KERB);
    if (Math.min(r.out[0][k], r.out[1][k]) < r.half) quad(floors, -r.half, r.half, OVER);
  } return { floors, decks };
}

const _p = {};
/** Lamps along the pavements, and at the bridge a bench with a view of the fall. Goes into the kits and fittings of the houses, before they are built. */
export function furnishStreets(B) {
  const { decks, floors } = streetFloors(); B.fit.floors.push(...floors, ...decks); B.fit.decks.push(...decks); // light falls on what counts as a deck, and no grass grows there
  for (const r of laid.roads) for (const w of r.walks || []) for (let s = w.from + 5; s < w.to - 2; s += r.lamps) {
    let q = s; const bad = (t) => !walkAt(r, w.side, t - 2) || !walkAt(r, w.side, t + 2) || r.crossed.some((m) => Math.abs(m.s - t) < 7) || (r.zebra || []).some((z) => Math.abs(z - t) < 2.6); for (let d = 0; d < 12 && bad(q); d++) q = s + d;
    if (bad(q)) continue; along(r, q, _p); const o = w.side * (r.half + w.wide - 0.18), x = _p.x - _p.tz * o, z = _p.z + _p.tx * o; if (B.occupied(x, z, 0.25)) continue;
    const k = B.detailAt(x, z).small; k.at(x, _p.y + OVER + KERB, z, Math.atan2(_p.tz * w.side, -_p.tx * w.side)); lamp(k, B.fit, 0, 0, 4.6, 1.3);
  }
}
