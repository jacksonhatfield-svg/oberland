import { walkStep } from './common.js';

export const walk = {
  id: 'walk', name: 'On foot', key: '1',
  hint: 'WASD move · Shift run · Space jump',
  camera: { dist: 4.6, height: 1.55, fov: 58, fovKick: 0.3 },
  enter(p) { p.vis.gear = null; },
  update(p, inp, dt, world) { walkStep(p, inp, dt, world); },
};
