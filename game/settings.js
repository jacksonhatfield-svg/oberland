// Everything read from the address bar or from local storage passes through here and comes out valid.
const PREFIX = 'oberland.';

export function load(key) { try { return localStorage.getItem(PREFIX + key); } catch { return null; } }
export function save(key, value) { try { localStorage.setItem(PREFIX + key, value); } catch { /* private window or full storage: play on without saving */ } }
export function number(value, min, max, fallback) {
  if (value == null || String(value).trim() === '') return fallback;
  const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
export function choice(value, allowed, fallback) { return allowed.includes(value) ? value : fallback; }

/** Where the player was last time, or null if nothing usable is stored. */
export function loadPosition(size, sports) {
  let p; try { p = JSON.parse(load('position')); } catch { return null; }
  if (!p || typeof p !== 'object' || !sports.includes(p.sport)) return null;
  const ok = (v, min, max) => typeof v === 'number' && v >= min && v <= max;
  if (!ok(p.x, 60, size - 60) || !ok(p.z, 60, size - 60) || !ok(p.yaw, -1e4, 1e4)) return null;
  return { x: p.x, z: p.z, yaw: p.yaw, sport: p.sport, alt: ok(p.alt, 300, 6500) ? p.alt : undefined, speed: ok(p.speed, 0, 90) ? p.speed : 0 };
}

export function clock(hour) { const m = Math.round(hour * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
