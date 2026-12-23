import { Collision } from '../collision.js';
// Sport registry. To add a sport: write a module exporting { id, name, key, hint, camera, enter, update, stat } and list it here.
import { walk } from './walk.js';
import { ski, board } from './slide.js';
import { wingsuit } from './wingsuit.js';
import { superman } from './superman.js';
import { pogo } from './pogo.js';

export const SPORTS = [walk, ski, board, wingsuit, superman, pogo];
export const sportById = (id) => SPORTS.find((s) => s.id === id) || walk;

/** Called once after the world exists: attach physics helpers (world.surface, world.collision, world.flow). */
export function initWorld(world, data) {
  world.collision = new Collision(data, world.terrain, world.buildings);
  world.flow = { value: 0, multiplier: 1, chain: [] };
}
/** Called after every fixed physics step, for any sport. */
export function afterStep(player, world, dt) {}
/** Put the player back where they were `seconds` ago. Returns false if there is no history. */
export function rewind(player, world, seconds = 3) { return false; }
