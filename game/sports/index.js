// Sport registry. To add a sport: write a module exporting { id, name, key, hint, camera, enter, update, stat } and list it here.
import { walk } from './walk.js';
import { ski, board } from './slide.js';
import { wingsuit } from './wingsuit.js';
import { superman } from './superman.js';
import { pogo } from './pogo.js';

export const SPORTS = [walk, ski, board, wingsuit, superman, pogo];
export const sportById = (id) => SPORTS.find((s) => s.id === id) || walk;
