// Rivers, streams and waterfalls as ribbons draped on the terrain, plus mist where water free-falls.
import * as THREE from 'three';
import { patchLit, shared } from './lighting.js';

export class Water {
  constructor(data, terrain) {
    this.group = new THREE.Group(); this.falls = [];
    const pos = [], uv = [], foam = [], idx = [];
    const tmp = new THREE.Vector3(), nrm = new THREE.Vector3();
    for (const w of data.features.water) {
      if (w.poly) continue;
      const half = w.c === 'river' ? 4.2 : 1.1;
      // resample the line every ~2.5 m
      const pts = [];
      for (let i = 1; i < w.p.length; i++) {
        const [ax, az] = w.p[i - 1], [bx, bz] = w.p[i], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 2.5));
        for (let s = i === 1 ? 0 : 1; s <= n; s++) pts.push([ax + (bx - ax) * s / n, az + (bz - az) * s / n]);
      }
      const inside = pts.filter(([x, z]) => terrain.inside(x, z, 4)); if (inside.length < 2) continue;
      let len = 0, base = pos.length / 3, fallStart = null, fallDrop = 0;
      const ys = inside.map(([x, z]) => terrain.height(x, z));
      // flow direction: make sure v increases downhill
      const flip = ys[0] < ys[ys.length - 1]; if (flip) { inside.reverse(); ys.reverse(); }
      for (let i = 0; i < inside.length; i++) {
        const [x, z] = inside[i], p0 = inside[Math.max(0, i - 1)], p1 = inside[Math.min(inside.length - 1, i + 1)];
        let tx = p1[0] - p0[0], tz = p1[1] - p0[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const drop = Math.abs(ys[Math.min(inside.length - 1, i + 1)] - ys[Math.max(0, i - 1)]) / tl;
        const steep = THREE.MathUtils.smoothstep(drop, 0.45, 1.6);
        if (i) len += Math.hypot(x - inside[i - 1][0], z - inside[i - 1][1]) + Math.abs(ys[i] - ys[i - 1]);
        terrain.normal(x, z, nrm, 3);
        const hw = half * (1 + steep * 1.6), out = 0.12 + steep * 1.1;
        for (const s of [-1, 1]) {
          const px = x - tz * s * hw, pz = z + tx * s * hw;
          tmp.set(px, Math.min(terrain.height(px, pz), ys[i] + 0.6) + 0.1, pz).addScaledVector(nrm, out);
          pos.push(tmp.x, tmp.y, tmp.z); uv.push(s * 0.5 + 0.5, len); foam.push(steep);
        }
        if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        if (steep > 0.6) { if (!fallStart) fallStart = { x, z, y: ys[i] }; fallDrop = fallStart.y - ys[i]; }
        else if (fallStart) { if (fallDrop > 25) this.falls.push({ x, y: ys[i], z, drop: fallDrop, name: w.n }); fallStart = null; fallDrop = 0; }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
    g.setIndex(idx); g.computeVertexNormals();
    const mat = patchLit(new THREE.MeshStandardMaterial({ color: 0x3d6f78, roughness: 0.25, metalness: 0, transparent: true, side: THREE.DoubleSide, depthWrite: false }), {
      key: 'water',
      vertexPars: 'attribute float aFoam; varying float vFoam; varying vec2 vUv2;', vertex: 'vFoam = aFoam; vUv2 = uv;',
      fragmentPars: 'varying float vFoam; varying vec2 vUv2; float wRough;',
      fragmentColor: /* glsl */ `
        { float sp = mix( 1.6, 9.0, vFoam ); vec2 p = vec2( vWPos.x + vWPos.z, vUv2.y - uTime * sp );
          float a = fbm( vec2( vUv2.x * 2.0 + vWPos.x * 0.3, p.y * 0.35 ) ), b = fbm( vec2( vUv2.x * 5.0 - vWPos.z * 0.2, p.y * 0.9 + 3.0 ) );
          float edge = smoothstep( 0.0, 0.18, vUv2.x ) * smoothstep( 1.0, 0.82, vUv2.x );
          float white = clamp( vFoam * 1.3 + smoothstep( 0.52, 0.75, a * 0.6 + b * 0.5 ) * 0.55 + ( 1.0 - edge ) * 0.35, 0.0, 1.0 );
          vec3 deep = vec3( 0.17, 0.25, 0.235 ) * ( 0.7 + 0.6 * a );
          diffuseColor.rgb = mix( deep, vec3( 0.86, 0.91, 0.93 ), white );
          diffuseColor.a = mix( 0.82, 0.96, white ) * smoothstep( 0.0, 0.1, vUv2.x ) * smoothstep( 1.0, 0.9, vUv2.x ) * mix( 1.0, 0.55 + 0.45 * smoothstep( 0.3, 0.6, b ), vFoam );
          wRough = mix( 0.22, 0.7, white ); }`,
      fragmentRough: 'roughnessFactor = wRough;',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 2; this.group.add(mesh);

    // still water: ponds and small lakes
    for (const w of data.features.water) {
      if (!w.poly || w.p.length < 4) continue;
      if (!w.p.every(([x, z]) => terrain.inside(x, z, 4))) continue;
      const level = Math.min(...w.p.map(([x, z]) => terrain.height(x, z))) + 0.25;
      const sg = new THREE.ShapeGeometry(new THREE.Shape(w.p.map(([x, z]) => new THREE.Vector2(x, z)))); sg.rotateX(Math.PI / 2); sg.translate(0, level, 0);
      const m = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x1d4750, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide })); m.receiveShadow = true; this.group.add(m);
    }

    // mist at the foot of the big falls
    this.falls.sort((a, b) => b.drop - a.drop); this.falls = this.falls.slice(0, 24);
    const mp = [], ms = [];
    for (const f of this.falls) for (let i = 0; i < 26; i++) { mp.push(f.x, f.y, f.z); ms.push(Math.random(), Math.random(), Math.min(1, f.drop / 200), Math.random()); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('aSeed', new THREE.Float32BufferAttribute(ms, 4));
    this.mist = new THREE.Points(mg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, uScale: { value: 600 }, uSun: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime, uScale; varying float vA;
        void main(){ float t = fract( uTime * ( 0.05 + aSeed.x * 0.06 ) + aSeed.y ); float sz = 10.0 + 50.0 * aSeed.z;
          vec3 p = position + vec3( ( aSeed.x - 0.5 ) * sz * ( 0.4 + t * 1.6 ), t * sz * 0.9 + ( aSeed.w - 0.3 ) * sz * 0.6, ( aSeed.w - 0.5 ) * sz * ( 0.4 + t * 1.6 ) );
          vec4 mv = modelViewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv; gl_PointSize = min( 220.0, uScale * sz * ( 0.4 + t * 0.6 ) / -mv.z );
          vA = sin( t * 3.14159 ) * 0.07 * ( 0.4 + aSeed.z ) * smoothstep( 15.0, 90.0, -mv.z ); }`,
      fragmentShader: 'uniform vec3 uSun; varying float vA; void main(){ float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( uSun, vA * smoothstep( 0.5, 0.05, d ) ); }',
    }));
    this.mist.frustumCulled = false; this.mist.renderOrder = 3; this.group.add(this.mist);
  }
  setSky(sky) { this.mist.material.uniforms.uSun.value.setRGB(0.9, 0.93, 0.97).multiplyScalar(0.25 + 1.6 * sky.day); }
}
