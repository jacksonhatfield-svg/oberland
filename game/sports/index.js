// Sport registry. To add a sport: write a module exporting { id, name, key, hint, camera, enter, update, stat } and list it here.
import { walk } from './walk.js';
import { ski, board } from './slide.js';
import { wingsuit } from './wingsuit.js';
import { superman } from './superman.js';
import { pogo } from './pogo.js';
import { supersonic } from './supersonic.js';
import { Surface } from '../surface.js';
import { Collision } from '../collision.js';
import { Flow } from '../flow.js';
import { Nets } from '../run/nets.js';
import { Rewind } from '../rewind.js';

export const SPORTS = [walk, ski, board, wingsuit, superman, pogo, supersonic];
export const sportById = (id) => SPORTS.find((s) => s.id === id) || walk;
const SPENDS = new Set(['ski', 'board', 'wingsuit']); // sports whose Shift spends Flow continuously
const near = { id: -1, kind: null, distance: 0 };

/** Called once after the world exists: attach physics helpers (world.surface, world.collision, world.flow). */
export function initWorld(world, data) {
  world.reserved = data.reserved; world.surface = new Surface(world.terrain);
  world.collision = new Collision(data, world.terrain, world.buildings);
  world.collision.nets = new Nets(world.terrain); world.flow = new Flow(world.events);
  world.rewind = new Rewind(world);
  world.events.on('spawn', () => { world.rewind.clear(); world.flow.reset(); world.flow.sport = null; }); // a new run: its past and its combo start here, and being put somewhere on other gear links nothing
}

/** Called after every fixed physics step, for any sport. */
export function afterStep(p, world, dt) {
  const busy = !p.onGround && p.stun <= 0;
  if (world.flow.boosting && !SPENDS.has(p.sportId)) world.flow.boost(false, 0, 0);
  nearMiss(p, world, dt);
  world.flow.ride(p.sportId, busy || p.vel.lengthSq() > 25, dt); world.flow.update(dt, busy);
  world.rewind.record(p, world.flow, dt);
}

/** Passing a trunk or a wall at speed: reported once, at the closest point, if it was not a hit. */
function nearMiss(p, world, dt) {
  p.nearWait = Math.max(0, (p.nearWait || 0) - dt);
  if (p.touch > 0 || p.stun > 0 || p.mode === 'chute') { p.nearWait = 0.5; p.nearD = 9; return; }
  if (p.sportId === 'superman' || p.sportId === 'supersonic' || p.nearWait > 0 || p.vel.lengthSq() < 121) { p.nearD = 9; return; }
  world.collision.nearest(p.pos, 2.1, near); const d = near.id < 0 ? 9 : near.distance - 0.35;
  if (d < p.nearD) { p.nearD = d; p.nearKind = near.kind; }
  else if (p.nearD < 1.4 && d > p.nearD + 0.25) { world.flow.near(p.nearKind, Math.max(0, p.nearD)); p.nearD = 9; p.nearWait = 0.4; }
  else if (d > 2) p.nearD = 9;
}

/**
 * Put the player back where they were `seconds` ago, or on safe ground before a crash. Returns how far back that was, or false if there is no history.
 * If the sport has changed since, the current one carries on from the old place and speed.
 */
export function rewind(p, world, seconds = 3) {
  const s = world.rewind.back(p, world.flow, seconds); if (!s) return false;
  if (s.sport !== p.sportId) sportById(p.sportId).enter(p, world);
  world.events.emit('rewind', { seconds: s.ago, sport: s.sport });
  return s.ago;
}
