// Buildings: real roof and wall geometry from swissBUILDINGS3D, dressed procedurally (timber, plaster, windows, shutters, snow).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchLit } from './lighting.js';

const BUILDING_FRAG = /* glsl */ `
{
  float kind = floor( vInfo.z + 0.001 ); float seed = fract( vInfo.z );
  bool isRoof = mod( kind, 4.0 ) >= 2.0; bool church = mod( kind, 8.0 ) >= 4.0; bool open = kind >= 8.0;
  float hgt = vInfo.w, u = vInfo.x, v = vInfo.y;
  float h1 = fract( seed * 17.31 ), h2 = fract( seed * 53.7 ), h3 = fract( seed * 91.3 );
  float dist = distance( vWPos, cameraPosition ); float nearF = 1.0 - smoothstep( 60.0, 420.0, dist );
  float n1 = fbm( vWPos.xz * 2.3 + vWPos.y * 1.7 );
  vec3 col; bRough = 0.85; bEmit = vec3( 0.0 );
  if ( isRoof ) {
    col = mix( vec3( 0.105, 0.10, 0.105 ), vec3( 0.20, 0.125, 0.09 ), step( 0.45, h1 ) );
    col = mix( col, vec3( 0.26, 0.245, 0.23 ), step( 0.82, h2 ) );
    if ( church ) col = vec3( 0.12, 0.2, 0.17 );
    float courses = step( 0.5, fract( vWPos.y * 4.0 ) );
    col *= ( 0.82 + 0.36 * n1 ) * mix( 1.0, 0.86 + 0.28 * courses, nearF );
    float s = smoothstep( uSnowLine - 330.0, uSnowLine - 120.0, vWPos.y + ( n1 - 0.5 ) * 60.0 ) * smoothstep( 0.2, 0.55, vWNrm.y );
    s = max( s, smoothstep( uSnowLine - 640.0, uSnowLine - 240.0, vWPos.y ) * smoothstep( 0.55, 0.72, fbm( vWPos.xz * 0.35 ) ) * step( 0.3, vWNrm.y ) * 0.8 );
    col = mix( col, vec3( 0.88, 0.9, 0.94 ), s ); bRough = mix( 0.8, 0.6, s );
  } else {
    bool small = hgt < 4.4 || open;
    float storey = 2.75; float sIdx = floor( v / storey ); float sv = v - sIdx * storey;
    vec3 plaster = mix( vec3( 0.74, 0.71, 0.64 ), vec3( 0.62, 0.55, 0.45 ), h2 ) * ( 0.92 + 0.16 * n1 );
    float grain = fbm( vec2( u * 1.3, v * 22.0 ) );
    vec3 timber = mix( vec3( 0.13, 0.075, 0.04 ), vec3( 0.27, 0.16, 0.085 ), h1 ) * ( 0.7 + 0.6 * grain );
    timber *= mix( 1.0, 0.72 + 0.28 * smoothstep( 0.0, 0.03, abs( fract( v / 0.18 ) - 0.5 ) - 0.42 + 0.45 ), nearF );
    bool allTimber = h3 > 0.5;
    col = ( sIdx < 1.0 && !allTimber ) ? plaster : timber;
    if ( small ) col = timber * 0.8;
    if ( hgt > 15.0 ) col = mix( vec3( 0.62, 0.6, 0.56 ), plaster, 0.5 );
    if ( church ) col = vec3( 0.78, 0.76, 0.71 ) * ( 0.92 + 0.16 * n1 );
    col = mix( vec3( 0.3, 0.29, 0.275 ) * ( 0.7 + 0.6 * n1 ), col, smoothstep( 0.35, 0.5, v ) );
    float eaves = hgt * 0.72 + 0.3;
    if ( !small && ( sIdx + 1.0 ) * storey < eaves + 0.6 && v > 0.0 ) {
      float sp = church ? 3.6 : 2.5; float cell = floor( u / sp + h1 ); float wu = ( fract( u / sp + h1 ) ) * sp;
      float wl = 0.72, wr = sp - 0.72, wb = church ? 0.7 : 0.95, wt = church ? 2.5 : 2.2;
      float inU = step( wl, wu ) * step( wu, wr ), inV = step( wb, sv ) * step( sv, wt );
      float hasWin = step( 0.18, fract( sin( cell * 12.9898 + sIdx * 78.233 + seed * 37.7 ) * 43758.5453 ) );
      float win = inU * inV * hasWin;
      float frame = win * ( 1.0 - step( wl + 0.07, wu ) * step( wu, wr - 0.07 ) * step( wb + 0.07, sv ) * step( sv, wt - 0.07 ) );
      float mull = win * ( step( abs( wu - sp * 0.5 ), 0.03 ) + step( abs( sv - ( wb + wt ) * 0.55 ), 0.025 ) );
      float glass = win * ( 1.0 - clamp( frame + mull, 0.0, 1.0 ) );
      vec3 shutterCol = h2 < 0.33 ? vec3( 0.07, 0.17, 0.10 ) : ( h2 < 0.66 ? vec3( 0.30, 0.06, 0.05 ) : vec3( 0.2, 0.13, 0.08 ) );
      float shut = ( church ? 0.0 : 1.0 ) * hasWin * inV * ( step( wl - 0.34, wu ) * step( wu, wl ) + step( wr, wu ) * step( wu, wr + 0.34 ) );
      col = mix( col, shutterCol * ( 0.8 + 0.4 * step( 0.5, fract( sv * 9.0 ) ) ), shut );
      col = mix( col, vec3( 0.82, 0.8, 0.74 ), clamp( frame + mull, 0.0, 1.0 ) );
      col = mix( col, vec3( 0.02, 0.03, 0.045 ), glass );
      bRough = mix( bRough, 0.06, glass );
      float lit = step( 0.55, fract( sin( cell * 41.3 + sIdx * 17.1 + seed * 91.7 ) * 9631.7 ) );
      bEmit = glass * lit * uNight * vec3( 1.0, 0.6, 0.26 ) * 3.0 * ( 0.7 + 0.5 * n1 );
      // flower boxes and balcony rails on the upper floors
      float box = hasWin * inU * step( wb - 0.2, sv ) * step( sv, wb ) * step( 1.0, sIdx ) * ( church ? 0.0 : 1.0 );
      float fl = texture2D( uNoise, vec2( u * 0.9, v * 0.9 ) ).g;
      col = mix( col, mix( vec3( 0.08, 0.2, 0.06 ), fl > 0.5 ? vec3( 0.65, 0.05, 0.08 ) : vec3( 0.75, 0.3, 0.45 ), step( 0.42, fl ) ), box * nearF );
      float rail = step( 1.0, sIdx ) * step( sv, 0.16 ) * step( 0.6, h3 + h1 * 0.5 );
      col = mix( col, timber * 0.55, rail );
    }
  }
  diffuseColor.rgb = col;
}`;

export class Buildings {
  constructor(data, terrain) {
    this.terrain = terrain; this.group = new THREE.Group();
    const b = data.buildings, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3, true));
    g.setAttribute('aInfo', new THREE.BufferAttribute(b.info, 4));
    g.computeBoundingSphere();
    const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), {
      key: 'building',
      vertexPars: 'attribute vec4 aInfo; varying vec4 vInfo;', vertex: 'vInfo = aInfo;',
      fragmentPars: 'varying vec4 vInfo; float bRough; vec3 bEmit;',
      fragmentColor: BUILDING_FRAG, fragmentRough: 'roughnessFactor = bRough;', fragmentEmissive: 'totalEmissiveRadiance += bEmit;',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
    this.group.add(mesh);

    // collision: oriented boxes in a coarse grid
    this.cell = 32; this.gn = Math.ceil(terrain.size / this.cell); this.grid = new Map();
    this.obbs = data.features.obbs;
    this.obbs.forEach((o, i) => {
      const r = Math.hypot(o[4], o[5]);
      for (let gz = Math.floor((o[1] - r) / this.cell); gz <= Math.floor((o[1] + r) / this.cell); gz++)
        for (let gx = Math.floor((o[0] - r) / this.cell); gx <= Math.floor((o[0] + r) / this.cell); gx++) {
          const k = gz * this.gn + gx; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(i);
        }
    });
  }

  /**
   * Resolve a point (radius r) against buildings. Returns the roof height if the point is over a roof it can stand on,
   * otherwise pushes `pos` out of walls and returns -Infinity.
   */
  collide(pos, r = 0.4) {
    const l = this.grid.get(Math.floor(pos.z / this.cell) * this.gn + Math.floor(pos.x / this.cell));
    let roof = -Infinity; if (!l) return roof;
    for (const i of l) {
      const o = this.obbs[i]; if (o[8]) continue;
      const dx = pos.x - o[0], dz = pos.z - o[1], a = dx * o[2] + dz * o[3], b = -dx * o[3] + dz * o[2];
      const pa = o[4] + r - Math.abs(a), pb = o[5] + r - Math.abs(b);
      if (pa <= 0 || pb <= 0) continue;
      if (pos.y >= o[7] - 0.6) { roof = Math.max(roof, o[7]); continue; }
      if (pa < pb) { const s = Math.sign(a) * pa; pos.x += o[2] * s; pos.z += o[3] * s; } else { const s = Math.sign(b) * pb; pos.x += -o[3] * s; pos.z += o[2] * s; }
      this.hit = true;
    }
    return roof;
  }
}

/** Cable cars, gondolas and chairlifts along their real lines, with moving cabins. */
export class Lifts {
  constructor(data, terrain) {
    this.group = new THREE.Group(); this.cabins = [];
    const linePts = [], towers = [];
    const steel = new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.6, metalness: 0.6 });
    for (const a of data.features.aerial) {
      const pts = a.p.filter(([x, z]) => terrain.inside(x, z, 10)).map(([x, z]) => new THREE.Vector3(x, 0, z));
      if (pts.length < 2) continue;
      const big = a.c !== 'chair_lift', span = big ? 520 : 170, th = big ? 22 : 9;
      // resample into towers
      const path = []; let acc = 0; path.push(pts[0].clone());
      for (let i = 1; i < pts.length; i++) {
        const d = pts[i].distanceTo(pts[i - 1]); let t = span - acc;
        while (t < d) { path.push(pts[i - 1].clone().lerp(pts[i], t / d)); t += span; }
        acc = (acc + d) % span;
      }
      path.push(pts[pts.length - 1].clone());
      path.forEach((p, i) => { p.y = terrain.height(p.x, p.z) + (i === 0 || i === path.length - 1 ? 5 : th); });
      const cable = [];
      for (let i = 1; i < path.length; i++) {
        const A = path[i - 1], B = path[i], len = A.distanceTo(B), segs = 10;
        for (let s = 0; s <= segs; s++) { const f = s / segs; const p = A.clone().lerp(B, f); p.y -= Math.sin(f * Math.PI) * len * 0.018; cable.push(p); }
      }
      for (let i = 1; i < cable.length; i++) linePts.push(cable[i - 1], cable[i]);
      path.slice(1, -1).forEach((p) => {
        const h = p.y - terrain.height(p.x, p.z) + 3, t = new THREE.CylinderGeometry(0.35, big ? 1.4 : 0.5, h, big ? 4 : 8);
        t.translate(p.x, p.y - h / 2 + 0.4, p.z); towers.push(t);
        const arm = new THREE.BoxGeometry(big ? 5 : 3.4, 0.35, 0.5); arm.translate(p.x, p.y + 0.3, p.z); towers.push(arm);
      });
      if (big) {
        const curve = new THREE.CatmullRomCurve3(cable, false, 'catmullrom', 0.1), len = curve.getLength();
        for (const phase of [0, 0.5]) {
          const cabin = new THREE.Group();
          const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 4.6), new THREE.MeshStandardMaterial({ color: a.c === 'gondola' ? 0xc9281e : 0xe8e4da, roughness: 0.45, metalness: 0.2 }));
          body.position.y = -4.4; body.castShadow = true;
          const glass = new THREE.Mesh(new THREE.BoxGeometry(2.64, 1.0, 4.2), new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.08, metalness: 0.4 })); glass.position.y = -4.0;
          const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), steel); hanger.position.y = -1.6;
          cabin.add(body, glass, hanger); this.group.add(cabin);
          this.cabins.push({ cabin, curve, len, phase, speed: 7 });
        }
      }
    }
    if (linePts.length) this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePts), new THREE.LineBasicMaterial({ color: 0x16181a })));
    if (towers.length) { const m = new THREE.Mesh(mergeGeometries(towers.map((t) => t.toNonIndexed())), steel); m.castShadow = true; this.group.add(m); }
  }
  update(time) {
    for (const c of this.cabins) {
      const period = (c.len / c.speed) * 2, t = ((time / period + c.phase) % 1) * 2, f = t < 1 ? t : 2 - t, u = 0.5 - 0.5 * Math.cos(f * Math.PI);
      c.curve.getPointAt(u, c.cabin.position);
      const tan = c.curve.getTangentAt(u); c.cabin.rotation.y = Math.atan2(tan.x, tan.z);
    }
  }
}
