// Has shaders built by the graphics card before they are drawn with, side by side and without waiting for any of them.
import * as THREE from 'three';

const FACES = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }, depth = new Map();

/** The shaders that draw into the shadow map belong to no mesh, so three.js would build them one after another in the first picture. Stand-ins for the casters bring them to its notice.
 *  Each kind of caster also gets a depth material of its own: three.js passes a single one around, and works out its shader anew whenever the next caster is of another kind. */
function casters(scene) {
  const out = new THREE.Scene(), seen = new Set();
  scene.traverse((o) => {
    if (!o.castShadow || !o.isMesh) return; const m = [].concat(o.material)[0], side = m.shadowSide ?? FACES[m.side], kind = `${o.isInstancedMesh} ${o.isSkinnedMesh} ${o.isBatchedMesh} ${side}`, cut = m.alphaTest > 0;
    const key = `${kind} ${cut || m.map ? m.uuid : ''}`; let d = depth.get(key); if (!d) depth.set(key, (d = new THREE.MeshDepthMaterial()));
    if (!o.customDepthMaterial && !cut && !Array.isArray(o.material)) o.customDepthMaterial = d; else if (o.customDepthMaterial) d = o.customDepthMaterial;
    if (seen.has(`${kind} ${d.uuid}`)) return; seen.add(`${kind} ${d.uuid}`);
    d.side = side; d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaTest; // as the shadow map will set them
    out.children.push(Object.create(o, { material: { value: d }, children: { value: [] }, parent: { value: null } }));
  });
  return out;
}

/** Start on every shader of `scene`, shadows included, as it will be drawn into `target`. Resolves when they are ready. */
export function buildShaders(renderer, scene, camera, target) {
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); // shaders for a buffer differ from those for the screen
  try { return Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(casters(scene), camera, scene)]); } finally { renderer.setRenderTarget(was); }
}
