import { resetVis, tumble, walkStep, want, opens } from './common.js';

export const walk = {
  id: 'walk', name: 'On foot', key: '1',
  hint: 'WASD move · Shift run · Space jump · off a cliff, F opens the wingsuit',
  camera: { dist: 4.6, height: 1.55, fov: 58, fovKick: 0.3 },
  enter(p, world) { p.sportId = 'walk'; p.vis.gear = null; p.stun = 0; p.air = p.landT = p.landIn = 0; world.carve = 0; },
  update(p, inp, dt, world) {
    resetVis(p, dt); p.vis.gear = null;
    if (p.stun > 0 && tumble(p, inp, dt, world)) return;
    const falling = !p.onGround && p.air > 0.25; walkStep(p, inp, dt, world);
    if (p.stun > 0) tumble(p, inp, 0, world);
    else if (falling && p.prompt && opens(inp)) want(world, 'wingsuit');
  },
  stat(p) { return p.prompt === 'wingsuit' ? 'F: open the wingsuit' : ''; },
};
