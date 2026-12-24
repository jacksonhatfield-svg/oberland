// Distance, direction and height to somewhere, the way the book, the map and the minimap all say it.
import { el, length } from './dom.js';

const WINDS = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
/** Ten metre steps below a kilometre, one decimal above. */
export const far = (m) => length(m < 995 ? Math.round(m / 10) * 10 : m);
/** From `p` to `at`: metres, degrees from north, the direction in words, and the climb to the nearest 10 m. */
export function bearing(p, at) { const dx = at.x - p.x, dz = at.z - p.z, deg = (Math.round(Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360; return { far: Math.hypot(dx, dz), deg, word: WINDS[Math.round(deg / 45) % 8], up: Math.round(((at.alt ?? at.y) - p.y) / 10) * 10 }; }
export const ARROW = '<path d="M6 0l5 7.4H7.8V12H4.2V7.4H1z"/>', YOU = '<path d="M0-11L8 9 0 4.500-8 9z"/>';
/** The white plate with the magenta edge that stands for your checkpoint wherever it is written. */
export const mine = (...kids) => el('div', 'mine', ...kids);
