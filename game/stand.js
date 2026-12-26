// Standing a rider model where its player is. The physics knows a point and a turn; the model has skis that must lie on the drawn snow,
// a board that tilts on its edge, and flips that turn about the middle of the body. The same for the player and for anyone riding along.
import * as THREE from 'three';

const pivot = new THREE.Vector3(), snow = new THREE.Vector3(), clamp = THREE.MathUtils.clamp;

/**
 * Pose `character` as `who` ({ pos, quat, vel, yaw, onGround, vis }) for this frame. `place` says what is under them: { onRoof, agl }.
 * `ease` is an object kept per rider for what is smoothed between frames; `eyes` draws the body for a look through its own eyes.
 */
export function stand(character, who, place, terrain, time, dt, eyes, ease) {
  const v = who.vis, r = character.root; v.time = time; v.speed = who.vel.length(); v.eyes = eyes;
  r.position.copy(who.pos); r.quaternion.copy(who.quat); v.snow = null;
  if (who.onGround && !place.onRoof && (v.pose === 'ski' || v.pose === 'board')) { // lay the skis along the drawn snow, bridging a dip as long as they are
    const { x, z } = who.pos, s = Math.sin(who.yaw), c = Math.cos(who.yaw), a = terrain.height(x + s * 0.8, z + c * 0.8), b = terrain.height(x - s * 0.8, z - c * 0.8), along = (a - b) / 1.6, across = (terrain.height(x + c * 0.4, z - s * 0.4) - terrain.height(x - c * 0.4, z + s * 0.4)) / 0.8;
    v.snow = snow.set(-along * s - across * c, 1, -along * c + across * s).normalize(); r.position.y += clamp((a + b) / 2 - terrain.height(x, z), 0, 0.2) * 0.8;
  }
  if (v.pose === 'board' && who.onGround) r.position.y += Math.abs(Math.sin(v.edge || 0)) * 0.13; // a tilted board stands on its edge, not on its middle
  // these poses hang from the hips: near the ground, lift them by whatever the body needs under it
  if (v.anchor === 'hips' && v.pose) r.position.y += v.pose === 'tumble' ? 0.9 : Math.max(0, (v.pose === 'hover' ? 0.9 : 0.35) - Math.max(0, place.agl));
  // flips and spins turn around the body, not the feet; eased, so taking off or landing on a slope never jolts it sideways
  ease.pivot = (ease.pivot || 0) + ((v.pivot || 0) - (ease.pivot || 0)) * (1 - Math.exp(-14 * dt));
  if (ease.pivot > 0.005) { r.position.y += ease.pivot; r.position.sub(pivot.set(0, ease.pivot, 0).applyQuaternion(who.quat)); }
  character.update(dt, v);
}
